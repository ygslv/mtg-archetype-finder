import { readFile } from "node:fs/promises";
import type { SessionEvent } from "../session.js";
import { tailBytes, tailFile, type Tail } from "../tail.js";
import { createGameLogReader, ticksToIso } from "./game-log.js";
import {
  allGameLogs,
  findMtgoFolders,
  newestGameLog,
  type GameLogFile,
  type MtgoFolders,
} from "./paths.js";
import {
  createSentenceJoiner,
  opponentCards,
  parseMtgoLogLine,
  players,
  rolledBy,
  turnNumber,
} from "./sentences.js";

/** Problems worth telling the user about. Never carries a user name. */
export type MtgoNotice = "unknown-user" | "user-not-in-match";

export type MatchReaderOptions = {
  matchId: string;
  /** The local player's MTGO name, once known. */
  me: () => string | undefined;
  onEvent: (event: SessionEvent) => void;
  onNotice?: (notice: MtgoNotice) => void;
};

export type MatchReader = {
  /** The next bytes of the match's game log. */
  feed: (data: Buffer) => void;
  /** The file ended: let out a sentence still waiting for its end. */
  flush: () => void;
};

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Turns one match's game log into card events for the opponent's cards. */
export function createMatchReader({
  matchId,
  me,
  onEvent,
  onNotice,
}: MatchReaderOptions): MatchReader {
  const reader = createGameLogReader();
  const joiner = createSentenceJoiner();
  const seats: string[] = [];
  const told = new Set<MtgoNotice>();
  let turn: number | undefined;
  let at = new Date(0).toISOString();

  function notice(kind: MtgoNotice): void {
    if (told.has(kind)) return;
    told.add(kind);
    onNotice?.(kind);
  }

  function handle(sentence: string): void {
    const roller = rolledBy(sentence);
    if (roller !== undefined) {
      if (!seats.includes(roller)) seats.push(roller);
      return;
    }
    const newTurn = turnNumber(sentence);
    if (newTurn !== undefined) {
      turn = newTurn;
      return;
    }
    const user = me();
    if (user === undefined) return notice("unknown-user");
    const mine = seats.find((seat) => sameName(seat, user));
    const opponent = seats.find((seat) => !sameName(seat, user));
    if (mine === undefined) {
      if (seats.length >= 2) notice("user-not-in-match");
      return;
    }
    if (opponent === undefined) return;
    for (const card of opponentCards(sentence, mine, opponent)) {
      onEvent({
        type: "card_revealed",
        matchId,
        card: { name: card.name },
        ...(card.zone !== undefined ? { zone: card.zone } : {}),
        ...(turn !== undefined ? { turn } : {}),
        at,
      });
    }
  }

  return {
    feed(data) {
      for (const record of reader.feed(data)) {
        at = ticksToIso(record.ticks);
        for (const sentence of joiner.push(record.text)) handle(sentence);
      }
    },
    flush() {
      for (const sentence of joiner.flush()) handle(sentence);
    },
  };
}

/**
 * The player found in the most game logs: the local player, when mtgo.log does not say.
 * Undefined when it is a tie (for example with a single game log).
 */
export async function guessUser(paths: readonly string[]): Promise<string | undefined> {
  const counts = new Map<string, number>();
  for (const path of paths) {
    let records;
    try {
      records = createGameLogReader().feed(await readFile(path));
    } catch {
      continue;
    }
    for (const name of players(records.map((record) => record.text))) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  const [first, second] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return first && (!second || first[1] > second[1]) ? first[0] : undefined;
}

/** States that end our match in mtgo.log ("...to MatchJoinedCompletedState"). */
const ENDED_STATE = /(?:Completed|Closed)State$/;

export type MtgoSourceOptions = {
  /** Where to look for MTGO's folders (%LOCALAPPDATA%\Apps\2.0, or --mtgo-dir). */
  root: string;
  /** --user: the local player's MTGO name, instead of reading it from mtgo.log. */
  user?: string;
  onEvent: (event: SessionEvent) => void;
  onNotice?: (notice: MtgoNotice) => void;
  /** The first look is done: what follows is live. */
  onCaughtUp?: () => void;
  intervalMs?: number;
  /** How often to look for new MTGO version folders (updates add one). */
  rescanMs?: number;
  /** A game log not written to for this long, when we first see it, is an old match. */
  staleMs?: number;
  now?: () => number;
};

export type MtgoSource = { stop: () => Promise<void> };

type Following = { matchId: string; tail?: Tail; ended: boolean };

/**
 * Follows MTGO: the game log written to last is the match in progress (a new one means a new
 * match), and mtgo.log says who we are and when our match is over.
 */
export function startMtgoSource(options: MtgoSourceOptions): MtgoSource {
  const {
    root,
    onEvent,
    onNotice,
    onCaughtUp,
    intervalMs = 1000,
    rescanMs = 30_000,
    staleMs = 30 * 60_000,
    now = Date.now,
  } = options;
  let folders: MtgoFolders = { appFiles: [] };
  let rescanAt = 0;
  let logPath: string | undefined;
  let logTail: Tail | undefined;
  let logUser: string | undefined;
  let guessedUser: string | undefined;
  const ended = new Set<string>();
  let following: Following | undefined;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();

  const me = () => options.user ?? logUser ?? guessedUser;

  function onLogLine(line: string): void {
    const event = parseMtgoLogLine(line);
    if (event?.type === "user") logUser = event.name;
    if (event?.type !== "match_state" || !ENDED_STATE.test(event.to)) return;
    const matchId = event.matchId.toLowerCase();
    ended.add(matchId);
    if (following?.matchId === matchId && !following.ended) {
      following.ended = true;
      onEvent({ type: "match_ended", source: "mtgo", matchId, at: new Date(now()).toISOString() });
    }
  }

  /** Follow the newest mtgo.log; resolves once it has been read up to now (or is missing). */
  async function followLog(path: string | undefined): Promise<void> {
    if (path === logPath) return;
    await logTail?.stop();
    logPath = path;
    logTail = undefined;
    if (path === undefined) return;
    await new Promise<void>((resolve) => {
      logTail = tailFile(path, {
        intervalMs,
        onLine: onLogLine,
        onCaughtUp: resolve,
        onMissing: resolve,
      });
    });
  }

  /** Start following a match's game log; resolves once it has been read up to now. */
  async function follow(file: GameLogFile): Promise<void> {
    await following?.tail?.stop();
    following = { matchId: file.matchId, ended: ended.has(file.matchId) };
    if (following.ended) return; // Over already (mtgo.log said so): nothing to show.
    if (me() === undefined) guessedUser = await guessUser(await allGameLogs(folders.appFiles));

    onEvent({
      type: "match_started",
      source: "mtgo",
      matchId: file.matchId,
      at: new Date(now()).toISOString(),
    });
    const current = following;
    const make = () =>
      createMatchReader({ matchId: file.matchId, me, onEvent, ...(onNotice ? { onNotice } : {}) });
    let reader = make();
    await new Promise<void>((resolve) => {
      current.tail = tailBytes(file.path, {
        intervalMs,
        onData: (data) => reader.feed(data),
        onReset: () => (reader = make()),
        onCaughtUp: resolve,
        onMissing: resolve,
      });
    });
  }

  async function poll(): Promise<void> {
    // Until MTGO's folders are found (not installed yet), look for them on every poll.
    if (now() >= rescanAt || folders.appFiles.length === 0) {
      folders = await findMtgoFolders(root);
      rescanAt = now() + rescanMs;
      await followLog(folders.mtgoLog);
    }
    const newest = await newestGameLog(folders.appFiles);
    if (stopped || !newest || newest.matchId === following?.matchId) return;
    // On start, the last game log is usually a match that is long over.
    if (now() - newest.modifiedMs > staleMs) return;
    await follow(newest);
  }

  function step(): Promise<void> {
    return poll()
      .catch((error: unknown) => console.error("Reading MTGO's files failed:", error))
      .finally(schedule);
  }

  function schedule(): void {
    if (stopped) return;
    timer = setTimeout(() => {
      running = step();
    }, intervalMs);
  }

  running = poll()
    .catch((error: unknown) => console.error("Reading MTGO's files failed:", error))
    .finally(() => {
      onCaughtUp?.();
      schedule();
    });

  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
      await following?.tail?.stop();
      await logTail?.stop();
    },
  };
}
