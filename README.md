# MTG Archetype Scout

> Working name. Early development: the web app works for Pauper and Standard, and an agent can
> feed it live from MTG Arena or MTGO.

Guess your opponent's **Magic: The Gathering** deck archetype from the cards they have revealed
so far. For each archetype the tool shows a **% likelihood**, explains which cards moved the
estimate, and lists the **cards to expect next**.

- **Formats:** Pauper first, then Modern, Pioneer and Standard.
- **Inputs:** manual entry (works for paper games too), MTG Arena and MTGO (log readers).
- **Offline:** the web app is a static site; all classification runs in the browser.

## How it works

1. Recent MTGO tournament decklists are labelled by archetype and summarised into
   `meta/<format>.json`: meta share and, per card, how often it appears in each archetype.
2. A naive Bayes classifier combines the meta share with the cards seen so far:
   `score(A) = log P(A) + Σ log P(card | A)`, then turns the scores into percentages.
3. Input adapters (manual UI, the Arena and MTGO agent) all emit the same `CardSeenEvent`
   ([JSON Schema](packages/core/schema/card-seen-event.schema.json)).

<img src="docs/screenshots/mobile.jpg" alt="The app on a phone: Dimir Faeries at 92% after Spellstutter Sprite and Counterspell" width="300">

Run the web app locally (`pnpm dev`), or once GitHub Pages is on, open it on your phone and
"Add to Home Screen": it keeps working offline. The game in progress survives a reload.

### Live with MTG Arena

1. In Arena: Options → Account → turn on **Detailed Logs (Plugin Support)**, then restart Arena.
2. Start the agent: `pnpm agent`. It finds `Player.log` on Windows and macOS (elsewhere pass
   `-- --log <path>`) and listens on `ws://127.0.0.1:47800`, on this computer only.
3. Open the web app (`pnpm dev`) and pick Standard. It shows "Live: Arena match" and adds the
   opponent's cards as they show up; a new match starts a new game.

<img src="docs/screenshots/arena-live.jpg" alt="Live from Arena: Mono Green Landfall at 96% after ten revealed cards" width="300">

It only reads the log Arena writes for trackers, only uses cards the opponent has revealed, and
never touches the game. Wizards has no published tracker policy, so read
[ADR 0005](docs/adr/0005-arena-live-tracking.md) and **don't use it in official events** (Arena
Opens, Qualifiers, Championships). For the GitHub Pages copy of the app, start the agent with
`-- --origin https://<user>.github.io`; Chrome may ask to allow access to the local network.

### Live with MTGO

1. Start the agent: `pnpm agent` (Windows). It finds MTGO's folders under
   `%LOCALAPPDATA%\Apps\2.0` by itself and watches Arena too if it is installed
   (`-- --mtgo-only` to skip Arena).
2. Open the web app and pick Pauper. During a match it shows "Live: MTGO match" and adds the
   opponent's cards as MTGO writes them to its game log.

<img src="docs/screenshots/mtgo-live.jpg" alt="Live from MTGO: Dimir Faeries at 88% after four of the opponent's cards" width="300">

The agent reads only the files MTGO writes for itself (its game logs and `mtgo.log`), never the
game's memory, and never sends anything off this computer. It learns your MTGO name from
`mtgo.log` to tell your cards from your opponent's; if it cannot, pass `-- --user <your name>`.
Live tracking is fine for casual play, leagues and Challenges; **don't use it in MTGO Showcase
Challenges, Qualifiers or the MOCS**. See [ADR 0007](docs/adr/0007-mtgo-live-tracking.md).

Or from the command line:

```sh
pnpm --filter @scout/data classify -- "Lightning Bolt" "Fireblast"
```

Accuracy on held-out decklists: [docs/eval/pauper.md](docs/eval/pauper.md).

## Repository layout

```
packages/core     types, card name normalisation, classifier (pure TS, no I/O)
packages/data     scripts that build meta/<format>.json
apps/web          manual-input web app (Vite + React)
apps/agent        Node CLI: Arena Player.log, MTGO game logs -> local WebSocket -> web app
docs/             PLAN.md and architecture decision records (docs/adr)
```

## Development

Requires Node 22 (see `.nvmrc`) and pnpm (version pinned in `package.json`).

```sh
pnpm install
pnpm dev           # web app on http://localhost:5173
pnpm test          # all packages
pnpm lint
pnpm typecheck
pnpm format
```

`pnpm --filter @scout/web build` writes the static site to `apps/web/dist`. Pushes to `main` deploy
it to GitHub Pages (`.github/workflows/pages.yml`; set Settings → Pages → Source to
"GitHub Actions" once).

See [docs/PLAN.md](docs/PLAN.md) for the roadmap.

## Credits

- Decklists: [MTGODecklistCache](https://github.com/Badaro/MTGODecklistCache) by Badaro, kept
  up to date by [Jiliac](https://github.com/Jiliac/MTGODecklistCache). Raw lists are not
  redistributed here; `meta/` holds aggregate statistics only.
- Archetype rules: [MTGOFormatData](https://github.com/Badaro/MTGOFormatData) (MIT) by Badaro,
  Jiliac and contributors.
- Archetype matching: ported from [MTGOArchetypeParser](https://github.com/Badaro/MTGOArchetypeParser)
  (MIT) by Badaro.
- Card data: [Scryfall](https://scryfall.com) bulk data, including Arena card ids.
- Arena test logs: [manasight-corpus](https://github.com/frankfaustino/manasight-corpus) (MIT),
  sanitised `Player.log` captures.

## License

[MIT](LICENSE). Magic: The Gathering is a trademark of Wizards of the Coast. This project is not
affiliated with or endorsed by Wizards of the Coast.
