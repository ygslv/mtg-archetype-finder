import { homedir } from "node:os";
import { posix, win32 } from "node:path";

/**
 * Where Arena writes Player.log. Linux (Wine, Proton, Lutris) varies too much: use --log.
 */
export function defaultLogPath(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string | undefined {
  const parts = ["Wizards Of The Coast", "MTGA", "Player.log"];
  if (platform === "win32") {
    return win32.join(env["USERPROFILE"] ?? home, "AppData", "LocalLow", ...parts);
  }
  if (platform === "darwin") return posix.join(home, "Library", "Logs", ...parts);
  return undefined;
}
