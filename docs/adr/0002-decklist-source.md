# 2. Decklist source: Jiliac/MTGODecklistCache (MTGO Pauper)

- Status: accepted
- Date: 2026-12-16

## Context

The plan named `Badaro/MTGODecklistCache` as the decklist source. That repository was archived on
2025-06-10 (its mtgo.com scraper broke), so it has no recent tournaments. A 30-day window for
2026 needs a maintained source.

`Jiliac/MTGODecklistCache` is a fork kept up to date by Jiliac, who also maintains the Pauper
archetype rules in `Badaro/MTGOFormatData`. It uses the same `CacheItem` JSON. Pauper data lives
in `Tournaments/mtgo.com_limited_data/YYYY/MM/DD/pauper-*.json`: daily Pauper Challenges
(16 or 32 decks, with standings) and Pauper Leagues (5-0 lists only). That is about 800–900
60-card lists per 30 days.

Neither repository has a license file.

## Decision

- Use `Jiliac/MTGODecklistCache`, **MTGO Pauper events only** for v1 (Challenges + Leagues).
  Melee, CardsRealm and other sources may come later.
- Fetch with a shallow, blobless, sparse git clone into the gitignored `.cache/` folder, with a
  non-cone pattern that downloads only `pauper-*.json` files. A `--ref` option pins the commit;
  the resolved SHA is recorded in `meta/<format>.json` (`sources.decklists`).
- **Never commit raw decklists.** Only aggregate statistics (`meta/<format>.json`: archetype
  meta share, card presence, average copies) are committed.

## Consequences

- League lists are 5-0 decks only, so the data leans towards winning lists. That is acceptable
  for guessing what an opponent is likely to play.
- If the fork stops updating, the build still works on the last snapshot; switching sources means
  changing only `packages/data/src/sources/decklists.ts`.
