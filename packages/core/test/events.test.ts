import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { describe, expect, it } from "vitest";
import agentSchema from "../schema/agent-message.schema.json" with { type: "json" };
import schema from "../schema/card-seen-event.schema.json" with { type: "json" };
import {
  AGENT_SOURCES,
  CARD_EVENT_SOURCES,
  isAgentMessage,
  isCardSeenEvent,
  isHelloMessage,
  isMatchEvent,
  type CardSeenEvent,
  type HelloMessage,
  type MatchEvent,
} from "../src/index.js";

// ajv-formats is CommonJS; under NodeNext its default export arrives wrapped.
const addFormats = addFormatsModule as unknown as typeof addFormatsModule.default;

const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);
const validateWithSchema = ajv.compile(schema);

const minimal: CardSeenEvent = {
  type: "card_seen",
  source: "manual",
  gameId: "g1",
  cardName: "Kiln Fiend",
  at: "2026-12-16T20:15:00Z",
};

const full: CardSeenEvent = {
  ...minimal,
  source: "arena",
  zone: "battlefield",
  turn: 3,
  at: "2026-12-16T22:15:00.123+02:00",
};

const invalid: Record<string, unknown> = {
  "not an object": "card_seen",
  null: null,
  array: [minimal],
  "wrong type": { ...minimal, type: "card_played" },
  "unknown source": { ...minimal, source: "paper" },
  "empty gameId": { ...minimal, gameId: "" },
  "missing cardName": { ...minimal, cardName: undefined },
  "empty cardName": { ...minimal, cardName: "" },
  "numeric zone": { ...minimal, zone: 1 },
  "fractional turn": { ...minimal, turn: 2.5 },
  "negative turn": { ...minimal, turn: -1 },
  "date without time": { ...minimal, at: "2026-12-16" },
  "time without zone": { ...minimal, at: "2026-12-16T20:15:00" },
  "not a date": { ...minimal, at: "yesterday" },
  "extra property": { ...minimal, player: "opponent" },
};

/** JSON round trip, so `undefined` fields disappear exactly as they would on the wire. */
const wire = (value: unknown): unknown =>
  value === undefined ? undefined : JSON.parse(JSON.stringify(value));

describe("CardSeenEvent", () => {
  it.each([
    ["minimal", minimal],
    ["full", full],
  ])("accepts a %s event", (_name, event) => {
    expect(validateWithSchema(event), JSON.stringify(validateWithSchema.errors)).toBe(true);
    expect(isCardSeenEvent(event)).toBe(true);
  });

  it.each(Object.entries(invalid))("rejects: %s", (_name, value) => {
    const payload = wire(value);
    expect(validateWithSchema(payload)).toBe(false);
    expect(isCardSeenEvent(payload)).toBe(false);
  });

  it("lists the same sources in the schema and in TS", () => {
    expect(schema.properties.source.enum).toEqual([...CARD_EVENT_SOURCES]);
  });

  it("lists the same properties in the schema and in TS", () => {
    expect(Object.keys(schema.properties).sort()).toEqual(Object.keys(full).sort());
  });
});

const validateAgentMessage = (() => {
  const agentAjv = new Ajv2020({ strict: true, allErrors: true });
  addFormats(agentAjv);
  agentAjv.addSchema(schema);
  return agentAjv.compile(agentSchema);
})();

describe("AgentMessage", () => {
  const hello: HelloMessage = {
    type: "hello",
    agent: "scout-agent",
    version: "0.1.0",
    sources: ["arena", "mtgo"],
  };
  const started: MatchEvent = {
    type: "match_started",
    source: "arena",
    gameId: "e37462bf",
    at: "2026-12-16T20:15:00Z",
  };

  it.each([
    ["hello", hello],
    ["hello watching nothing yet", { ...hello, sources: [] }],
    ["match_started", started],
    ["match_ended", { ...started, type: "match_ended" }],
    ["card_seen", full],
  ])("accepts %s", (_name, message) => {
    expect(validateAgentMessage(message), JSON.stringify(validateAgentMessage.errors)).toBe(true);
    expect(isAgentMessage(message)).toBe(true);
  });

  it("lists the same agent sources in the schema and in TS", () => {
    expect(agentSchema.$defs.hello.properties.sources.items.enum).toEqual([...AGENT_SOURCES]);
  });

  it("tells the message kinds apart", () => {
    expect(isHelloMessage(hello) && !isMatchEvent(hello) && !isCardSeenEvent(hello)).toBe(true);
    expect(isMatchEvent(started) && !isHelloMessage(started)).toBe(true);
  });

  it.each(
    Object.entries({
      "unknown agent": { ...hello, agent: "paper" },
      "old hello without sources": { type: "hello", agent: "arena", version: "0.1.0" },
      "unknown source": { ...hello, sources: ["paper"] },
      "repeated source": { ...hello, sources: ["mtgo", "mtgo"] },
      "empty version": { ...hello, version: "" },
      "extra hello field": { ...hello, user: "me" },
      "unknown match type": { ...started, type: "match_paused" },
      "match without gameId": { ...started, gameId: undefined },
      "match with bad time": { ...started, at: "now" },
      "card_seen without card": { ...minimal, cardName: undefined },
      "something else": { type: "ping" },
    }),
  )("rejects: %s", (_name, value) => {
    const payload = wire(value);
    expect(validateAgentMessage(payload)).toBe(false);
    expect(isAgentMessage(payload)).toBe(false);
  });
});
