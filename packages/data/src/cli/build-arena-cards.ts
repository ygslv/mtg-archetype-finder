// Write meta/arena-cards.json: MTG Arena card ids (grpId in Player.log) -> canonical card names.
// Used by the Arena agent. Run "sync" first.
//
//   pnpm --filter @scout/data build:arena-cards

import { writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { META_DIR, REPO_ROOT } from "../paths.js";
import { readArenaCards } from "../sources/scryfall.js";
import { runCli } from "./args.js";

runCli(async () => {
  const { updatedAt, cards } = await readArenaCards();
  // Sorted by id so the committed file diffs cleanly.
  const sorted = Object.fromEntries(
    Object.entries(cards).sort(([a], [b]) => Number(a) - Number(b)),
  );
  const file = join(META_DIR, "arena-cards.json");
  const output = {
    source: "Scryfall default_cards (https://scryfall.com/docs/api/bulk-data)",
    updatedAt,
    cards: sorted,
  };
  await writeFile(file, `${JSON.stringify(output, null, 0)}\n`);
  console.log(`${Object.keys(sorted).length} Arena cards, Scryfall ${updatedAt}`);
  console.log(`Wrote ${relative(REPO_ROOT, file)}`);
});
