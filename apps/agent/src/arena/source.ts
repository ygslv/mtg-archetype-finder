import type { SessionEvent } from "../session.js";
import type { ParserEvent } from "./parser.js";

/** An Arena parser event as the session sees it (`detailed_logs` is for the CLI only). */
export function toSessionEvent(event: ParserEvent): SessionEvent | undefined {
  switch (event.type) {
    case "match_started":
    case "match_ended":
      return { type: event.type, source: "arena", matchId: event.matchId, at: event.at };
    case "card_revealed":
      return {
        type: "card_revealed",
        matchId: event.matchId,
        card: { grpId: event.grpId },
        ...(event.zone !== undefined ? { zone: event.zone } : {}),
        ...(event.turn !== undefined ? { turn: event.turn } : {}),
        at: event.at,
      };
    default:
      return undefined;
  }
}
