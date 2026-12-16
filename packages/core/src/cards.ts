import type { FormatMeta } from "./meta.js";

/**
 * Tidy a card name typed by a person or read from a log: Unicode NFC, straight apostrophes
 * and quotes, single spaces, and ` // ` between the halves of split / double-faced cards.
 * Keeps the case.
 */
export function normalizeCardName(name: string): string {
  return (
    name
      .normalize("NFC")
      .replace(/[\u2018\u2019\u02BC]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      // No real card name has a single slash, so "Fire/Ice" means "Fire // Ice".
      .replace(/\s*\/{1,2}\s*/g, " // ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** Key for case-insensitive lookups. */
export function cardLookupKey(name: string): string {
  return normalizeCardName(name).toLowerCase();
}

export type CardIndex = {
  /** Canonical name for any way of writing a card in the meta, or undefined. */
  resolve: (name: string) => string | undefined;
  /** Canonical names, sorted: for autocomplete. */
  names: readonly string[];
};

/** Resolve names typed by hand (any case, front face only, curly quotes...) to meta names. */
export function createCardIndex(meta: Pick<FormatMeta, "cards" | "aliases">): CardIndex {
  const byKey = new Map<string, string>();
  for (const [key, canonical] of Object.entries(meta.aliases)) byKey.set(key, canonical);
  // Canonical names win over aliases.
  for (const name of Object.keys(meta.cards)) byKey.set(cardLookupKey(name), name);

  return {
    resolve: (name) => byKey.get(cardLookupKey(name)),
    names: Object.keys(meta.cards).sort((a, b) => a.localeCompare(b)),
  };
}
