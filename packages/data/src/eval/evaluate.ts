import { createClassifier, type ClassifierOptions, type FormatMeta } from "@scout/core";
import type { PreparedDeck } from "../meta/pipeline.js";
import type { CardCatalog } from "../meta/build-meta.js";
import { buildMeta } from "../meta/build-meta.js";

/** Small seeded PRNG (mulberry32), so every run of the evaluation is identical. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

/** Hold out whole events, so no tournament has lists on both sides. */
export function splitByEvent(
  decks: readonly PreparedDeck[],
  testShare: number,
  random: () => number,
): { train: PreparedDeck[]; test: PreparedDeck[] } {
  const events = shuffle([...new Set(decks.map((d) => d.deck.event))].sort(), random);
  const testEvents = new Set(events.slice(0, Math.round(events.length * testShare)));
  return {
    train: decks.filter((d) => !testEvents.has(d.deck.event)),
    test: decks.filter((d) => testEvents.has(d.deck.event)),
  };
}

export type Mode = "random" | "curve";

export type AccuracyRow = {
  k: number;
  /** Test cases (deck × sample) with at least k non-land cards. */
  cases: number;
  top1: number;
  top3: number;
  /** Average probability given to the true archetype (calibration: compare with top1). */
  meanTrue: number;
};

export type EvaluationOptions = {
  maxK: number;
  /** Random samples per deck and k (mode "random"). */
  samples: number;
  seed: number;
  classifier?: ClassifierOptions;
};

/** Distinct non-land main-deck cards; unknown cards count as non-land. */
function spells(deck: PreparedDeck, catalog: CardCatalog): string[] {
  return [...deck.main.keys()].filter((name) => !catalog.get(name)?.land).sort();
}

/**
 * Reveal k cards of each test deck and check whether the true archetype is the classifier's
 * top 1 / in its top 3.
 *  - random: k distinct random non-land cards (`samples` times per deck);
 *  - curve:  the k cheapest non-land cards, as they would show up in a real game.
 */
export function evaluate(
  meta: FormatMeta,
  test: readonly PreparedDeck[],
  catalog: CardCatalog,
  mode: Mode,
  { maxK, samples, seed, classifier: classifierOptions = {} }: EvaluationOptions,
): AccuracyRow[] {
  const classifier = createClassifier(meta, classifierOptions);
  const names = meta.archetypes.map((a) => a.name);
  const random = createRandom(seed);
  const rows: AccuracyRow[] = [];

  for (let k = 0; k <= maxK; k++) {
    const row: AccuracyRow = { k, cases: 0, top1: 0, top3: 0, meanTrue: 0 };
    for (const deck of test) {
      const pool = spells(deck, catalog);
      if (pool.length < k) continue;
      const reveals =
        mode === "random"
          ? Array.from({ length: samples }, () => shuffle(pool, random).slice(0, k))
          : [
              shuffle(pool, random)
                .sort(
                  (a, b) => (catalog.get(a)?.manaValue ?? 99) - (catalog.get(b)?.manaValue ?? 99),
                )
                .slice(0, k),
            ];
      const truth = names.indexOf(deck.archetype);
      for (const seen of reveals) {
        const posterior = classifier.posterior(seen);
        const truthProbability = truth >= 0 ? (posterior[truth] ?? 0) : -1;
        // Rank = archetypes strictly more likely than the true one (ties count in our favour).
        const rank = posterior.filter((p) => p > truthProbability).length;
        row.cases++;
        row.meanTrue += Math.max(truthProbability, 0);
        if (truth >= 0 && rank === 0) row.top1++;
        if (truth >= 0 && rank < 3) row.top3++;
      }
    }
    rows.push({
      ...row,
      top1: row.top1 / row.cases,
      top3: row.top3 / row.cases,
      meanTrue: row.meanTrue / row.cases,
    });
  }
  return rows;
}

/** Build a meta from the training decks only. */
export function trainMeta(
  base: Pick<FormatMeta, "format" | "window" | "sources">,
  train: readonly PreparedDeck[],
  catalog: CardCatalog,
): FormatMeta {
  return buildMeta({ ...base, decks: train, unlabelledDecks: 0, catalog });
}
