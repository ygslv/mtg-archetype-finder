import { describe, expect, it } from "vitest";
import type { PreparedDeck } from "../meta/pipeline.js";
import { createRandom, shuffle, splitByEvent } from "./evaluate.js";

const deck = (event: string, player: string) =>
  ({ deck: { event, player }, archetype: "A", main: new Map() }) as unknown as PreparedDeck;

describe("evaluation helpers", () => {
  it("are deterministic for a seed", () => {
    expect(shuffle([1, 2, 3, 4, 5], createRandom(1))).toEqual(
      shuffle([1, 2, 3, 4, 5], createRandom(1)),
    );
    expect(createRandom(1)()).not.toBe(createRandom(2)());
  });

  it("shuffle keeps every item", () => {
    expect(shuffle([1, 2, 3, 4, 5], createRandom(3)).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("splits by whole events", () => {
    const decks = ["e1", "e2", "e3", "e4", "e5"].flatMap((e) => [deck(e, "p1"), deck(e, "p2")]);
    const { train, test } = splitByEvent(decks, 0.2, createRandom(1));
    expect(test).toHaveLength(2);
    expect(train).toHaveLength(8);
    const testEvents = new Set(test.map((d) => d.deck.event));
    expect(testEvents.size).toBe(1);
    expect(train.some((d) => testEvents.has(d.deck.event))).toBe(false);
  });
});
