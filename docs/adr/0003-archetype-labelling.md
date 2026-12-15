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

## Consequences

- No .NET toolchain on Windows or in CI. The whole pipeline is TypeScript.
- The matcher is pure, so it could later run in the browser (e.g. to label a user's own list).
- We must follow changes in the rule format ourselves; it has been stable for years.
