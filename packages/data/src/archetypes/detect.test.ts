import { describe, expect, it } from "vitest";
import { archetypeDisplayName, detectArchetype, detectColor, labelDeck } from "./detect.js";
import type { DeckCards } from "./detect.js";
import {
  parseArchetype,
  parseFallback,
  type ArchetypeRule,
  type Color,
  type ConditionType,
  type FormatRules,
} from "./rules.js";

const deck = (main: string[], side: string[] = []): DeckCards => ({
  main: new Map(main.map((name) => [name, 4])),
  side: new Map(side.map((name) => [name, 4])),
});

const rules = (archetypes: ArchetypeRule[], extra: Partial<FormatRules> = {}): FormatRules => ({
  archetypes,
  fallbacks: [],
  landColors: new Map<string, Color>([
    ["Mountain", "R"],
    ["Island", "U"],
    ["Plains", "W"],
    ["Rugged Highlands", "RG"],
  ]),
  nonLandColors: new Map<string, Color>([
    ["Lightning Bolt", "R"],
    ["Counterspell", "U"],
    ["Kuldotha Rebirth", "R"],
    ["Galvanic Blast", "R"],
    ["Journey to Nowhere", "W"],
  ]),
  ...extra,
});

const rule = (name: string, conditions: [ConditionType, string[]][], more = {}) =>
  parseArchetype({
    Name: name,
    Conditions: conditions.map(([Type, Cards]) => ({ Type, Cards })),
    ...more,
  });

// Ported from MTGOArchetypeParser.Tests/ConditionTests.cs: one archetype with one condition.
describe("conditions (ConditionTests.cs)", () => {
  const cases: [ConditionType, string[], string[], string[], boolean][] = [
    ["InMainboard", ["Card 1"], ["Card 1", "Card 2"], [], true],
    ["InSideboard", ["Card 1"], [], ["Card 1", "Card 2"], true],
    ["InMainOrSideboard", ["Card 1"], ["Card 1", "Card 2"], [], true],
    ["InMainOrSideboard", ["Card 1"], [], ["Card 1", "Card 2"], true],
    ["OneOrMoreInMainboard", ["Card 1", "Card 2"], ["Card 1", "Card 3"], [], true],
    ["OneOrMoreInMainboard", ["Card 1", "Card 2"], ["Card 2", "Card 3"], [], true],
    ["OneOrMoreInSideboard", ["Card 1", "Card 2"], [], ["Card 1", "Card 3"], true],
    ["OneOrMoreInSideboard", ["Card 1", "Card 2"], [], ["Card 2", "Card 3"], true],
    ["OneOrMoreInMainOrSideboard", ["Card 1", "Card 2"], ["Card 1", "Card 3"], [], true],
    ["OneOrMoreInMainOrSideboard", ["Card 1", "Card 2"], [], ["Card 2", "Card 3"], true],
    ["TwoOrMoreInMainboard", ["Card 1", "Card 2", "Card 3", "Card 4"], ["Card 1", "Card 5"], [], false],
    ["TwoOrMoreInMainboard", ["Card 1", "Card 2", "Card 3", "Card 4"], ["Card 1", "Card 3"], [], true],
    ["TwoOrMoreInMainboard", ["Card 1", "Card 2", "Card 3", "Card 4"], ["Card 2", "Card 3"], [], true],
    ["TwoOrMoreInSideboard", ["Card 1", "Card 2", "Card 3", "Card 4"], [], ["Card 1", "Card 5"], false],
    ["TwoOrMoreInSideboard", ["Card 1", "Card 2", "Card 3", "Card 4"], [], ["Card 1", "Card 3"], true],
    ["TwoOrMoreInSideboard", ["Card 1", "Card 2", "Card 3", "Card 4"], [], ["Card 2", "Card 3"], true],
    ["TwoOrMoreInMainOrSideboard", ["Card 1", "Card 2", "Card 3", "Card 4"], ["Card 1"], ["Card 5"], false],
    ["TwoOrMoreInMainOrSideboard", ["Card 1", "Card 2", "Card 3", "Card 4"], ["Card 1", "Card 3"], [], true],
    ["TwoOrMoreInMainOrSideboard", ["Card 1", "Card 2", "Card 3", "Card 4"], [], ["Card 2", "Card 3"], true],
    ["TwoOrMoreInMainOrSideboard", ["Card 1", "Card 2", "Card 3", "Card 4"], ["Card 1"], ["Card 4"], true],
    ["DoesNotContain", ["Card 1"], ["Card 2", "Card 3"], [], true],
    ["DoesNotContain", ["Card 1"], ["Card 1", "Card 3"], [], false],
    ["DoesNotContain", ["Card 1"], [], ["Card 1", "Card 3"], false],
    ["DoesNotContainMainboard", ["Card 1"], ["Card 2", "Card 3"], [], true],
    ["DoesNotContainMainboard", ["Card 1"], ["Card 1", "Card 3"], [], false],
    ["DoesNotContainMainboard", ["Card 1"], [], ["Card 1", "Card 3"], true],
    ["DoesNotContainSideboard", ["Card 1"], ["Card 2", "Card 3"], [], true],
    ["DoesNotContainSideboard", ["Card 1"], ["Card 1", "Card 3"], [], true],
    ["DoesNotContainSideboard", ["Card 1"], [], ["Card 1", "Card 3"], false],
  ]; // prettier-ignore

  it.each(cases)("%s %j with main %j side %j -> %s", (type, cards, main, side, succeeds) => {
    const archetype = rule("Test", [[type, cards]]);
    const result = detectArchetype(deck(main, side), rules([archetype]));
    if (succeeds) {
      expect(result.matches).toHaveLength(1);
      expect(result.matches[0]?.archetype).toBe(archetype);
      expect(result.matches[0]?.variant).toBeUndefined();
    } else {
      expect(result.matches).toHaveLength(0);
    }
  });

  it("skips conditions without cards", () => {
    const archetype = rule("Test", [["InMainboard", []]]);
    expect(detectArchetype(deck(["X"]), rules([archetype])).matches).toHaveLength(1);
  });
});

describe("detectColor", () => {
  it("needs a color in both lands and non-lands", () => {
    // Red from Mountain + Bolt; blue only from Island (no blue spells) does not count.
    expect(detectColor(deck(["Mountain", "Island", "Lightning Bolt"]), rules([]))).toBe("R");
  });

  it("orders colors WUBRG and counts the sideboard", () => {
    const d = deck(["Mountain", "Island", "Plains", "Lightning Bolt"], ["Counterspell"]);
    expect(detectColor(d, rules([]))).toBe("UR");
    const three = deck(
      ["Mountain", "Island", "Plains", "Lightning Bolt", "Counterspell"],
      ["Journey to Nowhere"],
    );
    expect(detectColor(three, rules([]))).toBe("WUR");
  });

  it("is colorless without colored lands", () => {
    expect(detectColor(deck(["Lightning Bolt"]), rules([]))).toBe("C");
  });
});

describe("archetypeDisplayName", () => {
  it.each([
    ["Kuldotha", true, "R", "Mono Red Kuldotha"],
    ["Kuldotha", true, "WR", "Boros Kuldotha"],
    ["Affinity", true, "UBR", "Grixis Affinity"],
    ["Midrange", true, "WUBRG", "5 Color Midrange"],
    ["Kuldotha", true, "C", "Kuldotha"],
    ["Kiln Fiend", false, "R", "Kiln Fiend"],
    ["GenericControl", false, "U", "Control"],
    ["HighTide", false, "U", "High Tide"],
    ["UBAffinity", false, "UB", "UB Affinity"],
  ] as const)("%s (color in name: %s, %s) -> %s", (name, includeColorInName, color, expected) => {
    expect(archetypeDisplayName({ name, includeColorInName }, color)).toBe(expected);
  });
});

describe("detectArchetype", () => {
  const kuldotha = rule("Kuldotha", [["InMainboard", ["Kuldotha Rebirth"]]], {
    IncludeColorInName: true,
  });

  it("names the match with the deck's color", () => {
    const d = deck(["Mountain", "Kuldotha Rebirth"]);
    expect(labelDeck(d, rules([kuldotha]))).toBe("Mono Red Kuldotha");
  });

  it("uses a matching variant's name, or the base name otherwise", () => {
    const withVariant = rule("Affinity", [["InMainboard", ["Frogmite"]]], {
      Variants: [
        {
          Name: "GalvanicAffinity",
          Conditions: [{ Type: "InMainboard", Cards: ["Galvanic Blast"] }],
        },
      ],
    });
    expect(labelDeck(deck(["Frogmite", "Galvanic Blast"]), rules([withVariant]))).toBe(
      "Galvanic Affinity",
    );
    expect(labelDeck(deck(["Frogmite"]), rules([withVariant]))).toBe("Affinity");
  });

  it("prefers the simpler rule on conflicts, and reports the conflict", () => {
    const simple = rule("Simple", [["InMainboard", ["A"]]]);
    const complex = rule("Complex", [
      ["InMainboard", ["A"]],
      ["InMainboard", ["B"]],
    ]);
    const result = detectArchetype(deck(["A", "B"]), rules([complex, simple]));
    expect(result.matches.map((m) => m.name)).toEqual(["Simple"]);
    expect(result.conflicts).toEqual(["Complex", "Simple"]);

    const unsolved = detectArchetype(deck(["A", "B"]), rules([complex, simple]), {
      conflictMode: "none",
    });
    expect(unsolved.matches).toHaveLength(2);
  });

  it("keeps file order on equal complexity", () => {
    const first = rule("First", [["InMainboard", ["A"]]]);
    const second = rule("Second", [["InMainboard", ["A"]]]);
    expect(labelDeck(deck(["A"]), rules([first, second]))).toBe("First");
  });

  describe("fallbacks", () => {
    const control = parseFallback({
      Name: "Control",
      IncludeColorInName: true,
      CommonCards: ["Counterspell", "Mulldrifter"],
    });
    const otherControl = parseFallback({
      Name: "BigControl",
      CommonCards: ["Counterspell", "Mulldrifter", "Ghostly Flicker"],
    });

    it("are used only when no rule matches", () => {
      const r = rules([kuldotha], { fallbacks: [control] });
      expect(labelDeck(deck(["Island", "Counterspell"]), r)).toBe("Mono Blue Control");
      expect(labelDeck(deck(["Mountain", "Kuldotha Rebirth", "Counterspell"]), r)).toBe(
        "Mono Red Kuldotha",
      );
    });

    it("need more than 10% overlap (copies / distinct entries, as in the original)", () => {
      const r = rules([], { fallbacks: [control] });
      // 4 copies over 40 entries = 0.1: not enough.
      const filler = Array.from({ length: 39 }, (_, i) => `Filler ${i}`);
      expect(labelDeck(deck(["Counterspell", ...filler]), r)).toBeUndefined();
      // 4 copies over 39 entries > 0.1.
      expect(labelDeck(deck(["Counterspell", ...filler.slice(1)]), r)).toBe("Control");
    });

    it("break ties by the shorter card list", () => {
      const r = rules([], { fallbacks: [otherControl, control] });
      expect(labelDeck(deck(["Counterspell"]), r)).toBe("Control");
    });

    it("return nothing when no common card is present", () => {
      expect(labelDeck(deck(["Lightning Bolt"]), rules([], { fallbacks: [control] }))).toBe(
        undefined,
      );
    });
  });

  it("detects a companion in the sideboard", () => {
    const result = detectArchetype(deck(["A"], ["Lurrus of the Dream-Den"]), rules([]));
    expect(result.companion).toBe("Lurrus of the Dream-Den");
  });
});

describe("parsing", () => {
  it("accepts any case for properties and condition types, like Newtonsoft", () => {
    const parsed = parseArchetype({
      name: "X",
      conditions: [{ type: "inmainboard", cards: ["A"] }],
    });
    expect(parsed.conditions[0]?.type).toBe("InMainboard");
  });

  it("rejects archetypes without conditions and unknown condition types", () => {
    expect(() => parseArchetype({ Name: "X", Conditions: [] })).toThrow(/no conditions/);
    expect(() => parseArchetype({ Name: "X", Conditions: [{ Type: "Nope", Cards: [] }] })).toThrow(
      /unknown condition type/,
    );
  });
});
