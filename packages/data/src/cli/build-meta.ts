// Build meta/<format>.json from the snapshot in .cache/ (run `sync` first).
//
//   pnpm --filter @scout/data build:meta -- --format pauper [--days 30] [--to YYYY-MM-DD]

import { mkdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { getFormat } from "../formats.js";
import { buildMeta } from "../meta/build-meta.js";
import { prepareDecks } from "../meta/pipeline.js";
import { META_DIR, REPO_ROOT } from "../paths.js";
import { cliArgs, runCli } from "./args.js";

runCli(async () => {
  const { values } = cliArgs({
    format: { type: "string", default: "pauper" },
    days: { type: "string", default: "30" },
    to: { type: "string" },
  });
  const format = getFormat(values.format);
  const prepared = await prepareDecks(format, {
    days: Number(values.days),
    ...(values.to ? { to: values.to } : {}),
  });

  const meta = buildMeta({
    format: format.id,
    window: prepared.window,
    sources: prepared.sources,
    decks: prepared.labelled,
    unlabelledDecks: prepared.unlabelled.length,
    catalog: prepared.catalog,
  });

  await mkdir(META_DIR, { recursive: true });
  const file = join(META_DIR, `${format.id}.json`);
  await writeFile(file, `${JSON.stringify(meta, null, 2)}\n`);

  const unknown = Object.entries(meta.cards)
    .filter(([, info]) => info.manaValue === undefined)
    .map(([name]) => name);
  const percent = (part: number, whole: number) => `${((100 * part) / whole).toFixed(1)}%`;

  console.log(`${format.id} ${meta.window.from} .. ${meta.window.to}`);
  console.log(`  decks:      ${meta.totalDecks}`);
  console.log(
    `  unlabelled: ${meta.unlabelledDecks} (${percent(meta.unlabelledDecks, meta.totalDecks)})`,
  );
  console.log(`  conflicts:  ${prepared.conflicts.length} (solved: prefer simpler)`);
  console.log(`  fallbacks:  ${prepared.fallbackCount}`);
  console.log(`  archetypes: ${meta.archetypes.length}, cards: ${Object.keys(meta.cards).length}`);
  if (unknown.length > 0) console.log(`  not in Scryfall yet: ${unknown.join(", ")}`);
  console.log("");
  for (const archetype of meta.archetypes.slice(0, 15)) {
    console.log(`  ${(archetype.metaShare * 100).toFixed(1).padStart(5)}%  ${archetype.name}`);
  }
  console.log(`\nWrote ${relative(REPO_ROOT, file)}`);
});
