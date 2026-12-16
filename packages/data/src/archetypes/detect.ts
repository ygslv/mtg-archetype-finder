// Archetype detection: a port of ArchetypeAnalyzer.Detect and Archetype.GetName from
// MTGOArchetypeParser (MIT). See ./license.ts for the original license.

import type { ArchetypeRule, Color, Condition, FallbackRule, FormatRules } from "./rules.js";

export type DeckCards = {
  main: ReadonlyMap<string, number>;
  side: ReadonlyMap<string, number>;
};

export type ArchetypeMatch = {
  archetype: ArchetypeRule | FallbackRule;
  variant?: ArchetypeRule;
  /** 1 for rule matches; card overlap (0..1) for fallbacks. */
  similarity: number;
  /** Display name, e.g. "Mono Red Kuldotha". */
  name: string;
};

export type DetectionResult = {
  /** Empty when nothing matched; more than one only with conflictMode "none". */
  matches: ArchetypeMatch[];
  /** Display names of every rule that matched before conflict solving (when more than one). */
  conflicts: string[];
  color: Color;
  companion?: string;
};

export type DetectOptions = {
  /** A fallback needs more overlap than this. Default 0.1. */
  minSimilarity?: number;
  /** "preferSimpler": on conflicts keep the match with the fewest conditions. Default. */
  conflictMode?: "none" | "preferSimpler";
};

const COMPANIONS = [
  "Gyruda, Doom of Depths",
  "Jegantha, the Wellspring",
  "Kaheera, the Orphanguard",
  "Keruga, the Macrosage",
  "Lurrus of the Dream-Den",
  "Lutri, the Spellchaser",
  "Obosh, the Preypiercer",
  "Umori, the Collector",
  "Yorion, Sky Nomad",
  "Zirda, the Dawnwaker",
];

const COLOR_NAMES: Partial<Record<Color, string>> = {
  W: "MonoWhite",
  U: "MonoBlue",
  B: "MonoBlack",
  R: "MonoRed",
  G: "MonoGreen",
  WU: "Azorius",
  WB: "Orzhov",
  WR: "Boros",
  WG: "Selesnya",
  UB: "Dimir",
  UR: "Izzet",
  UG: "Simic",
  BR: "Rakdos",
  BG: "Golgari",
  RG: "Gruul",
  WUB: "Esper",
  WUR: "Jeskai",
  WUG: "Bant",
  WBR: "Mardu",
  WBG: "Abzan",
  WRG: "Naya",
  UBR: "Grixis",
  UBG: "Sultai",
  URG: "Temur",
  BRG: "Jund",
  WUBR: "WUBR",
  WBRG: "WBRG",
  WUBG: "WUBG",
  WURG: "WURG",
  UBRG: "UBRG",
  WUBRG: "5Color",
};

/** Archetype.GetName: optional color prefix, then split PascalCase into words. */
export function archetypeDisplayName(
  rule: { name: string; includeColorInName: boolean },
  color: Color,
): string {
  let name = rule.name.replace(/Generic/g, "");
  if (rule.includeColorInName) name = (COLOR_NAMES[color] ?? "") + name;
  return name
    .replace(/(?<=[A-Z])(?=[A-Z][a-z])|(?<=[^A-Z])(?=[A-Z])|(?<=[A-Za-z])(?=[^A-Za-z])/g, " ")
    .replace(/\s+/g, " ")
    .trim(); // The C# version does not trim; trimming only removes stray edge spaces.
}

/** A color counts when both the deck's lands and its non-land cards have it (both boards). */
export function detectColor(deck: DeckCards, rules: FormatRules): Color {
  const inLands = new Set<string>();
  const inNonLands = new Set<string>();
  for (const board of [deck.main, deck.side]) {
    for (const [name, count] of board) {
      if (count <= 0) continue;
      for (const c of rules.landColors.get(name) ?? "") inLands.add(c);
      for (const c of rules.nonLandColors.get(name) ?? "") inNonLands.add(c);
    }
  }
  const color = [..."WUBRG"].filter((c) => inLands.has(c) && inNonLands.has(c)).join("");
  return (color || "C") as Color;
}

function countIn(board: ReadonlyMap<string, number>, cards: readonly string[]): number {
  let count = 0;
  for (const name of board.keys()) if (cards.includes(name)) count++;
  return count;
}

/** ArchetypeAnalyzer.Test: every condition must hold. */
export function matchesConditions(deck: DeckCards, conditions: readonly Condition[]): boolean {
  const { main, side } = deck;
  return conditions.every(({ type, cards }) => {
    const first = cards[0];
    if (first === undefined) return true; // The original skips broken conditions.
    switch (type) {
      case "InMainboard":
        return main.has(first);
      case "InSideboard":
        return side.has(first);
      case "InMainOrSideboard":
        return main.has(first) || side.has(first);
      case "OneOrMoreInMainboard":
        return countIn(main, cards) >= 1;
      case "OneOrMoreInSideboard":
        return countIn(side, cards) >= 1;
      case "OneOrMoreInMainOrSideboard":
        return countIn(main, cards) + countIn(side, cards) >= 1;
      case "TwoOrMoreInMainboard":
        return countIn(main, cards) >= 2;
      case "TwoOrMoreInSideboard":
        return countIn(side, cards) >= 2;
      case "TwoOrMoreInMainOrSideboard":
        return countIn(main, cards) + countIn(side, cards) >= 2;
      case "DoesNotContain":
        return !main.has(first) && !side.has(first);
      case "DoesNotContainMainboard":
        return !main.has(first);
      case "DoesNotContainSideboard":
        return !side.has(first);
    }
  });
}

/** ArchetypeAnalyzer.GetBestGenericArchetype. */
function bestFallback(
  deck: DeckCards,
  fallbacks: readonly FallbackRule[],
): { rule: FallbackRule; similarity: number } | undefined {
  let best: { rule: FallbackRule; weight: number } | undefined;
  for (const rule of fallbacks) {
    let weight = 0;
    for (const board of [deck.main, deck.side]) {
      for (const [name, count] of board) if (rule.commonCards.includes(name)) weight += count;
    }
    const better =
      !best ||
      weight > best.weight ||
      (weight === best.weight && rule.commonCards.length < best.rule.commonCards.length);
    if (better) best = { rule, weight };
  }
  if (!best || best.weight === 0) return undefined;
  // Same quirk as the original: copies matched / number of distinct entries in both boards.
  return { rule: best.rule, similarity: best.weight / (deck.main.size + deck.side.size) };
}

const complexity = (match: ArchetypeMatch): number =>
  match.archetype.kind === "specific"
    ? match.archetype.conditions.length + (match.variant?.conditions.length ?? 0)
    : Number.MAX_SAFE_INTEGER;

/** ArchetypeAnalyzer.Detect. */
export function detectArchetype(
  deck: DeckCards,
  rules: FormatRules,
  { minSimilarity = 0.1, conflictMode = "preferSimpler" }: DetectOptions = {},
): DetectionResult {
  const color = detectColor(deck, rules);
  const companion = COMPANIONS.filter((name) => deck.side.has(name)).at(-1);

  let matches: ArchetypeMatch[] = [];
  for (const archetype of rules.archetypes) {
    if (!matchesConditions(deck, archetype.conditions)) continue;
    const variants = archetype.variants.filter((v) => matchesConditions(deck, v.conditions));
    for (const variant of variants) {
      matches.push({
        archetype,
        variant,
        similarity: 1,
        name: archetypeDisplayName(variant, color),
      });
    }
    if (variants.length === 0) {
      matches.push({ archetype, similarity: 1, name: archetypeDisplayName(archetype, color) });
    }
  }

  const conflicts = matches.length > 1 ? matches.map((m) => m.name) : [];

  if (matches.length === 0) {
    const fallback = bestFallback(deck, rules.fallbacks);
    if (fallback && fallback.similarity > minSimilarity) {
      matches.push({
        archetype: fallback.rule,
        similarity: fallback.similarity,
        name: archetypeDisplayName(fallback.rule, color),
      });
    }
  } else if (matches.length > 1 && conflictMode === "preferSimpler") {
    // Stable sort: on equal complexity the first rule (file name order) wins, as in C#.
    matches = [...matches].sort((a, b) => complexity(a) - complexity(b)).slice(0, 1);
  }

  return { matches, conflicts, color, ...(companion ? { companion } : {}) };
}

/** The archetype name for a deck, or undefined when it cannot be labelled. */
export function labelDeck(deck: DeckCards, rules: FormatRules): string | undefined {
  const { matches } = detectArchetype(deck, rules);
  return matches.length === 1 ? matches[0]?.name : undefined;
}
