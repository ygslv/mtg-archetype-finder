import { cardLookupKey, type FormatMeta } from "@scout/core";

type Entry = {
  /** Canonical card name. */
  name: string;
  /** Folded text to match: the name or an alias. */
  key: string;
  words: string[];
  /** How often the card shows up in the meta, for ordering equal matches. */
  popularity: number;
};

export type SearchIndex = readonly Entry[];

/** Lowercase, no accents, straight quotes: "Lim-Dûl's" -> "lim-dul's". */
export function fold(text: string): string {
  return cardLookupKey(text)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

const toWords = (key: string) => key.split(/[\s,'/-]+/).filter(Boolean);

export function createSearchIndex(
  meta: Pick<FormatMeta, "archetypes" | "cards" | "aliases">,
): SearchIndex {
  const popularity = new Map<string, number>();
  for (const archetype of meta.archetypes) {
    for (const [card, stats] of Object.entries(archetype.cards)) {
      popularity.set(card, (popularity.get(card) ?? 0) + archetype.metaShare * stats.presence);
    }
  }
  const entry = (name: string, text: string): Entry => {
    const key = fold(text);
    return { name, key, words: toWords(key), popularity: popularity.get(name) ?? 0 };
  };
  return [
    ...Object.keys(meta.cards).map((name) => entry(name, name)),
    ...Object.entries(meta.aliases).map(([alias, name]) => entry(name, alias)),
  ];
}

/**
 * Card names matching what was typed: names starting with it first, then names with a word
 * starting with it, then any substring. Equal matches: most played first.
 */
export function searchCards(
  index: SearchIndex,
  query: string,
  exclude: ReadonlySet<string> = new Set(),
  limit = 8,
): string[] {
  const q = fold(query);
  if (!q) return [];
  const best = new Map<string, { rank: number; popularity: number }>();
  for (const { name, key, words, popularity } of index) {
    if (exclude.has(name)) continue;
    const rank = key.startsWith(q)
      ? 0
      : words.some((w) => w.startsWith(q))
        ? 1
        : key.includes(q)
          ? 2
          : -1;
    if (rank < 0) continue;
    const current = best.get(name);
    if (!current || rank < current.rank) best.set(name, { rank, popularity });
  }
  return [...best]
    .sort(([a, x], [b, y]) => x.rank - y.rank || y.popularity - x.popularity || a.localeCompare(b))
    .slice(0, limit)
    .map(([name]) => name);
}
