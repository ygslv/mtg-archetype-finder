import type { AgentMessage, CardSeenEvent, MatchEvent } from "@scout/core";
import type { CardNames } from "./cards.js";
import type { ParserEvent } from "./parser.js";

export type SessionOptions = {
  names: CardNames;
  /** Every message for the web app, in order. */
  onMessage: (message: AgentMessage) => void;
  /** A card id nobody could name (printed by the CLI so it can be reported). */
  onUnknownCard?: (grpId: number) => void;
};

export type Session = {
  /** Handle a parser event. Name lookups may be async; messages still come out in order. */
  handle: (event: ParserEvent) => void;
  /** Messages that bring a new client up to date: the match in progress and its cards. */
  snapshot: () => AgentMessage[];
  /** Resolves when every event handled so far has been sent. */
  idle: () => Promise<void>;
};

type Match = { started: MatchEvent; cards: CardSeenEvent[] };

/** The state of the current match, as the web app should see it. */
export function createSession({ names, onMessage, onUnknownCard }: SessionOptions): Session {
  let match: Match | undefined;
  let queue: Promise<void> = Promise.resolve();

  async function process(event: ParserEvent): Promise<void> {
    if (event.type === "match_started") {
      // Arena reconnecting to the same match (after a restart) keeps what we already saw.
      if (match?.started.gameId === event.matchId) return;
      const started: MatchEvent = {
        type: "match_started",
        source: "arena",
        gameId: event.matchId,
        at: event.at,
      };
      match = { started, cards: [] };
      onMessage(started);
    } else if (event.type === "match_ended") {
      if (match?.started.gameId !== event.matchId) return;
      match = undefined;
      onMessage({ type: "match_ended", source: "arena", gameId: event.matchId, at: event.at });
    } else if (event.type === "card_revealed") {
      const cardName = await names.name(event.grpId);
      if (cardName === undefined) {
        onUnknownCard?.(event.grpId);
        return;
      }
      if (match?.started.gameId !== event.matchId) return;
      if (match.cards.some((card) => card.cardName === cardName)) return;
      const seen: CardSeenEvent = {
        type: "card_seen",
        source: "arena",
        gameId: event.matchId,
        cardName,
        ...(event.zone !== undefined ? { zone: event.zone } : {}),
        ...(event.turn !== undefined ? { turn: event.turn } : {}),
        at: event.at,
      };
      match.cards.push(seen);
      onMessage(seen);
    }
  }

  return {
    handle(event) {
      queue = queue.then(() => process(event));
    },
    snapshot: () => (match ? [match.started, ...match.cards] : []),
    idle: () => queue,
  };
}
