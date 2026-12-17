import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startMtgoSource, type MtgoNotice, type MtgoSource } from "../../src/mtgo/mtgo-source.js";
import type { SessionEvent } from "../../src/session.js";
import { fakeMtgo, gameStart, loginLine, stateLine, type FakeMtgo } from "./clickonce.js";
import { card } from "./game-log-writer.js";

const A = "0b5c7a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21";
const B = "9f8e7d6c-5b4a-4321-8fed-cba987654321";

let mtgo: FakeMtgo;
let source: MtgoSource | undefined;
beforeEach(async () => {
  mtgo = await fakeMtgo();
});
afterEach(async () => {
  await source?.stop();
  source = undefined;
  await rm(mtgo.root, { recursive: true, force: true });
});

function start(user?: string, rescanMs = 0, root = mtgo.root) {
  const events: SessionEvent[] = [];
  const notices: MtgoNotice[] = [];
  let caughtUp = false;
  source = startMtgoSource({
    root,
    ...(user ? { user } : {}),
    intervalMs: 10,
    rescanMs,
    onEvent: (event) => events.push(event),
    onNotice: (notice) => notices.push(notice),
    onCaughtUp: () => (caughtUp = true),
  });
  const summary = () =>
    events.map((event) =>
      event.type === "card_revealed" && "name" in event.card
        ? `${event.card.name} ${event.zone ?? "-"} ${event.turn ?? "-"}`
        : `${event.type} ${event.matchId}`,
    );
  return { events, notices, summary, caughtUp: () => caughtUp };
}

describe("startMtgoSource", () => {
  it("follows the match in progress: GUID from the file name, user from mtgo.log", async () => {
    await mtgo.writeMtgoLog([loginLine("Alice")]);
    const path = await mtgo.writeGameLog(A, gameStart);
    const { summary, events, caughtUp } = start();
    await vi.waitFor(() => expect(caughtUp()).toBe(true));
    expect(summary()).toEqual([`match_started ${A}`, "Island battlefield 2"]);
    expect(events[0]).toMatchObject({ type: "match_started", source: "mtgo" });

    await mtgo.appendSentences(path, [
      "@PTurn 3: Alice",
      `@PAlice casts ${card("Lightning Bolt")} targeting ${card("Delver of Secrets")}.`,
      `@PBob counters ${card("Lightning Bolt")} with ${card("Counterspell")}.`,
    ]);
    await vi.waitFor(() =>
      expect(summary()).toEqual([`match_started ${A}`, "Island battlefield 2", "Counterspell - 3"]),
    );
  });

  it("ends the match when mtgo.log says it is completed, and ignores other matches", async () => {
    await mtgo.writeMtgoLog([loginLine("Alice")]);
    await mtgo.writeGameLog(A, gameStart);
    const { summary } = start();
    await vi.waitFor(() => expect(summary()).toContain(`match_started ${A}`));

    await mtgo.appendMtgoLog([
      stateLine(B, "MatchNotJoinedEventUnderwayState", "MatchJoinedCompletedState"),
      stateLine(A, "MatchJoinedEventUnderwayState", "MatchJoinedSideboardingState"),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(summary()).not.toContain(`match_ended ${A}`);

    await mtgo.appendMtgoLog([
      stateLine(A, "MatchNotJoinedEventUnderwayState", "MatchJoinedCompletedState"),
      stateLine(A, "MatchJoinedCompletedState", "MatchClosedState"),
    ]);
    await vi.waitFor(() => expect(summary().at(-1)).toBe(`match_ended ${A}`));
    expect(summary().filter((line) => line.startsWith("match_ended"))).toHaveLength(1);
  });

  it("starts a new match when a second game log appears", async () => {
    await mtgo.writeMtgoLog([loginLine("Alice")]);
    const first = await mtgo.writeGameLog(A, gameStart);
    await mtgo.age(first, 5);
    const { summary } = start();
    await vi.waitFor(() => expect(summary()).toContain(`match_started ${A}`));

    await mtgo.writeGameLog(B, [...gameStart, `@PBob casts ${card("Kiln Fiend")}.`]);
    await vi.waitFor(() =>
      expect(summary()).toEqual([
        `match_started ${A}`,
        "Island battlefield 2",
        `match_started ${B}`,
        "Island battlefield 2",
        "Kiln Fiend stack 2",
      ]),
    );
  });

  it("lets --user override mtgo.log", async () => {
    await mtgo.writeMtgoLog([loginLine("Bob")]);
    await mtgo.writeGameLog(A, gameStart);
    const { summary } = start("alice");
    await vi.waitFor(() =>
      expect(summary()).toEqual([`match_started ${A}`, "Island battlefield 2"]),
    );
  });

  it("guesses the user from older game logs when mtgo.log does not say", async () => {
    const older = gameStart.map((line) => line.replaceAll("Bob", "Carol"));
    await mtgo.age(await mtgo.writeGameLog(B, older), 600);
    await mtgo.writeGameLog(A, gameStart);
    const { summary, notices } = start();
    await vi.waitFor(() =>
      expect(summary()).toEqual([`match_started ${A}`, "Island battlefield 2"]),
    );
    expect(notices).toEqual([]);
  });

  it("finds MTGO's folders right away when they appear after the agent started", async () => {
    const root = join(mtgo.root, "installed-later");
    const { summary, caughtUp } = start(undefined, 60_000, root);
    await vi.waitFor(() => expect(caughtUp()).toBe(true));

    const later = await fakeMtgo(root);
    await later.writeMtgoLog([loginLine("Alice")]);
    await later.writeGameLog(A, gameStart);
    await vi.waitFor(() =>
      expect(summary()).toEqual([`match_started ${A}`, "Island battlefield 2"]),
    );
  });

  it("says so when it cannot tell who the user is", async () => {
    await mtgo.writeGameLog(A, gameStart);
    const { summary, notices } = start();
    await vi.waitFor(() => expect(notices).toEqual(["unknown-user"]));
    expect(summary()).toEqual([`match_started ${A}`]);
  });

  it("does not bring back an old match on start, nor one mtgo.log says is over", async () => {
    await mtgo.writeMtgoLog([
      loginLine("Alice"),
      stateLine(B, "MatchJoinedEventUnderwayState", "MatchJoinedCompletedState"),
    ]);
    await mtgo.age(await mtgo.writeGameLog(A, gameStart), 120);
    const { summary, caughtUp } = start();
    await vi.waitFor(() => expect(caughtUp()).toBe(true));
    expect(summary()).toEqual([]);

    await mtgo.writeGameLog(B, gameStart);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(summary()).toEqual([]);
  });
});
