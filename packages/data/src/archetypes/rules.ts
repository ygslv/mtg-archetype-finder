// Archetype rule model and loader.
// Ported from MTGOArchetypeParser (MIT): Model/*.cs and Formats.FromJson/Loader.cs.
// See ./license.ts for the original license.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export const CONDITION_TYPES = [
  "InMainboard",
  "InSideboard",
  "InMainOrSideboard",
  "OneOrMoreInMainboard",
  "OneOrMoreInSideboard",
  "OneOrMoreInMainOrSideboard",
  "TwoOrMoreInMainboard",
  "TwoOrMoreInSideboard",
  "TwoOrMoreInMainOrSideboard",
  "DoesNotContain",
  "DoesNotContainMainboard",
  "DoesNotContainSideboard",
] as const;

export type ConditionType = (typeof CONDITION_TYPES)[number];

export type Condition = { type: ConditionType; cards: string[] };

/** An archetype defined by conditions ("ArchetypeSpecific"). Variants have the same shape. */
export type ArchetypeRule = {
  kind: "specific";
  name: string;
  includeColorInName: boolean;
  conditions: Condition[];
  variants: ArchetypeRule[];
};

/** A "pile" picked by card overlap when no specific archetype matches ("ArchetypeGeneric"). */
export type FallbackRule = {
  kind: "fallback";
  name: string;
  includeColorInName: boolean;
  commonCards: string[];
};

/** Deck colors in WUBRG order, "C" for colorless. */
export const COLORS = [
  "C", "W", "U", "B", "R", "G",
  "WU", "WB", "WR", "WG", "UB", "UR", "UG", "BR", "BG", "RG",
  "WUB", "WUR", "WUG", "WBR", "WBG", "WRG", "UBR", "UBG", "URG", "BRG",
  "WUBR", "WUBG", "WURG", "WBRG", "UBRG",
  "WUBRG",
] as const; // prettier-ignore

export type Color = (typeof COLORS)[number];

export type FormatRules = {
  archetypes: ArchetypeRule[];
  fallbacks: FallbackRule[];
  /** Colors a land produces, by card name. */
  landColors: ReadonlyMap<string, Color>;
  /** Colors of a non-land card, by card name. */
  nonLandColors: ReadonlyMap<string, Color>;
};

// ---------------------------------------------------------------------------------------------
// Parsing. Newtonsoft.Json (used by the original) matches property names and enum values
// case-insensitively, so we do too.

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function prop(object: Json, name: string): unknown {
  const key = Object.keys(object).find((k) => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : object[key];
}

function stringArray(value: unknown, what: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
    throw new Error(`${what} must be an array of strings`);
  }
  return value;
}

function parseCondition(value: unknown): Condition {
  if (!isObject(value)) throw new Error("condition must be an object");
  const rawType = prop(value, "Type");
  const type = CONDITION_TYPES.find(
    (t) => typeof rawType === "string" && t.toLowerCase() === rawType.toLowerCase(),
  );
  if (!type) throw new Error(`unknown condition type ${JSON.stringify(rawType)}`);
  return { type, cards: stringArray(prop(value, "Cards"), "Cards") };
}

export function parseArchetype(value: unknown): ArchetypeRule {
  if (!isObject(value)) throw new Error("archetype must be an object");
  const name = prop(value, "Name");
  if (typeof name !== "string") throw new Error("Name must be a string");
  const conditions = prop(value, "Conditions");
  if (!Array.isArray(conditions) || conditions.length === 0) {
    throw new Error("no conditions declared");
  }
  const variants = prop(value, "Variants");
  return {
    kind: "specific",
    name,
    includeColorInName: prop(value, "IncludeColorInName") === true,
    conditions: conditions.map(parseCondition),
    variants: Array.isArray(variants) ? variants.map(parseArchetype) : [],
  };
}

export function parseFallback(value: unknown): FallbackRule {
  if (!isObject(value)) throw new Error("fallback must be an object");
  const name = prop(value, "Name");
  if (typeof name !== "string") throw new Error("Name must be a string");
  const commonCards = stringArray(prop(value, "CommonCards"), "CommonCards");
  if (commonCards.length === 0) throw new Error("no common cards declared");
  return {
    kind: "fallback",
    name,
    includeColorInName: prop(value, "IncludeColorInName") === true,
    commonCards,
  };
}

function isColor(value: unknown): value is Color {
  return (COLORS as readonly unknown[]).includes(value);
}

/** Add `{ Lands: [{Name, Color}], NonLands: [...] }` entries; later files override earlier. */
function addColors(json: unknown, lands: Map<string, Color>, nonLands: Map<string, Color>): void {
  if (!isObject(json)) throw new Error("color file must be an object");
  for (const [key, target] of [
    ["Lands", lands],
    ["NonLands", nonLands],
  ] as const) {
    const entries = prop(json, key);
    if (entries === undefined || entries === null) continue;
    if (!Array.isArray(entries)) throw new Error(`${key} must be an array`);
    for (const entry of entries) {
      const name = isObject(entry) ? prop(entry, "Name") : undefined;
      const color = isObject(entry) ? prop(entry, "Color") : undefined;
      if (typeof name !== "string" || !isColor(color)) {
        throw new Error(`Failed to parse color ${JSON.stringify(color)} for card ${String(name)}`);
      }
      target.set(name, color);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Loading from an MTGOFormatData checkout.

/**
 * Remove commas before `}` or `]` outside strings. Some rule files have them, and the C# parser
 * (Newtonsoft.Json) accepts them, so we must too.
 */
export function stripTrailingCommas(text: string): string {
  return text.replace(
    /("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g,
    (_match, str: string | undefined, end: string) => str ?? end,
  );
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(stripTrailingCommas(await readFile(path, "utf8"))) as unknown;
}

/** `*.json` files of a folder, sorted so results never depend on the file system. */
async function jsonFiles(folder: string): Promise<string[]> {
  return (await readdir(folder)).filter((name) => name.toLowerCase().endsWith(".json")).sort();
}

async function loadAll<T>(folder: string, parse: (value: unknown) => T): Promise<T[]> {
  const items: T[] = [];
  for (const file of await jsonFiles(folder)) {
    try {
      items.push(parse(await readJson(join(folder, file))));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Could not load ${join(folder, file)}: ${message}`, { cause: error });
    }
  }
  return items;
}

/**
 * Load one format's rules from `<root>/card_colors.json` and
 * `<root>/<format>/{color_overrides.json, Archetypes/, Fallbacks/}`.
 */
export async function loadFormatRules(root: string, format: string): Promise<FormatRules> {
  const landColors = new Map<string, Color>();
  const nonLandColors = new Map<string, Color>();
  addColors(await readJson(join(root, "card_colors.json")), landColors, nonLandColors);
  addColors(await readJson(join(root, format, "color_overrides.json")), landColors, nonLandColors);

  return {
    archetypes: await loadAll(join(root, format, "Archetypes"), parseArchetype),
    fallbacks: await loadAll(join(root, format, "Fallbacks"), parseFallback),
    landColors,
    nonLandColors,
  };
}
