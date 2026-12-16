import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { SCRYFALL_DIR } from "../paths.js";

// Scryfall API guidelines: send a User-Agent and Accept header, use bulk files instead of
// per-card requests. https://scryfall.com/docs/api
const HEADERS = { "User-Agent": "MTGArchetypeScout/0.1", Accept: "application/json" };

const CARDS_FILE = join(SCRYFALL_DIR, "cards.json");
const ARENA_FILE = join(SCRYFALL_DIR, "arena-cards.json");

/** The few card facts we need, keyed by canonical name. */
export type ScryfallCard = {
  /** Canonical name: front face for DFC/adventure/flip/meld, full `A // B` for split cards. */
  name: string;
  /** Every name the card may be written as: full name, face names, canonical name. */
  aliases: string[];
  manaValue: number;
  land: boolean;
  basic: boolean;
};

export type CardDatabase = { updatedAt: string; cards: ScryfallCard[] };

type BulkItem = { type: string; jsonl_download_uri?: string; updated_at: string };

type OracleCard = {
  name: string;
  layout: string;
  cmc?: number;
  type_line?: string;
  card_faces?: { name: string; type_line?: string }[];
};

/** A printing from `default_cards`: only the fields we read. */
type PrintedCard = OracleCard & { arena_id?: number };

/** Arena card ids (`grpId` in Player.log) to canonical card names. */
export type ArenaCardDatabase = { updatedAt: string; cards: Record<string, string> };

/** Layouts that are not real cards you can play. */
const SKIPPED_LAYOUTS = new Set([
  "token",
  "double_faced_token",
  "emblem",
  "art_series",
  "vanguard",
  "scheme",
  "planar",
]);

/** Layouts where the card is named after both halves ("Fire // Ice"). */
const FULL_NAME_LAYOUTS = new Set(["split"]);

export function toScryfallCard(card: OracleCard): ScryfallCard | undefined {
  if (SKIPPED_LAYOUTS.has(card.layout)) return undefined;
  const faces = card.card_faces ?? [];
  const front = faces[0];
  const name = front && !FULL_NAME_LAYOUTS.has(card.layout) ? front.name : card.name;
  const frontType = front?.type_line ?? card.type_line ?? "";
  return {
    name,
    aliases: [...new Set([name, card.name, ...faces.map((face) => face.name)])],
    manaValue: card.cmc ?? 0,
    land: /\bLand\b/.test(frontType),
    basic: /\bBasic\b/.test(frontType) && /\bLand\b/.test(frontType),
  };
}

/** Canonical name of a printing, or undefined for tokens and other non-cards. */
export function canonicalName(card: OracleCard): string | undefined {
  return toScryfallCard(card)?.name;
}

/**
 * Download a Scryfall bulk file (gzipped JSONL) when it changed since the last run, and
 * stream its cards through `collect`.
 *
 * @returns the bulk file's `updated_at` and whether it was downloaded.
 */
async function syncBulk<T>(
  type: "oracle_cards" | "default_cards",
  current: string | undefined,
  collect: (lines: AsyncIterable<string>) => Promise<T>,
): Promise<{ updatedAt: string; result?: T }> {
  const listing = await fetch("https://api.scryfall.com/bulk-data", { headers: HEADERS });
  if (!listing.ok) throw new Error(`Scryfall bulk-data: HTTP ${listing.status}`);
  const bulk = ((await listing.json()) as { data: BulkItem[] }).data.find(
    (item) => item.type === type,
  );
  if (!bulk) throw new Error(`Scryfall bulk-data has no "${type}" file`);
  if (current === bulk.updated_at) return { updatedAt: bulk.updated_at };

  if (!bulk.jsonl_download_uri) throw new Error(`Scryfall "${type}" has no JSONL download`);
  await mkdir(SCRYFALL_DIR, { recursive: true });
  const rawFile = join(SCRYFALL_DIR, `${type}.jsonl.gz`);
  const download = await fetch(bulk.jsonl_download_uri, { headers: HEADERS });
  if (!download.ok || !download.body) {
    throw new Error(`Scryfall download: HTTP ${download.status}`);
  }
  await pipeline(
    Readable.fromWeb(download.body as WebReadableStream<Uint8Array>),
    createWriteStream(`${rawFile}.part`),
  );
  await rename(`${rawFile}.part`, rawFile);

  const lines = createInterface({ input: createReadStream(rawFile).pipe(createGunzip()) });
  return { updatedAt: bulk.updated_at, result: await collect(lines) };
}

async function readJsonFile<T>(path: string): Promise<T | undefined> {
  return existsSync(path) ? (JSON.parse(await readFile(path, "utf8")) as T) : undefined;
}

/**
 * Sync `oracle_cards` into a compact `cards.json` (names, mana value, land flags).
 *
 * @returns the bulk file's `updated_at`.
 */
export async function syncScryfall(): Promise<string> {
  const current = await readJsonFile<CardDatabase>(CARDS_FILE);
  const { updatedAt, result } = await syncBulk(
    "oracle_cards",
    current?.updatedAt,
    async (lines) => {
      const cards: ScryfallCard[] = [];
      for await (const line of lines) {
        if (!line.trim()) continue;
        const card = toScryfallCard(JSON.parse(line) as OracleCard);
        if (card) cards.push(card);
      }
      return cards;
    },
  );
  if (result) await writeFile(CARDS_FILE, JSON.stringify({ updatedAt, cards: result }));
  return updatedAt;
}

/**
 * Sync `default_cards` (every printing) into `arena-cards.json`: Arena id -> canonical name,
 * for the printings that exist on MTG Arena.
 *
 * @returns the bulk file's `updated_at`.
 */
export async function syncArenaCards(): Promise<string> {
  const current = await readJsonFile<ArenaCardDatabase>(ARENA_FILE);
  const { updatedAt, result } = await syncBulk(
    "default_cards",
    current?.updatedAt,
    async (lines) => {
      const cards: Record<string, string> = {};
      for await (const line of lines) {
        if (!line.includes('"arena_id"')) continue;
        const card = JSON.parse(line) as PrintedCard;
        const name = card.arena_id === undefined ? undefined : canonicalName(card);
        if (name !== undefined && card.arena_id !== undefined) cards[String(card.arena_id)] = name;
      }
      return cards;
    },
  );
  if (result) await writeFile(ARENA_FILE, JSON.stringify({ updatedAt, cards: result }));
  return updatedAt;
}

export async function readArenaCards(): Promise<ArenaCardDatabase> {
  const database = await readJsonFile<ArenaCardDatabase>(ARENA_FILE);
  if (!database) {
    throw new Error(`Missing ${ARENA_FILE}. Run "pnpm --filter @scout/data sync" first.`);
  }
  return database;
}

export async function readCardDatabase(): Promise<CardDatabase> {
  const database = await readJsonFile<CardDatabase>(CARDS_FILE);
  if (!database) {
    throw new Error(`Missing ${CARDS_FILE}. Run "pnpm --filter @scout/data sync" first.`);
  }
  return database;
}
