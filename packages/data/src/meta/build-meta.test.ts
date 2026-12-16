import { describe, expect, it } from "vitest";
import type { ScryfallCard } from "../sources/scryfall.js";
import { buildMeta, createCardCatalog, type LabelledDeck } from "./build-meta.js";

const card = (name: string, more: Partial<ScryfallCard> = {}): ScryfallCard => ({
  name,
  aliases: [name],
  manaValue: 1,
  land: false,
  basic: false,
  ...more,
});

const catalog = createCardCatalog([
  card("Kiln Fiend", { manaValue: 4 }),
  card("Lightning Bolt"),
  card("Mountain", { manaValue: 0, land: true, basic: true }),
  card("Fire // Ice", { aliases: ["Fire // Ice", "Fire", "Ice"], manaValue: 4 }),
  card("Start // Fire", { aliases: ["Start // Fire", "Start", "Fire"], manaValue: 5 }),
  card("Delver of Secrets", {
    aliases: ["Delver of Secrets", "Delver of Secrets // Insectile Aberration", "Insectile Aberration"],
  }),
]);

const deck = (archetype: string, cards: Record<string, number>): LabelledDeck => ({
  archetype,
  main: new Map(Object.entries(cards)),
});

const meta = buildMeta({
  format: "pauper",
  window: { from: "2026-11-01", to: "2026-11-30" },
  sources: { decklists: "a", formatData: "b", scryfall: "c" },
  unlabelledDecks: 1,
  catalog,
  decks: [
    { ...deck("Madness", { "Kiln Fiend": 4, "Lightning Bolt": 4, Mountain: 16 }), color: "R" },
    { ...deck("Madness", { "Kiln Fiend": 3, Mountain: 17 }), color: "BR" },
    { ...deck("Madness", { "Kiln Fiend": 4, "Lightning Bolt": 2, Mountain: 16 }), color: "R" },
    deck("Faeries", { "Delver of Secrets": 4, "Fire // Ice": 2, "Mystery Card": 1 }),
  ],
});

describe("createCardCatalog", () => {
  it("maps face names to canonical names, unless ambiguous", () => {
    expect(catalog.canonical("Insectile Aberration")).toBe("Delver of Secrets");
    expect(catalog.canonical("Ice")).toBe("Fire // Ice");
    expect(catalog.canonical("Fire")).toBe("Fire"); // Fire // Ice or Start // Fire?
    expect(catalog.canonical("Unknown")).toBe("Unknown");
  });
});

describe("buildMeta", () => {
  it("counts decks and meta share", () => {
    expect(meta.totalDecks).toBe(5);
    expect(meta.unlabelledDecks).toBe(1);
    expect(meta.archetypes.map((a) => [a.name, a.decks, a.metaShare])).toEqual([
      ["Madness", 3, 0.75],
      ["Faeries", 1, 0.25],
    ]);
  });

  it("stores the most common deck color, if known", () => {
    expect(meta.archetypes[0]?.colors).toBe("R");
    expect(meta.archetypes[1]?.colors).toBeUndefined();
  });

  it("computes presence and average copies over the decks that play a card", () => {
    const madness = meta.archetypes[0];
    expect(madness?.cards["Kiln Fiend"]).toEqual({ presence: 1, avgCopies: 3.67 });
    expect(madness?.cards["Lightning Bolt"]).toEqual({ presence: 0.6667, avgCopies: 3 });
    expect(Object.keys(madness?.cards ?? {})).toEqual(["Kiln Fiend", "Mountain", "Lightning Bolt"]);
  });

  it("adds card facts, without a mana value for unknown cards", () => {
    expect(meta.cards["Mountain"]).toEqual({ manaValue: 0, land: true, basic: true });
    expect(meta.cards["Mystery Card"]).toEqual({ land: false, basic: false });
  });

  it("lists unambiguous aliases of meta cards", () => {
    expect(meta.aliases).toEqual({
      fire: "Fire // Ice", // Start // Fire is not in this meta.
      ice: "Fire // Ice",
      "delver of secrets // insectile aberration": "Delver of Secrets",
      "insectile aberration": "Delver of Secrets",
    });
  });
});
