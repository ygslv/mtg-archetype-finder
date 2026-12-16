/**
 * Shape of `meta/<format>.json`, built by `@scout/data` and read by the classifier.
 * Card names are canonical English names (front face for double-faced cards, `A // B` for
 * split cards).
 */

export type CardInfo = {
  /** Unknown for cards our card database does not have yet. */
  manaValue?: number;
  land: boolean;
  basic: boolean;
};

export type ArchetypeCardStats = {
  /** Share of this archetype's decks that play the card in the main deck (0..1). */
  presence: number;
  /** Average main-deck copies, over the decks that play it. */
  avgCopies: number;
};

export type ArchetypeMeta = {
  name: string;
  /** Number of decklists with this archetype in the window. */
  decks: number;
  /** decks / all labelled decks. */
  metaShare: number;
  /** Most common deck color in WUBRG order ("UB", "R"...), "C" for colorless. */
  colors?: string;
  cards: Record<string, ArchetypeCardStats>;
};

export type FormatMeta = {
  format: string;
  window: { from: string; to: string };
  /** Exact inputs, so a build can be reproduced. */
  sources: { decklists: string; formatData: string; scryfall: string };
  /** All decklists in the window, labelled or not. */
  totalDecks: number;
  /** Decklists the archetype rules could not label (left out of `archetypes`). */
  unlabelledDecks: number;
  /** Sorted by decks, most played first. */
  archetypes: ArchetypeMeta[];
  /** Every card that appears in `archetypes`. */
  cards: Record<string, CardInfo>;
  /** Lookup key (see `cardLookupKey`) of another way to write a card -> canonical name. */
  aliases: Record<string, string>;
};
