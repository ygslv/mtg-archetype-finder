import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { FORMATS, type FormatConfig } from "../formats.js";
import { DECKLISTS_DIR } from "../paths.js";
import { syncSnapshot } from "./git.js";

/** Maintained fork of Badaro/MTGODecklistCache (see docs/adr/0002-decklist-source.md). */
export const DECKLISTS_REPO = "https://github.com/Jiliac/MTGODecklistCache.git";
export const DECKLISTS_DEFAULT_REF = "master";

/** MTGO results since 2024-06-20 live here (the site publishes less data since then). */
const MTGO_FOLDER = join("Tournaments", "mtgo.com_limited_data");

/** One snapshot holds the tournament files of every registered format. */
export function syncDecklists(ref = DECKLISTS_DEFAULT_REF): Promise<string> {
  return syncSnapshot({
    url: DECKLISTS_REPO,
    dir: DECKLISTS_DIR,
    ref,
    sparse: Object.values(FORMATS).map(
      (format) => `/Tournaments/mtgo.com_limited_data/*/*/*/${format.filePrefix}*.json`,
    ),
  });
}

/** One decklist from a tournament file. Card names are exactly as the source writes them. */
export type Decklist = {
  /** `<tournament file name>#<player>`: unique and stable. */
  id: string;
  /** Tournament file name without `.json`, e.g. `pauper-challenge-32-2026-12-1312861761`. */
  event: string;
  /** Tournament date, YYYY-MM-DD. */
  date: string;
  player: string;
  /** "1st Place", "5-0"... */
  result: string;
  main: Map<string, number>;
  side: Map<string, number>;
};

type CacheItem = {
  Tournament: { Date: string; Name: string };
  Decks: {
    Player: string;
    Result: string;
    Mainboard: { Count: number; CardName: string }[] | null;
    Sideboard: { Count: number; CardName: string }[] | null;
  }[];
};

function toCardMap(entries: { Count: number; CardName: string }[] | null): Map<string, number> {
  const cards = new Map<string, number>();
  for (const { Count, CardName } of entries ?? []) {
    cards.set(CardName, (cards.get(CardName) ?? 0) + Count);
  }
  return cards;
}

export type DateWindow = { from: string; to: string };

/** Add `days` (may be negative) to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Tournament files of a format with their dates, from the YYYY/MM/DD folder layout. */
async function listTournamentFiles(
  format: FormatConfig,
): Promise<{ date: string; path: string; event: string }[]> {
  const root = join(DECKLISTS_DIR, MTGO_FOLDER);
  const files: { date: string; path: string; event: string }[] = [];
  for (const year of await readdir(root)) {
    for (const month of await readdir(join(root, year))) {
      for (const day of await readdir(join(root, year, month))) {
        for (const name of await readdir(join(root, year, month, day))) {
          if (!name.startsWith(format.filePrefix) || !name.endsWith(".json")) continue;
          files.push({
            date: `${year}-${month}-${day}`,
            path: join(root, year, month, day, name),
            event: name.slice(0, -".json".length),
          });
        }
      }
    }
  }
  return files.sort((a, b) => a.date.localeCompare(b.date) || a.event.localeCompare(b.event));
}

/**
 * Load decklists from the local snapshot for a window of `days` days ending at `to`
 * (default: the date of the newest tournament in the snapshot).
 */
export async function loadDecklists(
  format: FormatConfig,
  { days, to }: { days: number; to?: string },
): Promise<{ window: DateWindow; decks: Decklist[] }> {
  const files = await listTournamentFiles(format);
  const newest = files.at(-1)?.date;
  if (!newest) {
    throw new Error(
      `No ${format.id} tournaments in ${DECKLISTS_DIR}. Run "pnpm --filter @scout/data sync" first.`,
    );
  }
  const window = { from: addDays(to ?? newest, -(days - 1)), to: to ?? newest };

  const decks: Decklist[] = [];
  for (const file of files) {
    if (file.date < window.from || file.date > window.to) continue;
    const item = JSON.parse(await readFile(file.path, "utf8")) as CacheItem;
    for (const deck of item.Decks) {
      decks.push({
        id: `${file.event}#${deck.Player}`,
        event: file.event,
        date: file.date,
        player: deck.Player,
        result: deck.Result,
        main: toCardMap(deck.Mainboard),
        side: toCardMap(deck.Sideboard),
      });
    }
  }
  return { window, decks };
}
