import { describe, expect, it } from "vitest";
import { cardLookupKey, createCardIndex, normalizeCardName } from "../src/index.js";

describe("normalizeCardName", () => {
  it.each([
    ["  Kiln   Fiend ", "Kiln Fiend"],
    ["Ghirapur Æther Grid", "Ghirapur Æther Grid"],
    ["Akroma’s Will", "Akroma's Will"],
    ["Fire//Ice", "Fire // Ice"],
    ["Fire / Ice", "Fire // Ice"],
    ["Fire  //  Ice", "Fire // Ice"],
    ["Lim-Dûl's Vault", "Lim-Dûl's Vault"],
  ])("%j -> %j", (input, expected) => {
    expect(normalizeCardName(input)).toBe(expected);
  });

  it("lookup keys ignore case", () => {
    expect(cardLookupKey("KILN fiend")).toBe(cardLookupKey("Kiln Fiend"));
  });
});

describe("createCardIndex", () => {
  const index = createCardIndex({
    cards: {
      "Fire // Ice": { manaValue: 4, land: false, basic: false },
      "Delver of Secrets": { manaValue: 1, land: false, basic: false },
      Island: { manaValue: 0, land: true, basic: true },
    },
    aliases: {
      fire: "Fire // Ice",
      ice: "Fire // Ice",
      "insectile aberration": "Delver of Secrets",
      "delver of secrets // insectile aberration": "Delver of Secrets",
    },
  });

  it.each([
    ["island", "Island"],
    ["fire // ice", "Fire // Ice"],
    ["Fire/Ice", "Fire // Ice"],
    ["Ice", "Fire // Ice"],
    ["Insectile Aberration", "Delver of Secrets"],
    ["Delver of Secrets // Insectile Aberration", "Delver of Secrets"],
  ])("resolves %j", (input, expected) => {
    expect(index.resolve(input)).toBe(expected);
  });

  it("returns undefined for unknown cards", () => {
    expect(index.resolve("Black Lotus")).toBeUndefined();
  });

  it("lists canonical names sorted", () => {
    expect(index.names).toEqual(["Delver of Secrets", "Fire // Ice", "Island"]);
  });
});
