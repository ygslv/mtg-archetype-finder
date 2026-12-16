import { readFile } from "node:fs/promises";
import { SOURCES_FILE } from "../paths.js";

/** What `fetch` downloaded: pinned commits and the Scryfall bulk date. */
export type Sources = {
  decklists: string;
  formatData: string;
  scryfall: string;
};

export async function readSources(): Promise<Sources> {
  try {
    return JSON.parse(await readFile(SOURCES_FILE, "utf8")) as Sources;
  } catch {
    throw new Error(`Missing ${SOURCES_FILE}. Run "pnpm --filter @scout/data sync" first.`);
  }
}
