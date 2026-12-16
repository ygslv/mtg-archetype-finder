// Trim a sanitised Player.log (e.g. from manasight-corpus) to the lines the parser reads, so
// test fixtures stay small. Keeps the "DETAILED LOGS" line, the header line before each kept
// JSON line, and the single-line JSON of GRE and match room events.
//
//   pnpm --filter @scout/arena-agent exec tsx scripts/trim-fixture.ts <in.log[.gz]> <out.log.gz>

import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { isParsedLine } from "../src/parser.js";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: trim-fixture.ts <in.log[.gz]> <out.log.gz>");

const raw = createReadStream(input);
const lines = createInterface({ input: input.endsWith(".gz") ? raw.pipe(createGunzip()) : raw });

async function* kept(): AsyncGenerator<string> {
  let header: string | undefined;
  for await (const line of lines) {
    if (line.startsWith("DETAILED LOGS:")) yield `${line}\n`;
    else if (isParsedLine(line)) {
      if (header) yield `${header}\n`;
      yield `${line}\n`;
      header = undefined;
    } else header = line.startsWith("[UnityCrossThreadLogger]") ? line : undefined;
  }
}

await pipeline(Readable.from(kept()), createGzip({ level: 9 }), createWriteStream(output));
console.log(`Wrote ${output}`);
