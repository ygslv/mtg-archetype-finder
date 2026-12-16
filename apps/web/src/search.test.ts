import { describe, expect, it } from "vitest";
import { createSearchIndex, fold, searchCards } from "./search";
import { TEST_META } from "./test-meta";

const index = createSearchIndex(TEST_META);

describe("searchCards", () => {
  it("puts names that start with the query first", () => {
    expect(searchCards(index, "fi")).toEqual(["Fiery Temper", "Fireblast", "Fire // Ice"]);
  });

  it("then names with a word starting with it, then substrings", () => {
    expect(searchCards(index, "bolt")).toEqual(["Lightning Bolt"]);
    expect(searchCards(index, "ast")).toEqual(["Fireblast"]);
    expect(searchCards(index, "spell")).toEqual(["Spellstutter Sprite", "Counterspell"]);
  });

  it("ignores case and accents and matches aliases", () => {
    expect(searchCards(index, "LIM-DUL")).toEqual(["Lim-Dûl's Vault"]);
    expect(searchCards(index, "ice")).toContain("Fire // Ice");
  });

  it("skips cards already seen and respects the limit", () => {
    expect(searchCards(index, "fi", new Set(["Fireblast"]))).not.toContain("Fireblast");
    expect(searchCards(index, "e", new Set(), 2)).toHaveLength(2);
    expect(searchCards(index, "   ")).toEqual([]);
  });

  it("orders equal matches by how much they are played", () => {
    // Fiery Temper 0.5 × 0.95 > Fireblast 0.5 × 0.9 > Fire // Ice 0.4 × 0.3.
    expect(searchCards(index, "fire")).toEqual(["Fireblast", "Fire // Ice"]);
    expect(searchCards(index, "fi").slice(0, 2)).toEqual(["Fiery Temper", "Fireblast"]);
  });

  it("folds text", () => {
    expect(fold("  Lim-Dûl’s  Vault ")).toBe("lim-dul's vault");
  });
});
