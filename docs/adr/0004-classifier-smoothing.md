# 4. Classifier smoothing: α = 0.1 instead of 1

- Status: accepted
- Date: 2026-12-16

## Context

The v1 classifier (CLAUDE.md) uses `P(c | A) = (decksWithCard + α) / (decks + 2α)` with α ≈ 1.
With the Pauper meta (63 archetypes, many with only 1–3 decks) α = 1 penalises a big
archetype much more than a tiny one for a card it does not play: `1/192` vs `1/3`. Tiny
archetypes then soak up probability, and the percentages shown are far too low even when the
ranking is right. Example: `Spellstutter Sprite, Delver of Secrets, Island` showed Dimir Faeries
at 19% with "Other" at 61%.

## Decision

Default α = 0.1 (still configurable through `ClassifierOptions.alpha` and `eval --alpha`).
The evaluation report gained an "avg P(true)" column, the average probability shown for the
true archetype, to track calibration next to accuracy.

Same held-out split (seed 1, random cards):

|   k | top-1 α=1 | top-1 α=0.1 | top-3 α=1 | top-3 α=0.1 | avg P(true) α=1 | avg P(true) α=0.1 |
| --: | --------: | ----------: | --------: | ----------: | --------------: | ----------------: |
|   1 |     69.5% |       69.6% |     88.7% |       88.5% |           34.5% |             51.3% |
|   2 |     84.0% |       83.6% |     95.9% |       96.2% |           59.0% |             75.2% |
|   4 |     91.0% |       91.9% |     97.7% |       98.5% |           79.9% |             88.8% |
|   8 |     94.0% |       95.0% |     98.9% |       99.3% |           90.3% |             93.4% |

A sweep over α ∈ {1, 0.3, 0.1, 0.03, 0.01} showed little difference below 0.1; 0.1 keeps
some smoothing for cards an archetype rarely plays.

## Consequences

- The percentages in the UI are close to how often the top guess is right (e.g. ~75% shown
  vs ~84% correct after 2 cards; still a little underconfident).
- Accuracy is unchanged or slightly better; the eval thresholds (ADR 0003) stay as they are.
- Revisit when the data or the model changes (e.g. recency weighting, kNN).
