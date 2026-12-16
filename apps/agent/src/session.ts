import type { AgentMessage, AgentSource, CardSeenEvent, MatchEvent } from "@scout/core";
import type { CardNames } from "./arena/cards.js";

/** The game a match comes from. */
export type GameSource = AgentSource;

/** What a source (Arena, MTGO) tells the session. */
export type SessionEvent =
  | { type: "match_started"; source: GameSource; matchId: string; at: string }
  | { type: "match_ended"; source: GameSource; matchId: string; at: string }
  | {
      type: "card_revealed";
      matchId: string;
      /** Arena gives a card id (`grpId`) to look up, MTGO gives the card's name. */
      card: { grpId: number } | { name: string };
      zone?: string;
      turn?: number;
      at: string;
    };

export type SessionOptions = {
  /** Names Arena card ids. */
  names: CardNames;
  /** Every message for the web app, in order. */
  onMessage: (message: AgentMessage) => void;
  /** A card id nobody could name (printed by the CLI so it can be reported). */
  onUnknownCard?: (grpId: number) => void;
};

export type Session = {
  /** Handle a source event. Name lookups may be async; messages still come out in order. */
  handle: (event: SessionEvent) => void;
  /** Messages that bring a new client up to date: the match in progress and its cards. */
  snapshot: () => AgentMessage[];
  /** Resolves when every event handled so far has been sent. */
  idle: () => Promise<void>;
};

type Match = { started: MatchEvent; cards: CardSeenEvent[] };

/**
 * The state of the current match, as the web app should see it, whatever game it comes from.
 * The newest match wins: starting one replaces the match in progress.
 */
export function createSession({ names, onMessage, onUnknownCard }: SessionOptions): Session {
  let match: Match | undefined;
  let queue: Promise<void> = Promise.resolve();

  async function cardName(card: { grpId: number } | { name: string }) {
    if ("name" in card) return card.name;
    const name = await names.name(card.grpId);
    if (name === undefined) onUnknownCard?.(card.grpId);
    return name;
  }

  async function process(event: SessionEvent): Promise<void> {
    if (event.type === "match_started") {
      // Reconnecting to the same match (after a restart) keeps what we already saw.
      if (match?.started.gameId === event.matchId) return;
      const started: MatchEvent = {
        type: "match_started",
        source: event.source,
        gameId: event.matchId,
        at: event.at,
      };
      match = { started, cards: [] };
      onMessage(started);
    } else if (event.type === "match_ended") {
      if (match?.started.gameId !== event.matchId) return;
      match = undefined;
      onMessage({ type: "match_ended", source: event.source, gameId: event.matchId, at: event.at });
    } else {
      const name = await cardName(event.card);
      if (name === undefined) return;
      if (match?.started.gameId !== event.matchId) return;
      if (match.cards.some((card) => card.cardName === name)) return;
      const seen: CardSeenEvent = {
        type: "card_seen",
        source: match.started.source,
        gameId: event.matchId,
        cardName: name,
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
