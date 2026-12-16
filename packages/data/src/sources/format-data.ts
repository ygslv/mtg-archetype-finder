import { join } from "node:path";
import { FORMAT_DATA_DIR } from "../paths.js";
import { syncSnapshot } from "./git.js";

/** Archetype rules for MTGOArchetypeParser (see docs/adr/0003-archetype-labelling.md). */
export const FORMAT_DATA_REPO = "https://github.com/Badaro/MTGOFormatData.git";
export const FORMAT_DATA_DEFAULT_REF = "main";

/** Folder that holds `card_colors.json` and one sub-folder per format. */
export const FORMAT_DATA_ROOT = join(FORMAT_DATA_DIR, "Formats");

export function syncFormatData(ref = FORMAT_DATA_DEFAULT_REF): Promise<string> {
  return syncSnapshot({ url: FORMAT_DATA_REPO, dir: FORMAT_DATA_DIR, ref });
}
