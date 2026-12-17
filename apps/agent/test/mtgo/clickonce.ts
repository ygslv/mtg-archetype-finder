// A temp folder laid out like MTGO's ClickOnce install, for tests.
import { appendFile, mkdir, mkdtemp, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { card, gameLogHeader, gameLogRecord } from "./game-log-writer.js";

export type FakeMtgo = {
  root: string;
  appFiles: string;
  logs: string;
  /** Write a game log; returns its path. */
  writeGameLog: (matchId: string, sentences: string[], appFiles?: string) => Promise<string>;
  appendSentences: (path: string, sentences: string[]) => Promise<void>;
  writeMtgoLog: (lines: string[]) => Promise<void>;
  appendMtgoLog: (lines: string[]) => Promise<void>;
  /** Pretend a file was last written `minutes` ago. */
  age: (path: string, minutes: number) => Promise<void>;
};

/** A fake MTGO install in a new temp folder, or in `root`. */
export async function fakeMtgo(root?: string): Promise<FakeMtgo> {
  root ??= await mkdtemp(join(tmpdir(), "scout-mtgo-"));
  const version = "mtgo..tion_1a2b3c4d5e6f7a8b_0003.0004_9c8d7e6f5a4b3c2d";
  const appFiles = join(
    root,
    "Data",
    "K3L4M5N6.P7Q",
    "R8S9T0U1.V2W",
    version,
    "Data",
    "AppFiles",
    "e1f2a3b4",
  );
  const logs = join(root, "A1B2C3D4.E5F", "G6H7I8J9.K0L", version, "Logs");
  await mkdir(appFiles, { recursive: true });
  await mkdir(logs, { recursive: true });
  const mtgoLog = join(logs, "mtgo.log");
  const lines = (list: string[]) => list.map((line) => `${line}\r\n`).join("");
  return {
    root,
    appFiles,
    logs,
    async writeGameLog(matchId, sentences, dir = appFiles) {
      const path = join(dir, `Match_GameLog_${matchId}.dat`);
      await writeFile(
        path,
        Buffer.concat([gameLogHeader(matchId), ...sentences.map((text) => gameLogRecord(text))]),
      );
      return path;
    },
    appendSentences: (path, sentences) =>
      appendFile(path, Buffer.concat(sentences.map((text) => gameLogRecord(text)))),
    writeMtgoLog: (list) => writeFile(mtgoLog, lines(list)),
    appendMtgoLog: (list) => appendFile(mtgoLog, lines(list)),
    async age(path, minutes) {
      const time = new Date(Date.now() - minutes * 60_000);
      await utimes(path, time, time);
    },
  };
}

/** The start of a game: Alice is me, Bob the opponent. */
export const gameStart = [
  "@PAlice rolled a 5.",
  "@PBob rolled a 3.",
  "@P@PAlice joined the game.",
  "@P@PBob joined the game.",
  "@PAlice chooses to play first.",
  "@PTurn 1: Alice",
  `@PAlice plays ${card("Mountain")}.`,
  "@PTurn 2: Bob",
  `@PBob plays ${card("Island")}.`,
];

export const loginLine = (name: string) =>
  `21:58:00 [INF] (Login|MtGO Login Last Success) Username: ${name}`;

export const stateLine = (matchId: string, from: string, to: string) =>
  `23:30:00 [INF] (Game Management|Match State Changed for ${matchId} from ${from} to ${to}) `;
