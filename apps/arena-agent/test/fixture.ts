import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

/** Lines of a gzipped fixture log in test/fixtures/. */
export function fixtureLines(name: string): string[] {
  const file = new URL(`./fixtures/${name}`, import.meta.url);
  return gunzipSync(readFileSync(file)).toString("utf8").split("\n");
}
