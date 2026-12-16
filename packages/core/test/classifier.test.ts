import { describe, expect, it } from "vitest";
import { createClassifier, type FormatMeta } from "../src/index.js";

const spell = { manaValue: 1, land: false, basic: false };
const basic = { manaValue: 0, land: true, basic: true };

const meta: FormatMeta = {
  format: "test",
  window: { from: "2026-11-01", to: "2026-11-30" },
  sources: { decklists: "x", formatData: "x", scryfall: "x" },
  totalDecks: 101,
  unlabelledDecks: 0,
  archetypes: [
    {
      name: "Madness",
      decks: 50,
      metaShare: 0.5,
      cards: {
        "Kiln Fiend": { presence: 1, avgCopies: 4 },
        "Lightning Bolt": { presence: 0.8, avgCopies: 4 },
        "Fire // Ice": { presence: 0.2, avgCopies: 1 },
        Mountain: { presence: 1, avgCopies: 14 },
      },
    },
    {
      name: "Burn",
      decks: 30,
      metaShare: 0.3,
      cards: {
        "Lightning Bolt": { presence: 1, avgCopies: 4 },
        Fireblast: { presence: 0.9, avgCopies: 4 },
        Mountain: { presence: 1, avgCopies: 18 },
      },
    },
    {
      name: "Faeries",
      decks: 20,
      metaShare: 0.2,
      cards: {
        "Spellstutter Sprite": { presence: 1, avgCopies: 4 },
        Counterspell: { presence: 1, avgCopies: 4 },
        Island: { presence: 1, avgCopies: 12 },
      },
    },
    {
      name: "Tiny",
      decks: 1,
      metaShare: 0.0001,
      cards: { "Weird Card": { presence: 1, avgCopies: 1 } },
    },
  ],
  cards: {
    "Kiln Fiend": spell,
    "Lightning Bolt": spell,
    "Fire // Ice": spell,
    Fireblast: spell,
    "Spellstutter Sprite": spell,
    Counterspell: spell,
    "Weird Card": spell,
    Mountain: basic,
    Island: basic,
  },
  aliases: { fire: "Fire // Ice", ice: "Fire // Ice" },
};

const classifier = createClassifier(meta);

/** The formula from CLAUDE.md, written out by hand for the fixture. */
function expectedPosterior(logScores: number[]): number[] {
  const exps = logScores.map(Math.exp);
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((x) => x / sum);
}

describe("createClassifier", () => {
  it("returns the priors (with the floor) when nothing was seen", () => {
    const expected = expectedPosterior([0.5, 0.3, 0.2, 0.002].map(Math.log));
    classifier.posterior([]).forEach((p, i) => expect(p).toBeCloseTo(expected[i] ?? NaN, 12));
  });

  it("applies smoothed likelihoods (default alpha 0.1)", () => {
    const L = (withCard: number, decks: number) => Math.log((withCard + 0.1) / (decks + 0.2));
    const expected = expectedPosterior([
      Math.log(0.5) + L(40, 50) + L(0, 50),
      Math.log(0.3) + L(30, 30) + L(27, 30),
      Math.log(0.2) + L(0, 20) + L(0, 20),
      Math.log(0.002) + L(0, 1) + L(0, 1),
    ]);
    const posterior = classifier.posterior(["Lightning Bolt", "Fireblast"]);
    posterior.forEach((p, i) => expect(p).toBeCloseTo(expected[i] ?? NaN, 12));
  });

  it("ranks the top archetypes and sums the rest in other", () => {
    const result = classifier.classify(["Kiln Fiend"]);
    expect(result.ranked.map((r) => r.name)).toEqual(["Madness", "Burn", "Faeries"]);
    expect(result.ranked[0]?.probability).toBeGreaterThan(0.9);
    const total = result.ranked.reduce((sum, r) => sum + r.probability, result.other);
    expect(total).toBeCloseTo(1, 12);
  });

  it("changes its mind as more cards are seen", () => {
    expect(classifier.classify(["Lightning Bolt"]).ranked[0]?.name).toBe("Madness");
    expect(classifier.classify(["Lightning Bolt", "Fireblast"]).ranked[0]?.name).toBe("Burn");
  });

  it("counts each card once, whatever the spelling", () => {
    const result = classifier.classify(["Kiln Fiend", "kiln fiend", "  Kiln  Fiend", "Ice"]);
    expect(result.seen).toEqual(["Kiln Fiend", "Fire // Ice"]);
    expect(classifier.posterior(["Kiln Fiend", "KILN FIEND"])).toEqual(
      classifier.posterior(["Kiln Fiend"]),
    );
  });

  it("reports and ignores unknown cards", () => {
    const result = classifier.classify(["Kiln Fiend", "Black Lotus"]);
    expect(result.unknownCards).toEqual(["Black Lotus"]);
    expect(classifier.posterior(["Kiln Fiend", "Black Lotus"])).toEqual(
      classifier.posterior(["Kiln Fiend"]),
    );
  });

  it("explains: the strongest cards first, with the sign of their effect", () => {
    const madness = classifier.classify(["Lightning Bolt", "Kiln Fiend", "Counterspell"]).ranked[0];
    expect(madness?.name).toBe("Madness");
    expect(madness?.evidence.map((e) => e.card)).toEqual([
      "Kiln Fiend",
      "Counterspell",
      "Lightning Bolt",
    ]);
    const [kiln, counterspell] = madness?.evidence ?? [];
    expect(kiln?.llr).toBeGreaterThan(0);
    expect(counterspell?.llr).toBeLessThan(0);
  });

  it("expects unseen, non-basic cards of the likely archetypes", () => {
    const { expect: cards } = classifier.classify(["Kiln Fiend"]);
    expect(cards[0]?.card).toBe("Lightning Bolt");
    expect(cards.map((c) => c.card)).not.toContain("Kiln Fiend");
    expect(cards.map((c) => c.card)).not.toContain("Mountain");
    expect(cards[0]?.probability).toBeGreaterThan(0.7);
  });
});
