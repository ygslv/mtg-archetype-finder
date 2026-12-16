/**
 * Events emitted by every input adapter (Arena agent, MTGO agent, manual input), and the
 * messages an agent sends to the web app over its local WebSocket (docs/adr/0006).
 *
 * Keep this file in sync with `schema/*.schema.json`: the JSON Schemas are the contract for
 * agents written in other languages (e.g. the C# MTGO agent). The tests check that the schemas
 * and the guards here agree.
 */

export const CARD_EVENT_SOURCES = ["arena", "mtgo", "manual"] as const;

export type CardEventSource = (typeof CARD_EVENT_SOURCES)[number];

/** The opponent revealed a card. */
export type CardSeenEvent = {
  type: "card_seen";
  source: CardEventSource;
  gameId: string;
  /** Canonical English name (front face for double-faced cards). */
  cardName: string;
  /** battlefield, graveyard, stack, exile, revealed... */
  zone?: string;
  turn?: number;
  /** ISO 8601 / RFC 3339 timestamp with a time zone, e.g. 2026-12-16T20:15:00Z. */
  at: string;
};

const KNOWN_KEYS: ReadonlySet<string> = new Set([
  "type",
  "source",
  "gameId",
  "cardName",
  "zone",
  "turn",
  "at",
]);

const RFC3339_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isDateTime(value: unknown): value is string {
  return (
    typeof value === "string" && RFC3339_DATE_TIME.test(value) && !Number.isNaN(Date.parse(value))
  );
}

/** Runtime check for events arriving over the WebSocket. Mirrors the JSON Schema. */
export function isCardSeenEvent(value: unknown): value is CardSeenEvent {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const event = value as Record<string, unknown>;

  if (Object.keys(event).some((key) => !KNOWN_KEYS.has(key))) return false;

  return (
    event["type"] === "card_seen" &&
    (CARD_EVENT_SOURCES as readonly unknown[]).includes(event["source"]) &&
    isNonEmptyString(event["gameId"]) &&
    isNonEmptyString(event["cardName"]) &&
    (!("zone" in event) || isNonEmptyString(event["zone"])) &&
    (!("turn" in event) || (Number.isInteger(event["turn"]) && (event["turn"] as number) >= 0)) &&
    isDateTime(event["at"])
  );
}

/** The games an agent can watch. */
export const AGENT_SOURCES = ["arena", "mtgo"] as const;

export type AgentSource = (typeof AGENT_SOURCES)[number];

/** First message on every connection: which games the agent watches. */
export type HelloMessage = {
  type: "hello";
  agent: "scout-agent";
  version: string;
  sources: AgentSource[];
};

/**
 * A match started or ended. `gameId` identifies the whole match (all games of a Bo3), so cards
 * seen in game 1 still count in games 2 and 3.
 */
export type MatchEvent = {
  type: "match_started" | "match_ended";
  source: CardEventSource;
  gameId: string;
  at: string;
};

/** Everything an agent sends to the web app. */
export type AgentMessage = HelloMessage | MatchEvent | CardSeenEvent;

function hasOnlyKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.keys(value).every((key) => keys.includes(key));
}

export function isHelloMessage(value: unknown): value is HelloMessage {
  return (
    hasOnlyKeys(value, ["type", "agent", "version", "sources"]) &&
    value["type"] === "hello" &&
    value["agent"] === "scout-agent" &&
    isNonEmptyString(value["version"]) &&
    Array.isArray(value["sources"]) &&
    value["sources"].every((source) => (AGENT_SOURCES as readonly unknown[]).includes(source)) &&
    new Set(value["sources"]).size === value["sources"].length
  );
}

export function isMatchEvent(value: unknown): value is MatchEvent {
  return (
    hasOnlyKeys(value, ["type", "source", "gameId", "at"]) &&
    (value["type"] === "match_started" || value["type"] === "match_ended") &&
    (CARD_EVENT_SOURCES as readonly unknown[]).includes(value["source"]) &&
    isNonEmptyString(value["gameId"]) &&
    isDateTime(value["at"])
  );
}

/** Runtime check for anything arriving from an agent. */
export function isAgentMessage(value: unknown): value is AgentMessage {
  return isHelloMessage(value) || isMatchEvent(value) || isCardSeenEvent(value);
}
