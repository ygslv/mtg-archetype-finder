// Archetype Scout agent: follows Arena's Player.log and sends the opponent's revealed cards to
// the web app.
//
//   pnpm agent [-- --log <Player.log>] [--port 47800]
//        [--origin https://<user>.github.io] [--no-scryfall] [--replay]
//
// --replay prints the events of a whole log and exits (for debugging and demos).
// Needs "Detailed Logs (Plugin Support)" on in Arena: Options > Account.

import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import type { AgentMessage } from "@scout/core";
import packageJson from "../package.json" with { type: "json" };
import { createCardNames, loadArenaCards, scryfallLookup } from "./arena/cards.js";
import { defaultLogPath } from "./arena/log-path.js";
import { createArenaParser, type ArenaParser } from "./arena/parser.js";
import { toSessionEvent } from "./arena/source.js";
import { DEFAULT_PORT, startServer } from "./server.js";
import { createSession } from "./session.js";
import { tailFile } from "./tail.js";

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    log: { type: "string" },
    port: { type: "string", default: String(DEFAULT_PORT) },
    origin: { type: "string", multiple: true, default: [] },
    "no-scryfall": { type: "boolean", default: false },
    replay: { type: "boolean", default: false },
  },
});

const logPath = values.log ?? defaultLogPath();
if (!logPath) {
  console.error("Cannot guess where Player.log is on this system. Pass --log <path>.");
  process.exit(1);
}

const short = (gameId: string) => gameId.slice(0, 8);

function describe(message: AgentMessage): string | undefined {
  switch (message.type) {
    case "match_started":
      return `Match ${short(message.gameId)} started`;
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
        {
          type: "hello",
          agent: "scout-agent",
          version: packageJson.version,
          sources: ["arena"],
        },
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
function onLine(line: string): void {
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

if (values.replay) {
  for (const line of (await readFile(logPath, "utf8")).split(/\r?\n/)) onLine(line);
  await session.idle();
  process.exit(0);
}

console.log(`Archetype Scout agent ${packageJson.version}`);
console.log(`Reading ${logPath}`);
console.log(`Web app connection: ws://127.0.0.1:${server?.port ?? values.port}`);
console.log("Only use it for casual play, not during official Arena events. Ctrl+C to stop.");

const tail = tailFile(logPath, {
  onLine,
  onMissing: () => console.log("Waiting for Player.log (start Arena)..."),
  onReset() {
    console.log("Arena restarted: reading the new log.");
    parser = createArenaParser();
  },
  onCaughtUp() {
    void session.idle().then(() => {
      live = true;
      const [started, ...cards] = session.snapshot();
      console.log(
        started && "gameId" in started
          ? `Match ${short(started.gameId)} in progress, ${cards.length} opponent cards so far.`
          : "Waiting for a match.",
      );
    });
  },
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void tail
      .stop()
      .then(() => server?.close())
      .then(() => process.exit(0));
  });
}
