# 3. Archetype labelling: port MTGOArchetypeParser's matcher to TypeScript

- Status: accepted
- Date: 2026-12-16

## Context

Each decklist needs an archetype label before we can compute per-archetype card statistics.
The community standard is `Badaro/MTGOArchetypeParser` (C#, MIT), driven by rules in
`Badaro/MTGOFormatData` (MIT, still maintained; Pauper updated 2026-11-16 with 63 archetypes and
4 fallbacks).

The parser is archived and has no published release, so running it would mean building it with
the .NET SDK. Its matching logic (`ArchetypeAnalyzer.cs`) is about 200 lines: 12 condition
types, deck colors (a color counts when it appears in both lands and non-lands), variants,
"fallback" archetypes picked by card overlap (≥ 10%), optional "prefer simpler" conflict
resolution, and display names with an optional color prefix.

Options:

- (a) Build and run the C# parser as a build step.
- (b) Port the matcher to TypeScript.

## Decision

(b) Port the matcher to `packages/data/src/archetypes/`, keeping the MIT notice of the original.

- Rules are fetched from `Badaro/MTGOFormatData` at build time into `.cache/` (shallow clone,
  pinned SHA recorded in `meta/<format>.json`). They are not vendored.
- Conflicts (a deck matching several archetypes) use the parser's "prefer simpler" mode: the
  match with the fewest conditions wins.
- Decks that match nothing are left out of `meta/<format>.json` and counted in `unlabelledDecks`.
- Display names keep the color prefix (`Boros Kuldotha`, `Mono Red Kuldotha`), as the rules
  intend.
- The C# unit tests (`ConditionTests.cs`) are ported to Vitest.

## Results (2026-12-16)

On the window 2026-11-14 .. 2026-12-13 (1460 Pauper decks), 1457 decks get a label
(3 unlabelled, 10 conflicts solved, 20 by fallbacks), in 63 archetypes.

The classifier evaluation (`pnpm --filter @scout/data eval`) fails when random-card top-3
accuracy drops below 93% at k=2, 95% at k=4 or 96% at k=8. The baseline was 95.9%, 97.7% and
98.9% (α = 1; 96.2%, 98.5% and 99.3% after ADR 0004); the margin absorbs normal changes as
the data window moves.

### Standard (added 2026-12-16)

Same window, 1616 Standard decks: 1598 labelled (18 unlabelled, 4 conflicts), 66 archetypes.
550 decks (34%) are labelled by fallbacks, against 1% in Pauper: the upstream Standard rules
cover fewer named archetypes, so many lists get generic names such as "Dimir Control". The C#
parser does the same. Some rule files have trailing commas, which Newtonsoft.Json accepts, so
the loader strips them (`stripTrailingCommas`). Thresholds: 94% / 95% / 95% top-3 at k=2/4/8
(measured 96.8%, 97.3%, 97.7%). Thresholds now live per format in `packages/data/src/formats.ts`.

## Consequences

- No .NET toolchain on Windows or in CI. The whole pipeline is TypeScript.
- The matcher is pure, so it could later run in the browser (e.g. to label a user's own list).
- We must follow changes in the rule format ourselves; it has been stable for years.
