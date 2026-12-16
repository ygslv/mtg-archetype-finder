import type { AgentMessage } from "@scout/core";
import { describe, expect, it } from "vitest";
import { createCardNames } from "../src/arena/cards.js";
import { createSession, type SessionEvent } from "../src/session.js";

const at = "2026-12-16T20:00:00.000Z";
const started = (matchId: string, source: "arena" | "mtgo" = "arena"): SessionEvent => ({
  type: "match_started",
  source,
  matchId,
  at,
});
const ended = (matchId: string): SessionEvent => ({
  type: "match_ended",
  source: "arena",
  matchId,
  at,
});
const revealed = (matchId: string, card: number | string): SessionEvent => ({
  type: "card_revealed",
  matchId,
  card: typeof card === "number" ? { grpId: card } : { name: card },
  zone: "stack",
  turn: 2,
  at,
});

function setup(cards: Record<string, string>, lookup?: (grpId: number) => Promise<string>) {
  const messages: AgentMessage[] = [];
  const unknown: number[] = [];
  const session = createSession({
    names: createCardNames(cards, lookup),
    onMessage: (message) => messages.push(message),
    onUnknownCard: (grpId) => unknown.push(grpId),
  });
  return { session, messages, unknown };
}

describe("createSession", () => {
  it("names cards, dedupes by name and keeps order across async lookups", async () => {
    const slow = (grpId: number) =>
      new Promise<string>((resolve) => setTimeout(() => resolve(`Card ${grpId}`), 20));
    const { session, messages, unknown } = setup(
      { "1": "Llanowar Elves", "2": "Llanowar Elves" },
      slow,
    );
    for (const event of [started("m"), revealed("m", 9), revealed("m", 1), revealed("m", 2)]) {
      session.handle(event);
    }
    await session.idle();
    expect(messages.map((m) => (m.type === "card_seen" ? m.cardName : m.type))).toEqual([
      "match_started",
      "Card 9",
      "Llanowar Elves",
    ]);
    expect(messages[2]).toEqual({
      type: "card_seen",
      source: "arena",
      gameId: "m",
      cardName: "Llanowar Elves",
      zone: "stack",
      turn: 2,
      at,
    });
    expect(unknown).toEqual([]);
  });

  it("gives a snapshot of the match in progress, and none after it ends", async () => {
    const { session, unknown } = setup({ "1": "Llanowar Elves" });
    session.handle(started("m"));
    session.handle(revealed("m", 1));
    session.handle(revealed("m", 7));
    await session.idle();
    expect(session.snapshot().map((m) => m.type)).toEqual(["match_started", "card_seen"]);
    expect(unknown).toEqual([7]);

    session.handle(ended("m"));
    await session.idle();
    expect(session.snapshot()).toEqual([]);
  });

  it("keeps the cards when Arena reconnects to the same match", async () => {
    const { session, messages } = setup({ "1": "Llanowar Elves" });
    for (const event of [started("m"), revealed("m", 1), started("m"), revealed("m", 1)]) {
      session.handle(event);
    }
    await session.idle();
    expect(messages.map((m) => m.type)).toEqual(["match_started", "card_seen"]);
  });

  it("takes MTGO card names as they are and tags cards with the match's game", async () => {
    const { session, messages } = setup({});
    for (const event of [
      started("g", "mtgo"),
      revealed("g", "Kiln Fiend"),
      revealed("g", "Kiln Fiend"),
    ]) {
      session.handle(event);
    }
    await session.idle();
    expect(messages).toEqual([
      { type: "match_started", source: "mtgo", gameId: "g", at },
      {
        type: "card_seen",
        source: "mtgo",
        gameId: "g",
        cardName: "Kiln Fiend",
        zone: "stack",
        turn: 2,
        at,
      },
    ]);
  });

  it("lets the newest match win, whatever its game", async () => {
    const { session, messages } = setup({ "1": "Llanowar Elves" });
    for (const event of [
      started("a"),
      revealed("a", 1),
      started("g", "mtgo"),
      revealed("a", 1),
      ended("a"),
      revealed("g", "Kiln Fiend"),
    ]) {
      session.handle(event);
    }
    await session.idle();
    expect(messages.map((m) => `${m.type} ${"gameId" in m ? m.gameId : ""}`)).toEqual([
      "match_started a",
      "card_seen a",
      "match_started g",
      "card_seen g",
    ]);
    expect(session.snapshot().map((m) => m.type)).toEqual(["match_started", "card_seen"]);
  });
});
