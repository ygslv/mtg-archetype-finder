import { readdir, stat } from "node:fs/promises";
import { join, win32 } from "node:path";

/**
 * Where MTGO's files are. MTGO is a ClickOnce app; every installed version has its own
 * `mtgo..tion_<hash>` folder (MTGO updates add one), under %LOCALAPPDATA%\Apps\2.0:
 *
 *   <x>\<y>\mtgo..tion_<hash>\Logs\mtgo.log                         (client log)
 *   Data\<x>\<y>\mtgo..tion_<hash>\Data\AppFiles\<hash>\Match_GameLog_<guid>.dat
 *
 * The same game log can be in two version folders: an update copies them.
 */
export function defaultMtgoRoot(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const local = env["LOCALAPPDATA"];
  return platform === "win32" && local ? win32.join(local, "Apps", "2.0") : undefined;
}

export type MtgoFolders = {
  /** Every `AppFiles\<hash>` folder: where the game logs are. */
  appFiles: string[];
  /** The newest mtgo.log (by modified time), if any. */
  mtgoLog?: string;
};

const VERSION_FOLDER = /^mtgo\.\.tion_/i;
const MAX_DEPTH = 4; // root\Data\<x>\<y>\mtgo..tion_*

async function subfolders(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory()).map((entry) => join(dir, entry.name));
  } catch {
    return [];
  }
}

async function modified(path: string): Promise<number | undefined> {
  try {
    return (await stat(path)).mtimeMs;
  } catch {
    return undefined;
  }
}

/** Find MTGO's version folders under `root`, then their game log folders and mtgo.log. */
export async function findMtgoFolders(root: string): Promise<MtgoFolders> {
  const versions: string[] = [];
  async function walk(dir: string, depth: number): Promise<void> {
    for (const sub of await subfolders(dir)) {
      if (VERSION_FOLDER.test(sub.slice(dir.length + 1))) versions.push(sub);
      else if (depth < MAX_DEPTH) await walk(sub, depth + 1);
    }
  }
  await walk(root, 1);

  const appFiles: string[] = [];
  let mtgoLog: { path: string; time: number } | undefined;
  for (const version of versions) {
    appFiles.push(...(await subfolders(join(version, "Data", "AppFiles"))));
    const log = join(version, "Logs", "mtgo.log");
    const time = await modified(log);
    if (time !== undefined && (!mtgoLog || time > mtgoLog.time)) mtgoLog = { path: log, time };
  }
  return { appFiles: appFiles.sort(), ...(mtgoLog ? { mtgoLog: mtgoLog.path } : {}) };
}

export type GameLogFile = { path: string; matchId: string; modifiedMs: number };

const GAME_LOG = /^Match_GameLog_(.+)\.dat$/i;

/** The match GUID in a game log's file name. */
export function matchIdFromPath(path: string): string | undefined {
  return GAME_LOG.exec(path.split(/[\\/]/).pop() ?? "")?.[1]?.toLowerCase();
}

/**
 * The game log written to last, across all folders. By modified time, not creation time: an
 * MTGO update copies old game logs into the new version folder, and the copies are "created"
 * then, but keep their modified time.
 */
export async function newestGameLog(appFiles: readonly string[]): Promise<GameLogFile | undefined> {
  let newest: GameLogFile | undefined;
  for (const dir of appFiles) {
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      const matchId = matchIdFromPath(name);
      if (!matchId) continue;
      const path = join(dir, name);
      const time = await modified(path);
      if (time !== undefined && (!newest || time > newest.modifiedMs)) {
        newest = { path, matchId, modifiedMs: time };
      }
    }
  }
  return newest;
}

/** Every game log (one per match, newest copy), for guessing who the local player is. */
export async function allGameLogs(appFiles: readonly string[]): Promise<string[]> {
  const byMatch = new Map<string, { path: string; time: number }>();
  for (const dir of appFiles) {
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      const matchId = matchIdFromPath(name);
      const time = matchId ? await modified(join(dir, name)) : undefined;
      if (matchId === undefined || time === undefined) continue;
      const known = byMatch.get(matchId);
      if (!known || time > known.time) byMatch.set(matchId, { path: join(dir, name), time });
    }
  }
  return [...byMatch.values()].map((file) => file.path);
}
