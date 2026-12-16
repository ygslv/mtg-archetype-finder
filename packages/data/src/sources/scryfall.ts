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
const BULK_TYPE = "oracle_cards";

const RAW_FILE = join(SCRYFALL_DIR, `${BULK_TYPE}.jsonl.gz`);
const CARDS_FILE = join(SCRYFALL_DIR, "cards.json");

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

/**
 * Download Scryfall's oracle_cards bulk file when it changed since the last run,
 * and keep a compact `cards.json` next to it.
 *
 * @returns the bulk file's `updated_at`.
 */
export async function syncScryfall(): Promise<string> {
  const listing = await fetch("https://api.scryfall.com/bulk-data", { headers: HEADERS });
  if (!listing.ok) throw new Error(`Scryfall bulk-data: HTTP ${listing.status}`);
  const bulk = ((await listing.json()) as { data: BulkItem[] }).data.find(
    (item) => item.type === BULK_TYPE,
  );
  if (!bulk) throw new Error(`Scryfall bulk-data has no "${BULK_TYPE}" file`);

  const current = existsSync(CARDS_FILE) ? await readCardDatabase() : undefined;
  if (current?.updatedAt === bulk.updated_at) return bulk.updated_at;

  if (!bulk.jsonl_download_uri) throw new Error(`Scryfall "${BULK_TYPE}" has no JSONL download`);
  await mkdir(SCRYFALL_DIR, { recursive: true });
  const download = await fetch(bulk.jsonl_download_uri, { headers: HEADERS });
  if (!download.ok || !download.body) {
    throw new Error(`Scryfall download: HTTP ${download.status}`);
  }
  await pipeline(
    Readable.fromWeb(download.body as WebReadableStream<Uint8Array>),
    createWriteStream(`${RAW_FILE}.part`),
  );
  await rename(`${RAW_FILE}.part`, RAW_FILE);

  const cards: ScryfallCard[] = [];
  const lines = createInterface({ input: createReadStream(RAW_FILE).pipe(createGunzip()) });
  for await (const line of lines) {
    if (!line.trim()) continue;
    const card = toScryfallCard(JSON.parse(line) as OracleCard);
    if (card) cards.push(card);
  }
  const database: CardDatabase = { updatedAt: bulk.updated_at, cards };
  await writeFile(CARDS_FILE, JSON.stringify(database));
  return bulk.updated_at;
}

export async function readCardDatabase(): Promise<CardDatabase> {
  if (!existsSync(CARDS_FILE)) {
    throw new Error(`Missing ${CARDS_FILE}. Run "pnpm --filter @scout/data sync" first.`);
  }
  return JSON.parse(await readFile(CARDS_FILE, "utf8")) as CardDatabase;
}
