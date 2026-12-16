// Guess the archetype from cards seen so far, using the committed meta/<format>.json.
//
//   pnpm --filter @scout/data classify -- --format pauper "Kiln Fiend" "Lightning Bolt"
//   pnpm --filter @scout/data classify -- "Kiln Fiend, Lightning Bolt"

import { createClassifier } from "@scout/core";
import { getFormat } from "../formats.js";
import { readMeta } from "../meta/read-meta.js";
import { cliArgs, runCli } from "./args.js";

function formatPercent(probability: number): string {
  const percent = probability * 100;
  if (percent > 0 && percent < 1) return "<1%";
  if (percent > 99 && percent < 100) return ">99%";
  return `${Math.round(percent)}%`;
}

runCli(async () => {
  const { values, positionals } = cliArgs({
    format: { type: "string", default: "pauper" },
    top: { type: "string", default: "3" },
  });
  const cards = positionals.flatMap((arg) => arg.split(",")).map((name) => name.trim());
  if (cards.filter(Boolean).length === 0) {
    throw new Error('Name some cards, e.g. classify -- "Kiln Fiend" "Lightning Bolt"');
  }

  const meta = await readMeta(getFormat(values.format));
  const result = createClassifier(meta, { top: Number(values.top) }).classify(cards);

  const ranking = [
    ...result.ranked.map((r) => `${r.name} ${formatPercent(r.probability)}`),
    `Other ${formatPercent(result.other)}`,
  ];
  console.log(`${result.seen.join(", ")} -> ${ranking.join(", ")}`);

  const best = result.ranked[0];
  if (best && best.evidence.length > 0) {
    const why = best.evidence
      .slice(0, 5)
      .map((e) => `${e.llr >= 0 ? "+" : ""}${e.llr.toFixed(1)} ${e.card}`);
    console.log(`Why ${best.name}: ${why.join(", ")}`);
  }
  if (result.expect.length > 0) {
    const expect = result.expect.map((c) => `${c.card} ${formatPercent(c.probability)}`);
    console.log(`Expect: ${expect.join(", ")}`);
  }
  if (result.unknownCards.length > 0) {
    console.log(`Not in the ${meta.format} meta: ${result.unknownCards.join(", ")}`);
  }
  console.log(`(meta ${meta.window.from} .. ${meta.window.to}, ${meta.totalDecks} decks)`);
});
