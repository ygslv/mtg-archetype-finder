// Archetype Scout agent: follows MTG Arena's Player.log and MTGO's game logs and sends the
// opponent's revealed cards to the web app.
//
//   pnpm agent [-- --port 47800] [--origin https://<user>.github.io]
//        [--arena-only] [--log <Player.log>] [--no-scryfall]
//        [--mtgo-only] [--mtgo-dir <folder>] [--user <MTGO name>]
//   pnpm agent -- --replay <Player.log | Match_GameLog_<guid>.dat>
//
// --replay prints the events of a whole log and exits (for debugging and demos); a .dat file
// is an MTGO game log, anything else an Arena log.
// Arena needs "Detailed Logs (Plugin Support)" on: Options > Account.
// MTGO needs nothing: the agent reads the game logs MTGO writes, never the game's memory.

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import type { AgentMessage, AgentSource } from "@scout/core";
import packageJson from "../package.json" with { type: "json" };
import { createCardNames, loadArenaCards, scryfallLookup } from "./arena/cards.js";
import { defaultLogPath } from "./arena/log-path.js";
import { createArenaParser, type ArenaParser } from "./arena/parser.js";
import { toSessionEvent } from "./arena/source.js";
import {
  createMatchReader,
  guessUser,
  startMtgoSource,
  type MtgoNotice,
} from "./mtgo/mtgo-source.js";
import { allGameLogs, defaultMtgoRoot, findMtgoFolders, matchIdFromPath } from "./mtgo/paths.js";
import { parseMtgoLogLine } from "./mtgo/sentences.js";
import { DEFAULT_PORT, startServer } from "./server.js";
import { createSession } from "./session.js";
import { tailFile } from "./tail.js";

const { values, positionals } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  allowPositionals: true,
  options: {
    log: { type: "string" },
    port: { type: "string", default: String(DEFAULT_PORT) },
    origin: { type: "string", multiple: true, default: [] },
    "no-scryfall": { type: "boolean", default: false },
    replay: { type: "boolean", default: false },
    "arena-only": { type: "boolean", default: false },
    "mtgo-only": { type: "boolean", default: false },
    "mtgo-dir": { type: "string" },
    user: { type: "string" },
  },
});

const WARNING =
  "Live tracking is fine for casual play, leagues and Challenges. Don't use it in official " +
  "Arena events or MTGO Showcase Challenges, Qualifiers and the MOCS.";

const NOTICES: Record<MtgoNotice, string> = {
  "unknown-user":
    "Can't tell which MTGO player you are yet: restart MTGO with the agent running, or pass " +
    "--user <your MTGO name>.",
  "user-not-in-match": "Your MTGO name is not in this match's log: pass --user <your MTGO name>.",
};

const short = (gameId: string) => gameId.slice(0, 8);
const GAMES: Record<AgentSource, string> = { arena: "Arena", mtgo: "MTGO" };

function describe(message: AgentMessage): string | undefined {
  switch (message.type) {
    case "match_started":
      return `${GAMES[message.source as AgentSource] ?? ""} match ${short(message.gameId)} started`;
    case "match_ended":
      return `Match ${short(message.gameId)} ended`;
    case "card_seen": {
      const where = [message.zone, message.turn === undefined ? "" : `turn ${message.turn}`];
      return `  + ${message.cardName} (${where.filter(Boolean).join(", ")})`;
    }
    default:
      return undefined;
  }
}

// Which games to watch: those found on this computer, or those asked for.
const arenaLog = values.log ?? defaultLogPath();
const mtgoRoot = values["mtgo-dir"] ?? defaultMtgoRoot();
const replayPath = values.replay ? (positionals[0] ?? values.log) : undefined;
if (values.replay && !replayPath) {
  console.error("--replay needs a file: --replay <Player.log or Match_GameLog_*.dat>.");
  process.exit(1);
}

async function hasMtgo(root: string | undefined): Promise<boolean> {
  if (!root) return false;
  const folders = await findMtgoFolders(root);
  return folders.appFiles.length > 0 || folders.mtgoLog !== undefined;
}

const sources: AgentSource[] = [];
if (!values.replay) {
  if (
    !values["mtgo-only"] &&
    arenaLog &&
    (values["arena-only"] || values.log || existsSync(arenaLog))
  ) {
    sources.push("arena");
  }
  if (!values["arena-only"] && mtgoRoot && (values["mtgo-only"] || (await hasMtgo(mtgoRoot)))) {
    sources.push("mtgo");
  }
  if (sources.length === 0) {
    console.error(
      "Found neither Arena's Player.log nor MTGO on this computer. Pass --log <Player.log> " +
        "(Arena) or --mtgo-dir <folder> (MTGO).",
    );
    process.exit(1);
  }
}

const names = createCardNames(
  await loadArenaCards(),
  values["no-scryfall"] ? undefined : scryfallLookup(),
);
let live = values.replay;

// The server greets new clients with the match in progress (session is created right below,
// before any client can connect).
const server = values.replay
  ? undefined
  : await startServer({
      port: Number(values.port),
      origins: values.origin,
      greeting: () => [
        { type: "hello", agent: "scout-agent", version: packageJson.version, sources },
        ...session.snapshot(),
      ],
    });

const session = createSession({
  names,
  onMessage(message) {
    server?.broadcast(message);
    if (live) {
      const text = describe(message);
      if (text) console.log(text);
    }
  },
  onUnknownCard: (grpId) => console.warn(`  ? Arena card ${grpId} has no known name (skipped)`),
});

let parser: ArenaParser = createArenaParser();
function onArenaLine(line: string): void {
  for (const event of parser.feed(line)) {
    if (event.type === "detailed_logs" && !event.enabled) {
      console.warn(
        'Arena\'s "Detailed Logs (Plugin Support)" is off: no cards will show up. Turn it on in ' +
          "Arena (Options > Account) and restart Arena.",
      );
    }
    const sessionEvent = toSessionEvent(event);
    if (sessionEvent) session.handle(sessionEvent);
  }
}

const onNotice = (notice: MtgoNotice) => console.warn(NOTICES[notice]);

/** The local MTGO player for a replay: --user, mtgo.log, or the player in most game logs. */
async function replayUser(file: string): Promise<string | undefined> {
  if (values.user) return values.user;
  const folders = mtgoRoot ? await findMtgoFolders(mtgoRoot) : { appFiles: [] };
  if (folders.mtgoLog) {
    let user: string | undefined;
    for (const line of (await readFile(folders.mtgoLog, "utf8")).split(/\r?\n/)) {
      const event = parseMtgoLogLine(line);
      if (event?.type === "user") user = event.name;
    }
    if (user) return user;
  }
  return guessUser(await allGameLogs([...folders.appFiles, dirname(file)]));
}

if (replayPath) {
  if (replayPath.toLowerCase().endsWith(".dat")) {
    const matchId = matchIdFromPath(replayPath) ?? "replay";
    const user = await replayUser(replayPath);
    session.handle({
      type: "match_started",
      source: "mtgo",
      matchId,
      at: new Date().toISOString(),
    });
    const reader = createMatchReader({
      matchId,
      me: () => user,
      onEvent: (event) => session.handle(event),
      onNotice,
    });
    reader.feed(await readFile(replayPath));
    reader.flush();
  } else {
    for (const line of (await readFile(replayPath, "utf8")).split(/\r?\n/)) onArenaLine(line);
  }
  await session.idle();
  const cards = session.snapshot().filter((message) => message.type === "card_seen");
  console.log(`${cards.length} opponent cards.`);
  process.exit(0);
}

console.log(`Archetype Scout agent ${packageJson.version}`);
console.log(`Watching ${sources.map((source) => GAMES[source]).join(" and ")}.`);
console.log(`Web app connection: ws://127.0.0.1:${server?.port ?? values.port}`);
console.log(`${WARNING} Ctrl+C to stop.`);

// Print the match in progress once every source has read what was already there.
let waiting = sources.length;
function caughtUp(): void {
  if (--waiting > 0) return;
  void session.idle().then(() => {
    live = true;
    const [started, ...cards] = session.snapshot();
    console.log(
      started?.type === "match_started"
        ? `${GAMES[started.source as AgentSource] ?? ""} match ${short(started.gameId)} in ` +
            `progress, ${cards.length} opponent cards so far.`
        : "Waiting for a match.",
    );
  });
}

const stops: (() => Promise<void>)[] = [];
if (sources.includes("arena") && arenaLog) {
  console.log(`Arena: reading ${arenaLog}`);
  const tail = tailFile(arenaLog, {
    onLine: onArenaLine,
    onMissing: () => console.log("Waiting for Player.log (start Arena)..."),
    onReset() {
      console.log("Arena restarted: reading the new log.");
      parser = createArenaParser();
    },
    onCaughtUp: caughtUp,
  });
  stops.push(tail.stop);
}
if (sources.includes("mtgo") && mtgoRoot) {
  console.log(`MTGO: reading game logs under ${mtgoRoot}`);
  const mtgo = startMtgoSource({
    root: mtgoRoot,
    ...(values.user ? { user: values.user } : {}),
    onEvent: (event) => session.handle(event),
    onNotice,
    onCaughtUp: caughtUp,
  });
  stops.push(mtgo.stop);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void Promise.all(stops.map((stop) => stop()))
      .then(() => server?.close())
      .then(() => process.exit(0));
  });
}
