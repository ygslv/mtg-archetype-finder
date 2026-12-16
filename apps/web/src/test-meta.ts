import type { FormatMeta } from "@scout/core";

const spell = { manaValue: 1, land: false, basic: false };

/** Small hand-made meta for the web tests. */
export const TEST_META: FormatMeta = {
  format: "pauper",
  window: { from: "2026-11-14", to: "2026-12-13" },
  sources: { decklists: "a", formatData: "b", scryfall: "c" },
  totalDecks: 100,
  unlabelledDecks: 0,
  archetypes: [
    {
      name: "Red Madness",
      decks: 50,
      metaShare: 0.5,
      colors: "R",
      cards: {
        "Lightning Bolt": { presence: 1, avgCopies: 4 },
        Fireblast: { presence: 0.9, avgCopies: 4 },
        "Fiery Temper": { presence: 0.95, avgCopies: 4 },
        Mountain: { presence: 1, avgCopies: 16 },
      },
    },
    {
      name: "Dimir Faeries",
      decks: 40,
      metaShare: 0.4,
      colors: "UB",
      cards: {
        "Spellstutter Sprite": { presence: 1, avgCopies: 4 },
        Counterspell: { presence: 1, avgCopies: 4 },
        "Lim-Dûl's Vault": { presence: 0.2, avgCopies: 1 },
        "Fire // Ice": { presence: 0.3, avgCopies: 1 },
      },
    },
    {
      name: "Elves",
      decks: 10,
      metaShare: 0.1,
      colors: "G",
      cards: { "Llanowar Elves": { presence: 1, avgCopies: 4 } },
    },
  ],
  cards: {
    "Lightning Bolt": spell,
    Fireblast: spell,
    "Fiery Temper": spell,
    Mountain: { manaValue: 0, land: true, basic: true },
    "Spellstutter Sprite": spell,
    Counterspell: spell,
    "Lim-Dûl's Vault": spell,
    "Fire // Ice": spell,
    "Llanowar Elves": spell,
  },
  aliases: { fire: "Fire // Ice", ice: "Fire // Ice" },
};
