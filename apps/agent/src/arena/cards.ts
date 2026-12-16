import { readFile } from "node:fs/promises";

/** Scryfall API guidelines: identify the client, ask for JSON, at most 10 requests per second. */
const SCRYFALL_HEADERS = { "User-Agent": "MTGArchetypeScout/0.1", Accept: "application/json" };
const SCRYFALL_GAP_MS = 100;

/** meta/arena-cards.json, written by `pnpm --filter @scout/data build:arena-cards`. */
export const ARENA_CARDS_FILE = new URL("../../../../meta/arena-cards.json", import.meta.url);

type ScryfallCard = { name: string; layout?: string; card_faces?: { name: string }[] };

const NOT_CARDS = new Set(["token", "double_faced_token", "emblem", "art_series"]);

/** Same naming as the meta: front face, except split cards keep "A // B". */
export function canonicalName(card: ScryfallCard): string | undefined {
  if (card.layout && NOT_CARDS.has(card.layout)) return undefined;
  const front = card.card_faces?.[0]?.name;
  return front && card.layout !== "split" ? front : card.name;
}

export type LookupCard = (grpId: number) => Promise<string | undefined>;

/** Ask Scryfall for one Arena id: used only for cards newer than meta/arena-cards.json. */
export function scryfallLookup(fetchImpl: typeof fetch = fetch): LookupCard {
  let queue = Promise.resolve();
  return (grpId) => {
    const request = queue.then(async () => {
      const response = await fetchImpl(`https://api.scryfall.com/cards/arena/${grpId}`, {
        headers: SCRYFALL_HEADERS,
      });
      if (response.status === 404) return undefined;
      if (!response.ok) throw new Error(`Scryfall: HTTP ${response.status}`);
      return canonicalName((await response.json()) as ScryfallCard);
    });
    // Space requests out, whatever their outcome.
    queue = request.then(
      () => sleep(SCRYFALL_GAP_MS),
      () => sleep(SCRYFALL_GAP_MS),
    );
    return request;
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type CardNames = {
  /** Card name for an Arena id, or undefined when nobody knows it (e.g. a token-like object). */
  name: (grpId: number) => Promise<string | undefined>;
};

/** Arena id -> name from the committed map, falling back to `lookup` once per unknown id. */
export function createCardNames(cards: Readonly<Record<string, string>>, lookup?: LookupCard) {
  const cache = new Map<number, Promise<string | undefined>>();
  return {
    name(grpId: number): Promise<string | undefined> {
      const known = cards[String(grpId)];
      if (known !== undefined) return Promise.resolve(known);
      let pending = cache.get(grpId);
      if (!pending) {
        pending = lookup ? lookup(grpId).catch(() => undefined) : Promise.resolve(undefined);
        cache.set(grpId, pending);
      }
      return pending;
    },
  } satisfies CardNames;
}

export async function loadArenaCards(
  file: URL | string = ARENA_CARDS_FILE,
): Promise<Record<string, string>> {
  const data = JSON.parse(await readFile(file, "utf8")) as { cards: Record<string, string> };
  return data.cards;
}
