# 6. Agent protocol: local WebSocket

- Status: accepted
- Date: 2026-12-16

## Context

Agents see the opponent's cards; the web app shows the guess. The web app is a static PWA
(GitHub Pages or `pnpm dev`), so the agent has to serve the data and the browser has to connect
to it.

## Decision

- The agent runs a WebSocket server on **`127.0.0.1:47800`** (`--port`). It binds to the
  loopback address only, so nothing outside the computer can connect.
- Browser connections are checked by `Origin`: pages on localhost / 127.0.0.1 are allowed, other
  sites only when started with `--origin <url>` (e.g. the GitHub Pages address). Other pages
  get HTTP 401, so a random website cannot read the game.
- Messages are JSON, one per WebSocket message, defined in `@scout/core` (`AgentMessage`) with a
  JSON Schema in `packages/core/schema/agent-message.schema.json` for agents in other languages:
  - `hello { agent: "scout-agent", version, sources }`: first message on each connection.
    `sources` lists the games the agent watches (`"arena"`, `"mtgo"`); one agent watches both
    (ADR 0007). Until 2026-12-18 it was `hello { agent: "arena" | "mtgo", version }`.
  - `match_started { source, gameId, at }` and `match_ended { ... }`.
  - `card_seen` (`CardSeenEvent`), one per distinct card name.
- **`gameId` is the whole match** (Arena `matchId`, MTGO match GUID), not one game: in a Bo3
  the opponent plays the same deck (sideboard aside), so cards from game 1 keep counting.
- On connect the agent sends `hello` plus the **match in progress** (`match_started` and every
  `card_seen` so far), so a page opened or reloaded mid-match catches up.
- The web app connects to `ws://127.0.0.1:47800` (`?agent=<port>` to change), retries every
  5 s while no agent runs, and treats a `match_started` for the match it already shows as a
  no-op. `match_started.source` says which game the match comes from ("Live: MTGO match").
  Manual input keeps working alongside.

## Consequences

- No pairing, accounts or cloud. One machine, one agent. When Arena and MTGO both start a
  match, the newest one wins.
- Browsers treat `ws://127.0.0.1` as a secure context, so the https Pages site may connect.
  Chrome can ask the user to allow local-network access first; `pnpm dev` (localhost) never
  needs it.
- A match that ends while the web app is closed is not replayed: only the current match is kept.
