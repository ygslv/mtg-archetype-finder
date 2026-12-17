# Plan — MTG Archetype Scout

Each phase ends with something that runs. Do them in order; start each in plan mode.

## Phase 0 — Skeleton (½ evening)

- pnpm monorepo: `packages/core`, `packages/data`, `apps/web` (empty shells).
- TS strict, Vitest, ESLint, Prettier, GitHub Actions CI (`pnpm -r test`).
- `CardSeenEvent` type + JSON schema in `packages/core`.
- README with the idea, MIT license.

Done when: `pnpm -r test` is green locally and in CI.

## Phase 1 — Data + classifier for Pauper (the heart)

1. `packages/data`: fetch a snapshot of MTGODecklistCache, keep Pauper lists from the last 30 days.
   (Badaro's repo is archived; we use Jiliac's maintained fork, see ADR 0002.)
2. Investigate MTGOArchetypeParser / MTGOFormatData; decide how to label archetypes (ADR).
   Fallback for a first run: label by the parser's output or a hand-made mapping of top archetypes.
3. Build `meta/pauper.json` (archetypes, meta share, card presence, avg copies).
4. `packages/core`: naive Bayes classifier + "why" explanation + "cards to expect".
5. Evaluation script: hold out 20% of lists; for k = 1..8 reveal k random non-land cards
   (and a second mode: cheapest cards first, like a real game); report top-1 / top-3 accuracy.

Done when: CLI prints e.g. `Kiln Fiend, Lightning Bolt -> Mono Red Madness 82%, Rakdos Madness 9%...`
and the eval shows top-3 accuracy per k.

## Phase 2 — Manual input web app

- Vite + React, dark theme. Format picker, card autocomplete (from cards present in `meta/<format>.json`).
- Live top-3 with % bars, "why" list, "cards to expect", reset per game.
- Mobile-friendly (used on a phone during paper games too). Deploy to GitHub Pages.

Done when: usable on the phone at a game night.

Status: built as an offline PWA (text only, no card images), with undo and the game saved in
`localStorage`. Deploy via `.github/workflows/pages.yml` once the repo is on GitHub.

## Phase 3 — Arena agent

- Node CLI tails `Player.log` (handles log rotation / Player-prev.log).
- Parse GRE messages: detect local seat, emit `card_seen` for opponent-owned objects as they become public.
- grpId -> name via Scryfall bulk `arena_id`.
- Local WebSocket server; web app connects when the agent is running.
- Tests on sanitised fixture logs (manasight-corpus), not personal logs.

Done when: playing an Arena match updates the web app live.

Status: built and tested on corpus logs and a simulated live match (ADRs 0005, 0006). A Standard
meta was added for Arena. Waiting for one real Arena match by the owner.

## Phase 4 — MTGO live tracking (file-based)

- Read the MTGO EULA first (ADR 0007): read MTGO's own files only, never its memory, so no
  MTGOSDK and no C#.
- One agent for every game: `apps/arena-agent` becomes `apps/agent`; `hello` lists its sources.
- Follow the newest `Match_GameLog_*.dat` (one per match, appended during it) and emit the
  opponent's cards; `mtgo.log` gives the local player and the end of the match.
- The web app says which game the live match comes from.

Done when: playing an MTGO Pauper league match updates the web app live.

Status: built and tested on synthetic game logs, a replay of the owner's last match and a
simulated live match (ADR 0007). Waiting for one real MTGO match by the owner, to confirm that
cards arrive during the game and not only at its end.

## Phase 5 — Polish / later

- Scheduled data refresh (GitHub Action rebuilding `meta/*.json` weekly).
- More formats (Modern, Pioneer, Standard).
- kNN on individual lists, sideboard awareness for games 2–3, recency weighting.
- Stream overlay mode (OBS browser source).
