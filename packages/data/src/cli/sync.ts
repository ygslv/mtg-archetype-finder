// Download (or update) every raw source into .cache/ and record what was fetched.
//
//   pnpm --filter @scout/data sync -- --format pauper [--decklists-ref <sha>] [--format-data-ref <sha>]

import { mkdir, writeFile } from "node:fs/promises";
import { getFormat } from "../formats.js";
import { CACHE_DIR, SOURCES_FILE } from "../paths.js";
import { syncDecklists } from "../sources/decklists.js";
import { syncFormatData } from "../sources/format-data.js";
import { syncScryfall } from "../sources/scryfall.js";
import type { Sources } from "../sources/sources-file.js";
import { cliArgs, runCli } from "./args.js";

runCli(async () => {
  const { values } = cliArgs({
    format: { type: "string", default: "pauper" },
    "decklists-ref": { type: "string" },
    "format-data-ref": { type: "string" },
  });
  const format = getFormat(values.format);
  await mkdir(CACHE_DIR, { recursive: true });

  console.log(`Decklists (${format.id})...`);
  const decklists = await syncDecklists(format, values["decklists-ref"]);
  console.log(`  ${decklists}`);

  console.log("Archetype rules (MTGOFormatData)...");
  const formatData = await syncFormatData(values["format-data-ref"]);
  console.log(`  ${formatData}`);

  console.log("Card data (Scryfall oracle_cards)...");
  const scryfall = await syncScryfall();
  console.log(`  ${scryfall}`);

  const sources: Sources = { decklists, formatData, scryfall };
  await writeFile(SOURCES_FILE, `${JSON.stringify(sources, null, 2)}\n`);
  console.log(`Wrote ${SOURCES_FILE}`);
});
