import { fileURLToPath } from "node:url";
import { join } from "node:path";

/** Repository root (this file is packages/data/src/paths.ts). */
export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/** Raw downloads. Gitignored: never commit anything from here. */
export const CACHE_DIR = join(REPO_ROOT, ".cache");

export const DECKLISTS_DIR = join(CACHE_DIR, "decklists");
export const FORMAT_DATA_DIR = join(CACHE_DIR, "format-data");
export const SCRYFALL_DIR = join(CACHE_DIR, "scryfall");
export const SOURCES_FILE = join(CACHE_DIR, "sources.json");

/** Committed build output: meta/<format>.json. */
export const META_DIR = join(REPO_ROOT, "meta");
