import { cardLookupKey, type CardInfo, type FormatMeta } from "@scout/core";
import type { ScryfallCard } from "../sources/scryfall.js";

/** A decklist with its archetype label and canonical card names. */
export type LabelledDeck = {
  archetype: string;
  /** Deck color from the archetype rules ("UB", "C"...). */
  color?: string;
  main: ReadonlyMap<string, number>;
};

export type CardCatalog = {
  /** Canonical name for a decklist name (unchanged when unknown). */
  canonical(name: string): string;
  /** Scryfall facts for a canonical name. */
  get(name: string): ScryfallCard | undefined;
};

/** Map decklist names to canonical names using Scryfall's names and face names. */
export function createCardCatalog(cards: readonly ScryfallCard[]): CardCatalog {
  const byName = new Map(cards.map((card) => [card.name, card]));
  const byAlias = new Map<string, ScryfallCard | null>(); // null: ambiguous
  for (const card of cards) {
    for (const alias of card.aliases) {
      const existing = byAlias.get(alias);
      byAlias.set(alias, existing === undefined || existing === card ? card : null);
    }
  }
  return {
    canonical: (name) => byName.get(name)?.name ?? byAlias.get(name)?.name ?? name,
    get: (name) => byName.get(name),
  };
}

export type BuildMetaInput = {
  format: string;
  window: FormatMeta["window"];
  sources: FormatMeta["sources"];
  decks: readonly LabelledDeck[];
  unlabelledDecks: number;
  catalog: CardCatalog;
};

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** Aggregate labelled decklists into the per-archetype statistics of `meta/<format>.json`. */
export function buildMeta({
  format,
  window,
  sources,
  decks,
  unlabelledDecks,
  catalog,
}: BuildMetaInput): FormatMeta {
  const byArchetype = new Map<string, LabelledDeck[]>();
  for (const deck of decks) {
    const list = byArchetype.get(deck.archetype) ?? [];
    list.push(deck);
    byArchetype.set(deck.archetype, list);
  }

  const archetypes = [...byArchetype]
    .map(([name, list]) => {
      const stats = new Map<string, { decks: number; copies: number }>();
      for (const deck of list) {
        for (const [card, count] of deck.main) {
          const entry = stats.get(card) ?? { decks: 0, copies: 0 };
          entry.decks += 1;
          entry.copies += count;
          stats.set(card, entry);
        }
      }
      const cards = Object.fromEntries(
        [...stats]
          .sort(([a, x], [b, y]) => y.decks - x.decks || a.localeCompare(b))
          .map(([card, { decks: withCard, copies }]) => [
            card,
            { presence: round(withCard / list.length, 4), avgCopies: round(copies / withCard, 2) },
          ]),
      );
      return {
        name,
        decks: list.length,
        metaShare: round(list.length / decks.length, 4),
        ...mostCommonColor(list),
        cards,
      };
    })
    .sort((a, b) => b.decks - a.decks || a.name.localeCompare(b.name));

  const names = [...new Set(archetypes.flatMap((a) => Object.keys(a.cards)))].sort();
  const cards: Record<string, CardInfo> = {};
  for (const name of names) {
    const card = catalog.get(name);
    cards[name] = card
      ? { manaValue: card.manaValue, land: card.land, basic: card.basic }
      : { land: false, basic: false };
  }

  return {
    format,
    window,
    sources,
    totalDecks: decks.length + unlabelledDecks,
    unlabelledDecks,
    archetypes,
    cards,
    aliases: buildAliases(names, catalog),
  };
}

/** `{ colors }` with the most common deck color (ties: alphabetical), or nothing. */
function mostCommonColor(list: readonly LabelledDeck[]): { colors?: string } {
  const counts = new Map<string, number>();
  for (const { color } of list) if (color) counts.set(color, (counts.get(color) ?? 0) + 1);
  const [best] = [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return best ? { colors: best[0] } : {};
}

/** Other spellings of meta cards (face names, full DFC names), when they are unambiguous. */
function buildAliases(names: readonly string[], catalog: CardCatalog): Record<string, string> {
  const taken = new Set(names.map(cardLookupKey));
  const aliases = new Map<string, string | null>(); // null: ambiguous
  for (const name of names) {
    for (const alias of catalog.get(name)?.aliases ?? []) {
      const key = cardLookupKey(alias);
      if (taken.has(key)) continue;
      const existing = aliases.get(key);
      aliases.set(key, existing === undefined || existing === name ? name : null);
    }
  }
  return Object.fromEntries(
    [...aliases]
      .filter((entry): entry is [string, string] => entry[1] !== null)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}
