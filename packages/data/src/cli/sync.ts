// Download (or update) every raw source into .cache/ and record what was fetched.
//
//   pnpm --filter @scout/data sync [--decklists-ref <sha>] [--format-data-ref <sha>]
//
// Decklists are fetched for every format in src/formats.ts.

import { mkdir, writeFile } from "node:fs/promises";
import { FORMATS } from "../formats.js";
import { CACHE_DIR, SOURCES_FILE } from "../paths.js";
import { syncDecklists } from "../sources/decklists.js";
import { syncFormatData } from "../sources/format-data.js";
import { syncArenaCards, syncScryfall } from "../sources/scryfall.js";
import type { Sources } from "../sources/sources-file.js";
import { cliArgs, runCli } from "./args.js";

runCli(async () => {
  const { values } = cliArgs({
    "decklists-ref": { type: "string" },
    "format-data-ref": { type: "string" },
  });
  await mkdir(CACHE_DIR, { recursive: true });

  console.log(`Decklists (${Object.keys(FORMATS).join(", ")})...`);
  const decklists = await syncDecklists(values["decklists-ref"]);
  console.log(`  ${decklists}`);

  console.log("Archetype rules (MTGOFormatData)...");
  const formatData = await syncFormatData(values["format-data-ref"]);
  console.log(`  ${formatData}`);

  console.log("Card data (Scryfall oracle_cards)...");
  const scryfall = await syncScryfall();
  console.log(`  ${scryfall}`);

  console.log("Arena card ids (Scryfall default_cards)...");
  console.log(`  ${await syncArenaCards()}`);

  const sources: Sources = { decklists, formatData, scryfall };
  await writeFile(SOURCES_FILE, `${JSON.stringify(sources, null, 2)}\n`);
  console.log(`Wrote ${SOURCES_FILE}`);
});
