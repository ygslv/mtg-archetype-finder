# 5. Arena: live tracking from Player.log

- Status: accepted
- Date: 2026-12-16

## Context

CLAUDE.md asks to check the Arena terms before showing anything during a live game. The Arena
agent reads `Player.log` while a match is running and the web app updates its guess live.

What we found (2026-12-16):

- No Wizards text names log readers or trackers, for or against.
- [Wizards Terms of Use](https://company.wizards.com/legal/terms), §2.2:
  - (iii)(d) forbids third-party programs or tools "not expressly authorized by Wizards". The
    clause is framed around unauthorized connections to the games.
  - (v) forbids unauthorized software that gives "an advantage over other players".
  - (i) forbids unauthorized software that "accesses, collects, reads" game data (data mining).
  - (vii) forbids software that interferes with the games.
- The [Code of Conduct](https://company.wizards.com/legal/code-conduct) lists hacking or
  modding the client and cheating.
- Arena has a setting, "Detailed Logs (Plugin Support)", that writes the game messages to the
  log so plugins can read them. A
  [2021 patch note](https://magic.wizards.com/en/news/mtg-arena/mtg-arena-announcements-july-21-2021)
  fixed missing log messages so that "third-party trackers" work again. Widely used trackers
  (17Lands, Untapped.gg, Arena Tutor) read this log live.
- The [Digital Tournament Rules](https://blogs.magicjudges.org/rules/dtr/) allow written notes
  (2.10); outside assistance (5.6) is about people. The
  [Arena Open terms](https://magic.wizards.com/en/news/mtg-arena/arena-open-terms-and-conditions)
  forbid modifying the client and cheating, and say nothing specific about trackers.

## Decision

The owner chose live updates, like common trackers, within these limits:

- **Read only the log** that Arena writes for plugins. Never touch the client, its memory or
  its network traffic. Never automate play.
- **Only revealed cards**: objects the opponent owns that are public in the game state. Nothing
  hidden (their hand or library) is used; the log does not contain it anyway, since its
  messages are addressed to the local player only.
- The suggestions (archetype, likely cards) come from public tournament decklists, which is the
  same as reading a metagame site during a game.
- **Not for official events.** The app says so while the agent is connected, and so does the
  agent when it starts: no Arena Opens, Qualifiers or Championships.
- Local only: the agent listens on 127.0.0.1 and sends nothing elsewhere (ADR 0006).

## Consequences

- There is some risk: Wizards may call any tool "not expressly authorized" (§2.2(iii)(d), (v))
  and enforcement is at its discretion. Users decide; the README states it.
- If Wizards publishes a tracker policy, revisit this ADR. The MTGO agent (Phase 4) needs its
  own check of the Daybreak terms.
