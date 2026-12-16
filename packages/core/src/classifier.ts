import { createCardIndex } from "./cards.js";
import type { FormatMeta } from "./meta.js";

/**
 * Naive Bayes over the cards seen so far (v1, see CLAUDE.md):
 *
 *   score(A) = log P(A) + Σ_{c in seen} log P(c | A)
 *   P(A)     = max(metaShare(A), priorFloor)
 *   P(c | A) = (decksWithCard + α) / (decks + 2α)
 *
 * Each distinct card counts once. Cards that are in no archetype are ignored and reported.
 */

export type ClassifierOptions = {
  /**
   * Additive smoothing. Default 0.1: α = 1 gave tiny archetypes (1-3 decks) too much
   * probability and made the percentages far too low (see docs/eval/pauper.md).
   */
  alpha?: number;
  /** Lowest prior, so rare archetypes never get 0. Default 0.002. */
  priorFloor?: number;
  /** Archetypes returned in `ranked`; the rest are summed in `other`. Default 3. */
  top?: number;
  /** Cards returned in `expect`. Default 8. */
  expectCount?: number;
};

/** How much one seen card moved an archetype: log P(c | A) - log P(c | not A). */
export type CardEvidence = { card: string; llr: number };

export type RankedArchetype = {
  name: string;
  probability: number;
  /** Seen cards, strongest effect (positive or negative) first. */
  evidence: CardEvidence[];
};

/** A card not seen yet, with the chance it is in the opponent's deck. */
export type ExpectedCard = { card: string; probability: number };

export type Classification = {
  ranked: RankedArchetype[];
  /** Total probability of the archetypes not in `ranked`. */
  other: number;
  /** Seen cards as canonical names, in the order given, without duplicates. */
  seen: string[];
  /** Seen cards that no archetype plays (unknown names or very rare cards). */
  unknownCards: string[];
  expect: ExpectedCard[];
};

export type Classifier = {
  classify(seenCards: readonly string[]): Classification;
  /** Probabilities for every archetype, in `meta.archetypes` order (used by the evaluation). */
  posterior(seenCards: readonly string[]): number[];
};

type Model = {
  name: string;
  decks: number;
  logPrior: number;
  withCard: Map<string, number>;
  presence: Map<string, number>;
};

export function createClassifier(meta: FormatMeta, options: ClassifierOptions = {}): Classifier {
  const { alpha = 0.1, priorFloor = 0.002, top = 3, expectCount = 8 } = options;
  const index = createCardIndex(meta);

  const models: Model[] = meta.archetypes.map((archetype) => {
    const withCard = new Map<string, number>();
    const presence = new Map<string, number>();
    for (const [card, stats] of Object.entries(archetype.cards)) {
      withCard.set(card, Math.round(stats.presence * archetype.decks));
      presence.set(card, stats.presence);
    }
    return {
      name: archetype.name,
      decks: archetype.decks,
      logPrior: Math.log(Math.max(archetype.metaShare, priorFloor)),
      withCard,
      presence,
    };
  });

  const totalDecks = models.reduce((sum, model) => sum + model.decks, 0);
  const totalWithCard = new Map<string, number>();
  for (const model of models) {
    for (const [card, count] of model.withCard) {
      totalWithCard.set(card, (totalWithCard.get(card) ?? 0) + count);
    }
  }

  const logLikelihood = (withCard: number, decks: number) =>
    Math.log((withCard + alpha) / (decks + 2 * alpha));

  /** Distinct canonical names, split into cards the model knows and the rest. */
  function resolve(seenCards: readonly string[]) {
    const seen: string[] = [];
    const known: string[] = [];
    const unknownCards: string[] = [];
    for (const raw of seenCards) {
      const name = index.resolve(raw) ?? raw.trim();
      if (!name || seen.includes(name)) continue;
      seen.push(name);
      (totalWithCard.has(name) ? known : unknownCards).push(name);
    }
    return { seen, known, unknownCards };
  }

  function softmax(scores: number[]): number[] {
    const max = Math.max(...scores);
    const exps = scores.map((score) => Math.exp(score - max));
    const sum = exps.reduce((a, b) => a + b, 0);
    return exps.map((value) => value / sum);
  }

  function posteriorOf(known: readonly string[]): number[] {
    return softmax(
      models.map(
        (model) =>
          model.logPrior +
          known.reduce(
            (sum, card) => sum + logLikelihood(model.withCard.get(card) ?? 0, model.decks),
            0,
          ),
      ),
    );
  }

  function evidenceFor(model: Model, known: readonly string[]): CardEvidence[] {
    return known
      .map((card) => {
        const inside = model.withCard.get(card) ?? 0;
        const outside = (totalWithCard.get(card) ?? 0) - inside;
        const llr =
          logLikelihood(inside, model.decks) - logLikelihood(outside, totalDecks - model.decks);
        return { card, llr };
      })
      .sort((a, b) => Math.abs(b.llr) - Math.abs(a.llr));
  }

  function expected(posterior: readonly number[], seen: readonly string[]): ExpectedCard[] {
    const scores = new Map<string, number>();
    models.forEach((model, i) => {
      const weight = posterior[i] ?? 0;
      for (const [card, presence] of model.presence) {
        scores.set(card, (scores.get(card) ?? 0) + weight * presence);
      }
    });
    return [...scores]
      .filter(([card]) => !seen.includes(card) && !meta.cards[card]?.basic)
      .map(([card, probability]) => ({ card, probability }))
      .sort((a, b) => b.probability - a.probability || a.card.localeCompare(b.card))
      .slice(0, expectCount);
  }

  return {
    posterior: (seenCards) => posteriorOf(resolve(seenCards).known),

    classify(seenCards) {
      const { seen, known, unknownCards } = resolve(seenCards);
      const posterior = posteriorOf(known);
      const order = models
        .map((model, i) => ({ model, probability: posterior[i] ?? 0 }))
        .sort((a, b) => b.probability - a.probability || a.model.name.localeCompare(b.model.name));
      const ranked = order.slice(0, top).map(({ model, probability }) => ({
        name: model.name,
        probability,
        evidence: evidenceFor(model, known),
      }));
      const other = order.slice(top).reduce((sum, { probability }) => sum + probability, 0);
      return { ranked, other, seen, unknownCards, expect: expected(posterior, seen) };
    },
  };
}
