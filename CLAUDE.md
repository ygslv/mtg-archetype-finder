# MTG Archetype Scout

Open-source tool that guesses the **opponent's deck archetype** in Magic: The Gathering
from the cards they have revealed so far, and shows a **% likelihood per archetype**
plus "cards to expect next". Works with **MTG Arena**, **MTGO** and **manual input**
(also usable for paper games).

The working name "MTG Archetype Scout" is a placeholder: rename freely.

## Owner context

- Owner: Yurii, a software engineer (Salesforce background, comfortable with JS/TS).
  Conversations with the owner are usually in Ukrainian; code, comments, commits and docs are in English.
- First target format: **Pauper** (the owner plays it on MTGO). Then Modern/Pioneer/Standard.
- Hobby open-source project: prefer simple, readable solutions over clever ones.

## Architecture

One shared core, many input adapters. Every adapter emits the same event:

```ts
type CardSeenEvent = {
  type: "card_seen";
  source: "arena" | "mtgo" | "manual";
  gameId: string;
  cardName: string; // canonical English name (front face for DFCs)
  zone?: string; // battlefield, graveyard, stack, exile, revealed...
  turn?: number;
  at: string; // ISO timestamp
};
```

Monorepo (pnpm workspaces):

```
packages/core        # types, card name normalisation, classifier (pure TS, no I/O)
packages/data        # scripts: fetch decklists -> label archetypes -> build meta/<format>.json
apps/web             # manual-input UI (Vite + React); runs the classifier in the browser
apps/agent           # Node CLI: tails Arena Player.log and MTGO game logs -> CardSeenEvent -> local WebSocket
docs/                # PLAN.md, decisions (docs/adr/*.md)
```

The web app must work fully offline/static (GitHub Pages) with manual input.
Agents are optional add-ons that push events to the web app over `ws://localhost:<port>`.

## Data sources

- **Decklists:** `Jiliac/MTGODecklistCache` (GitHub), the maintained fork of the archived
  `Badaro/MTGODecklistCache` (ADR 0002). v1 uses MTGO Pauper Challenges + Leagues only. Pinned,
  sparse git snapshot in `.cache/`; the repo has no license, so never commit raw lists — only
  aggregates in `meta/`.
- **Archetype labels:** `Badaro/MTGOFormatData` rules (MIT), matched by our TS port of
  `Badaro/MTGOArchetypeParser` in `packages/data/src/archetypes/` (ADR 0003). Keep the port
  faithful to the C# behaviour; color-split names ("Boros Kuldotha") are intended.
- **Card data:** Scryfall bulk data: `oracle_cards` (JSONL, gzipped) for canonical names, mana
  value and land flags; `default_cards` for `arena_id` (Arena grpId -> name, committed as
  `meta/arena-cards.json`; the agent asks `/cards/arena/:id` only for newer cards). Respect Scryfall's API guidelines (bulk files, not
  per-card spam; set a User-Agent).
- Do NOT scrape sites whose terms forbid it (MTGGoldfish, etc.). Ask the owner before adding any new source.

Build output per format, e.g. `meta/pauper.json`:

```jsonc
{
  "format": "pauper",
  "window": { "from": "2026-11-15", "to": "2026-12-15" },
  "archetypes": [
    {
      "name": "Mono Red Madness",
      "decks": 143, // lists in the window
      "metaShare": 0.071,
      "cards": { "Kiln Fiend": { "presence": 0.97, "avgCopies": 3.9 } },
    },
  ],
}
```

## Classifier (v1: naive Bayes)

```
score(A) = log P(A) + Σ_{c in seen} log P(c | A)
P(A)     = metaShare(A), floored so rare archetypes are never 0
P(c | A) = (decksWithCard + α) / (decks + 2α)   // additive smoothing, α = 0.1 (ADR 0004)
```

- Use each distinct seen card once (not per copy) in v1.
- Softmax the scores -> percentages. Show the top 3 + "Other".
- Explain every result: list the cards that moved the probability most (log-likelihood ratio).
- "Cards to expect": highest-presence cards of the top archetypes that were not seen yet.
- Later ideas (not v1): kNN over individual lists, sideboard-aware games 2–3, recency weighting.

## Inputs — key facts

- **Arena:** `Player.log` (Windows `%USERPROFILE%\AppData\LocalLow\Wizards Of The Coast\MTGA\`,
  macOS `~/Library/Logs/Wizards Of The Coast/MTGA/`). Requires "Detailed Logs (Plugin Support)".
  Opponent cards come from GRE `GameStateMessage` game objects owned by the opponent's seat that
  become visible (ADR 0005: only revealed cards, live, never during official events; protocol in
  ADR 0006). Map `grpId` -> name via Scryfall `arena_id`.
  Test fixtures: sanitised logs from manasight-corpus (now at `frankfaustino/manasight-corpus`,
  MIT), trimmed with `apps/agent/scripts/trim-fixture.ts`. Never use or read the owner's
  raw log (it contains tokens/account IDs).
- **MTGO:** read only the files MTGO writes, never its memory (ADR 0007: no MTGOSDK, no C#,
  no injection). `Match_GameLog_<matchGuid>.dat` (one per match, appended during it) under
  `%LOCALAPPDATA%\Apps\2.0\Data\<x>\<y>\mtgo..tion_<hash>\Data\AppFiles\<hash>\`: .NET
  BinaryWriter records (Int64 ticks, a 0 byte, a 7-bit-length string); sentences start with
  `@P`, cards are `@[Name@:catalogId,objectId:@]`. The newest game log by modified time is the
  match in progress. `mtgo.log` (`...\mtgo..tion_<hash>\Logs\`) gives the local player and the
  match states (of every match: only our GUID counts). Attribute a card to the opponent only
  when the sentence makes it surely theirs. Never print or commit MTGO user names; the owner's
  MTGO files may be read locally to learn the format, never committed. Fixtures are synthetic
  (Alice is me, Bob the opponent). `BigPeet/mtgo_utils` is GPL-3.0: copy nothing from it.

## Conventions

- TypeScript strict, ESM, Node 22 LTS, pnpm. Vitest for tests. ESLint + Prettier.
- `packages/core` stays pure (no fs/network) so it runs in browser and Node.
- Every classifier change must keep the evaluation script passing (see PLAN.md, Phase 1).
- Small commits, Conventional Commits (`feat:`, `fix:`, `chore:`...).
- License: MIT (do not copy code from AGPL projects such as MTGA-Tapps).

## Commands

```
pnpm install
pnpm test                                    # all packages (also: lint, typecheck, format:check)
pnpm --filter @scout/data sync                           # download sources (all formats) into .cache/
pnpm --filter @scout/data build:meta -- --format pauper  # write meta/pauper.json (committed)
pnpm --filter @scout/data classify -- "Kiln Fiend" "Lightning Bolt"
pnpm --filter @scout/data eval -- --format standard      # writes docs/eval/<format>.md; thresholds in formats.ts
pnpm dev                                     # web app (Vite) on http://localhost:5173
pnpm --filter @scout/web build               # static PWA in apps/web/dist (deployed by pages.yml)
```

The web app fetches `meta/<format>.json` at runtime (registered in `apps/web/src/formats.ts`);
after rebuilding a meta, the next deploy picks it up. Agent (Arena and MTGO):

```
pnpm --filter @scout/data build:arena-cards              # meta/arena-cards.json (after sync)
pnpm agent                                   # watches every game found; ws://127.0.0.1:47800
pnpm agent -- --arena-only [--log <path>]    # or --mtgo-only [--mtgo-dir <dir>] [--user <name>]
pnpm agent -- --replay <Player.log | Match_GameLog_<guid>.dat>   # print a log's events
```

Note: `pnpm fetch` is a built-in pnpm command, hence `sync`.

## Working with the owner

- Follow `docs/PLAN.md` phase by phase. Start each phase in plan mode and confirm before coding.
- When a decision has real trade-offs, write a short ADR in `docs/adr/` and ask.
- Check the ToS of Arena/MTGO before adding anything that shows info during a live game.
