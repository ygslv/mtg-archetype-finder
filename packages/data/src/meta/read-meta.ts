import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { FormatMeta } from "@scout/core";
import type { FormatConfig } from "../formats.js";
import { META_DIR } from "../paths.js";

export async function readMeta(format: FormatConfig): Promise<FormatMeta> {
  const file = join(META_DIR, `${format.id}.json`);
  try {
    return JSON.parse(await readFile(file, "utf8")) as FormatMeta;
  } catch (error) {
    throw new Error(`Cannot read ${file}. Run "pnpm --filter @scout/data build:meta" first.`, {
      cause: error,
    });
  }
}
