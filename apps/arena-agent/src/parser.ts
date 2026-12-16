/**
 * Turns MTG Arena Player.log lines into match and card events. Pure: no I/O, no clock.
 *
 * What we rely on (checked against sanitised logs from manasight-corpus):
 * - Server events are one line of JSON after a `[UnityCrossThreadLogger]...` header line.
 *   Client messages are pretty-printed over many lines; we never need them.
 * - `matchGameRoomStateChangedEvent.gameRoomInfo` has `stateType` (`..._Playing`,
 *   `..._MatchCompleted`) and `gameRoomConfig.matchId`.
 * - `greToClientEvent.greToClientMessages[]` are addressed to the local player only. A
 *   `GREMessageType_ConnectResp` names the local seat in `systemSeatIds`. It can arrive just
 *   before the match's "Playing" room event, so the seat is only forgotten when a match ends.
 * - `GREMessageType_GameStateMessage.gameStateMessage` has `zones[]`, `turnInfo` and
 *   `gameObjects[]` (Full or Diff updates).
 *
 * We only report what the opponent has shown: card objects they own with public visibility.
 */

export type ParserEvent =
  | { type: "detailed_logs"; enabled: boolean }
  | { type: "match_started"; matchId: string; at: string }
  | { type: "match_ended"; matchId: string; at: string }
  | {
      type: "card_revealed";
      matchId: string;
      /** Arena card id (`grpId`). */
      grpId: number;
      zone?: string;
      turn?: number;
      at: string;
    };

/**
 * Game objects that are whole cards. Tokens and abilities are not cards; adventure halves,
 * back faces and split halves are child objects (`parentId`) shown next to their card, which
 * is reported on its own.
 */
const CARD_OBJECT_TYPES = new Set(["GameObjectType_Card", "GameObjectType_RevealedCard"]);

type GameObject = {
  instanceId?: number;
  grpId?: number;
  type?: string;
  zoneId?: number;
  visibility?: string;
  ownerSeatId?: number;
};

type GameStateMessage = {
  type?: string;
  zones?: { zoneId?: number; type?: string }[];
  turnInfo?: { turnNumber?: number };
  gameObjects?: GameObject[];
};

type GreMessage = {
  type?: string;
  systemSeatIds?: number[];
  gameStateMessage?: GameStateMessage;
};

type LogEvent = {
  timestamp?: string;
  greToClientEvent?: { greToClientMessages?: GreMessage[] };
  matchGameRoomStateChangedEvent?: {
    gameRoomInfo?: { stateType?: string; gameRoomConfig?: { matchId?: string } };
  };
};

/** Cheap pre-filter: is this a line the parser reads? */
export function isParsedLine(line: string): boolean {
  return (
    line.startsWith("{") &&
    (line.includes('"greToClientEvent"') || line.includes('"matchGameRoomStateChangedEvent"'))
  );
}

/** `ZoneType_Battlefield` -> `battlefield`. */
function zoneName(type: string | undefined): string | undefined {
  return type?.replace(/^ZoneType_/, "").toLowerCase() || undefined;
}

/** Log timestamps are epoch milliseconds as a string. */
function toIso(timestamp: string | undefined, fallback: string): string {
  const ms = Number(timestamp);
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : fallback;
}

export type ArenaParser = {
  /** Feed one log line (without the newline). Returns the events it produced. */
  feed: (line: string) => ParserEvent[];
  /** The match in progress, if any. */
  readonly matchId: string | undefined;
};

export function createArenaParser(): ArenaParser {
  let matchId: string | undefined;
  let localSeat: number | undefined;
  let turn: number | undefined;
  let lastAt = new Date(0).toISOString();
  const zones = new Map<number, string>();
  /** grpIds already reported this match. */
  let reported = new Set<number>();
  /** Opponent-candidate objects seen before we knew our seat (no ConnectResp in the log). */
  let pending: GameObject[] = [];

  function endMatch(): void {
    matchId = undefined;
    localSeat = undefined;
    turn = undefined;
    zones.clear();
    reported = new Set();
    pending = [];
  }

  function reveal(object: GameObject, out: ParserEvent[]): void {
    if (matchId === undefined || object.grpId === undefined) return;
    if (reported.has(object.grpId)) return;
    reported.add(object.grpId);
    const zone = object.zoneId === undefined ? undefined : zones.get(object.zoneId);
    out.push({
      type: "card_revealed",
      matchId,
      grpId: object.grpId,
      ...(zone !== undefined ? { zone } : {}),
      ...(turn !== undefined ? { turn } : {}),
      at: lastAt,
    });
  }

  function onGameState(state: GameStateMessage, out: ParserEvent[]): void {
    if (state.type === "GameStateType_Full") zones.clear();
    for (const zone of state.zones ?? []) {
      const name = zoneName(zone.type);
      if (zone.zoneId !== undefined && name !== undefined) zones.set(zone.zoneId, name);
    }
    if (state.turnInfo?.turnNumber !== undefined) turn = state.turnInfo.turnNumber;

    const objects = (state.gameObjects ?? []).filter(
      (object) => object.type !== undefined && CARD_OBJECT_TYPES.has(object.type),
    );
    // Without a ConnectResp, our seat is the owner of private objects we can see (our hand).
    localSeat ??= objects.find((object) => object.visibility === "Visibility_Private")?.ownerSeatId;

    const candidates = objects.filter((object) => object.visibility === "Visibility_Public");
    if (localSeat === undefined) {
      pending.push(...candidates);
      return;
    }
    for (const object of [...pending, ...candidates]) {
      if (object.ownerSeatId !== undefined && object.ownerSeatId !== localSeat) reveal(object, out);
    }
    pending = [];
  }

  function feed(line: string): ParserEvent[] {
    if (line.startsWith("DETAILED LOGS:")) {
      return [{ type: "detailed_logs", enabled: line.includes("ENABLED") }];
    }
    if (!isParsedLine(line)) return [];

    let event: LogEvent;
    try {
      event = JSON.parse(line) as LogEvent;
    } catch {
      return []; // A truncated or garbled line: skip it, the next state message catches up.
    }
    lastAt = toIso(event.timestamp, lastAt);
    const out: ParserEvent[] = [];

    const room = event.matchGameRoomStateChangedEvent?.gameRoomInfo;
    if (room) {
      const id = room.gameRoomConfig?.matchId;
      if (room.stateType === "MatchGameRoomStateType_Playing" && id && id !== matchId) {
        if (matchId !== undefined) out.push({ type: "match_ended", matchId, at: lastAt });
        matchId = id;
        reported = new Set();
        out.push({ type: "match_started", matchId, at: lastAt });
      } else if (room.stateType === "MatchGameRoomStateType_MatchCompleted" && matchId) {
        out.push({ type: "match_ended", matchId, at: lastAt });
        endMatch();
      }
    }

    for (const message of event.greToClientEvent?.greToClientMessages ?? []) {
      if (message.type === "GREMessageType_ConnectResp") {
        localSeat = message.systemSeatIds?.[0] ?? localSeat;
      } else if (message.gameStateMessage) {
        onGameState(message.gameStateMessage, out);
      }
    }
    return out;
  }

  return {
    feed,
    get matchId() {
      return matchId;
    },
  };
}
