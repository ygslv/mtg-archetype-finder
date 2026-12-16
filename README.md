# MTG Archetype Scout

> Working name. Early development: Phase 0 (skeleton).

Guess your opponent's **Magic: The Gathering** deck archetype from the cards they have revealed
so far. For each archetype the tool shows a **% likelihood**, explains which cards moved the
estimate, and lists the **cards to expect next**.

- **Formats:** Pauper first, then Modern, Pioneer and Standard.
- **Inputs:** manual entry (works for paper games too), MTG Arena (log reader), MTGO (later).
- **Offline:** the web app is a static site; all classification runs in the browser.

## How it works

1. Recent MTGO tournament decklists are labelled by archetype and summarised into
   `meta/<format>.json`: meta share and, per card, how often it appears in each archetype.
2. A naive Bayes classifier combines the meta share with the cards seen so far:
   `score(A) = log P(A) + Σ log P(card | A)`, then turns the scores into percentages.
3. Input adapters (manual UI, Arena agent, MTGO agent) all emit the same `CardSeenEvent`
   ([JSON Schema](packages/core/schema/card-seen-event.schema.json)).

Try it from the command line:

```sh
pnpm --filter @scout/data classify -- "Lightning Bolt" "Fireblast"
```

Accuracy on held-out decklists: [docs/eval/pauper.md](docs/eval/pauper.md).

## Repository layout

```
packages/core   types, card name normalisation, classifier (pure TS, no I/O)
packages/data   scripts that build meta/<format>.json
apps/web        manual-input web app (Vite + React)
docs/           PLAN.md and architecture decision records (docs/adr)
```

## Development

Requires Node 22 (see `.nvmrc`) and pnpm (version pinned in `package.json`).

```sh
pnpm install
pnpm test          # all packages
pnpm lint
pnpm typecheck
pnpm format
```

See [docs/PLAN.md](docs/PLAN.md) for the roadmap.

## Credits

- Decklists: [MTGODecklistCache](https://github.com/Badaro/MTGODecklistCache) by Badaro, kept
  up to date by [Jiliac](https://github.com/Jiliac/MTGODecklistCache). Raw lists are not
  redistributed here; `meta/` holds aggregate statistics only.
- Archetype rules: [MTGOFormatData](https://github.com/Badaro/MTGOFormatData) (MIT) by Badaro,
  Jiliac and contributors.
- Archetype matching: ported from [MTGOArchetypeParser](https://github.com/Badaro/MTGOArchetypeParser)
  (MIT) by Badaro.
- Card data: [Scryfall](https://scryfall.com) bulk data.

## License

[MIT](LICENSE). Magic: The Gathering is a trademark of Wizards of the Coast. This project is not
affiliated with or endorsed by Wizards of the Coast.
