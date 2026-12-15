/**
 * Events emitted by every input adapter (Arena agent, MTGO agent, manual input).
 *
 * Keep this file in sync with `schema/card-seen-event.schema.json`: the JSON Schema is the
 * contract for agents written in other languages (e.g. the C# MTGO agent). The tests check
 * that the schema and `isCardSeenEvent` agree.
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
