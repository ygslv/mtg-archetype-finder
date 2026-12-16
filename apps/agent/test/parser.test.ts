import { describe, expect, it } from "vitest";
import cardsFile from "../../../meta/arena-cards.json" with { type: "json" };
import { createArenaParser, type ParserEvent } from "../src/arena/parser.js";
import { fixtureLines } from "./fixture.js";

const names: Record<string, string> = cardsFile.cards;

function run(lines: readonly string[]): ParserEvent[] {
  const parser = createArenaParser();
  return lines.flatMap((line) => parser.feed(line));
}

/** Matches as `matchId -> opponent card names in the order they showed up`. */
function opponentCards(events: readonly ParserEvent[]): Record<string, string[]> {
  const matches: Record<string, string[]> = {};
  for (const event of events) {
    if (event.type === "match_started") matches[event.matchId] = [];
    if (event.type === "card_revealed") {
      matches[event.matchId]?.push(names[String(event.grpId)] ?? `#${event.grpId}`);
    }
  }
  return matches;
}

// Golden lists, checked by hand against the logs (manasight-corpus, see fixtures/NOTICE.md).
describe("corpus logs", () => {
  it("finds both Bo1 matches and the opponent's cards (local seat 2, then 1)", () => {
    const events = run(fixtureLines("standard-bo1.log.gz"));
    expect(events[0]).toEqual({ type: "detailed_logs", enabled: true });
    expect(opponentCards(events)).toEqual({
      "e37462bf-340a-48f0-bf2b-e48b496dbc01": [
        "Ba Sing Se",
        "Gene Pollinator",
        "Bramble Familiar",
        "Scrapshooter",
      ],
      "983b8fe7-ea3d-4d48-9971-abd66afebc46": [
        "Botanical Sanctum",
        "Llanowar Elves",
        "Willowrush Verge",
        "Spider Manifestation",
        "Multiversal Passage",
        "Badgermole Cub",
        "Gene Pollinator",
        "Restless Vinestalk",
        "Ouroboroid",
      ],
    });
    expect(events.filter((e) => e.type === "match_ended")).toHaveLength(2);
  });

  it("keeps all games of a Bo3 under one match", () => {
    const events = run(fixtureLines("standard-bo3.log.gz"));
    expect(events.filter((e) => e.type === "match_started")).toHaveLength(1);
    expect(opponentCards(events)["fbe85a10-cac5-404d-8f88-39c24855b0c4"]).toEqual([
      "Icetill Explorer",
      "Forest",
      "Sazh's Chocobo",
      "Promising Vein",
      "Badgermole Cub",
      "Ba Sing Se",
      "Llanowar Elves", // game 2 from here
      "Webstrike Elite",
      "Sapling Nursery",
      "Fabled Passage",
      "Heritage Reclamation",
    ]);
  });

  it("records zone, turn and log time", () => {
    const first = run(fixtureLines("standard-bo1.log.gz")).find((e) => e.type === "card_revealed");
    expect(first).toEqual({
      type: "card_revealed",
      matchId: "e37462bf-340a-48f0-bf2b-e48b496dbc01",
      grpId: 97547,
      zone: "battlefield",
      turn: 1,
      at: "2026-02-24T03:30:16.344Z",
    });
  });

  it("reports when Detailed Logs are off", () => {
    expect(run(fixtureLines("detailed-logs-disabled.log.gz"))).toEqual([
      { type: "detailed_logs", enabled: false },
    ]);
  });
});

// Small hand-made logs for the edge cases.
const room = (stateType: string, matchId = "m1") =>
  JSON.stringify({
    timestamp: "1771903769076",
    matchGameRoomStateChangedEvent: {
      gameRoomInfo: {
        stateType: `MatchGameRoomStateType_${stateType}`,
        gameRoomConfig: { matchId },
      },
    },
  });
const gre = (...messages: unknown[]) =>
  JSON.stringify({
    timestamp: "1771903770000",
    greToClientEvent: { greToClientMessages: messages },
  });
const connect = (seat: number) => ({ type: "GREMessageType_ConnectResp", systemSeatIds: [seat] });
const state = (objects: object[], extra: object = {}) => ({
  type: "GREMessageType_GameStateMessage",
  gameStateMessage: { type: "GameStateType_Diff", gameObjects: objects, ...extra },
});
const card = (grpId: number, ownerSeatId: number, visibility = "Public", type = "Card") => ({
  instanceId: grpId,
  grpId,
  type: `GameObjectType_${type}`,
  zoneId: 28,
  visibility: `Visibility_${visibility}`,
  ownerSeatId,
});
const revealed = (events: ParserEvent[]) =>
  events.flatMap((e) => (e.type === "card_revealed" ? [e.grpId] : []));

describe("edge cases", () => {
  it("only reports public cards of the other seat, once each", () => {
    const events = run([
      room("Playing"),
      gre(connect(1)),
      gre(
        state([
          card(1, 1),
          card(2, 2),
          card(3, 2, "Private"),
          card(4, 2, "Public", "Token"),
          card(5, 2, "Public", "Ability"),
          card(6, 2, "Public", "Adventure"),
          card(7, 2, "Public", "RevealedCard"),
        ]),
      ),
      gre(state([card(2, 2)])),
    ]);
    expect(revealed(events)).toEqual([2, 7]);
  });

  it("finds the local seat from our private hand when there is no ConnectResp", () => {
    const events = run([room("Playing"), gre(state([card(10, 2), card(11, 1, "Private")]))]);
    expect(revealed(events)).toEqual([10]);
  });

  it("waits for the seat before reporting cards seen earlier", () => {
    const events = run([room("Playing"), gre(state([card(10, 2)])), gre(connect(1))]);
    expect(revealed(events)).toEqual([]);
    const later = run([
      room("Playing"),
      gre(state([card(10, 2)])),
      gre(state([card(11, 1, "Private")])),
    ]);
    expect(revealed(later)).toEqual([10]);
  });

  it("accepts a ConnectResp that arrives just before the match starts", () => {
    const events = run([gre(connect(2)), room("Playing"), gre(state([card(20, 1), card(21, 2)]))]);
    expect(revealed(events)).toEqual([20]);
  });

  it("forgets everything when a match ends", () => {
    const events = run([
      room("Playing", "a"),
      gre(connect(1)),
      gre(state([card(30, 2)])),
      room("MatchCompleted", "a"),
      gre(connect(2)),
      room("Playing", "b"),
      gre(state([card(30, 1), card(31, 2)])),
    ]);
    expect(events.map((e) => e.type)).toEqual([
      "match_started",
      "card_revealed",
      "match_ended",
      "match_started",
      "card_revealed",
    ]);
    expect(revealed(events)).toEqual([30, 30]);
  });

  it("ends an abandoned match when the next one starts", () => {
    const events = run([room("Playing", "a"), room("Playing", "b")]);
    expect(events.map((e) => e.type)).toEqual(["match_started", "match_ended", "match_started"]);
  });

  it("skips noise, client messages and truncated JSON", () => {
    const line = gre(connect(1));
    expect(
      run([
        "BoxCollider does not support negative scale or size.",
        "[UnityCrossThreadLogger]2/23/2026 7:29:31 PM: Match to <redacted>: GreToClientEvent",
        '{ "greToClientEvent": { "greToClientMessages": [ { "type"',
        "{",
        '  "requestId": 4,',
        line.slice(0, 20),
      ]),
    ).toEqual([]);
  });

  it("ignores cards before any match started", () => {
    expect(run([gre(connect(1)), gre(state([card(40, 2)]))])).toEqual([]);
  });

  it("names zones and tracks the turn", () => {
    const [, event] = run([
      room("Playing"),
      gre(
        connect(1),
        state([card(50, 2)], {
          type: "GameStateType_Full",
          zones: [{ zoneId: 28, type: "ZoneType_Battlefield" }],
          turnInfo: { turnNumber: 3 },
        }),
      ),
    ]);
    expect(event).toMatchObject({ grpId: 50, zone: "battlefield", turn: 3 });
  });
});
