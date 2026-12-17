# 7. MTGO: live tracking from its own files

- Status: accepted
- Date: 2026-12-18

## Context

PLAN.md had Phase 4 as a C# companion on [MTGOSDK](https://github.com/videre-project/MTGOSDK)
(Apache-2.0), which reads the game state out of the running MTGO client. CLAUDE.md asks to check
the terms before showing anything during a live game.

What we found (2026-12-16), in the [MTGO EULA](https://www.mtgo.com/en/mtgo/eula):

- §14 lets Daybreak scan for programs that intercept, mine or otherwise collect information
  from the game.
- §12.1 lists forbidden uses; (b), (c) and (h) are the ones that matter here, and (c) forbids
  adding components to the game.
- §3.3(a)(iii) forbids using information "not normally available to players".
- MTGOSDK works by injecting ClrMD into the MTGO process and reading its memory.
- MTGO's own `mtgo.log` has a "Bot Detection" section that flags unrecognized assemblies loaded
  in its process. The owner's log already lists some of MTGO's own assemblies there.
- [ManaLab](https://manalab.es/magic-online/) says it reads only `mtgo.log` and
  `Match_GameLog_*.dat`, never memory.
- `BigPeet/mtgo_utils` reads the game logs too, but is GPL-3.0: nothing copied from it, neither
  code nor test data.

## Decision

Read the files MTGO writes for itself, nothing else. No MTGOSDK, no C#, no .NET. One Node agent
(`apps/agent`) watches Arena and MTGO.

**`Match_GameLog_<matchGuid>.dat`**, one per match (all games of a Bo3), in every version folder
`%LOCALAPPDATA%\Apps\2.0\Data\<x>\<y>\mtgo..tion_<hash>\Data\AppFiles\<hash>\`:

- .NET `BinaryWriter` output: `01 00`, the match GUID, `04 00`, the GUID again, then records of
  Int64 local DateTime ticks, one byte (always 0 in 2981 measured records) and a
  7-bit-length-prefixed UTF-8 string.
- MTGO creates the file when the match starts and appends during the match. A partial record at
  the end waits for more bytes; unreadable bytes are skipped until a record starts again.
- Sentences start with `@P`, sometimes twice; a few records do not (`Match Tied 1-1`). Cards are
  `@[Card Name@:catalogId,objectId:@]`. Lists longer than 10 cards continue in the next record.
- The match in progress is the game log written to last, by modified time: an MTGO update copies
  the old game logs into the new version folder with a fresh creation time.

**Whose card it is.** Never attribute a card that may be ours. The players come from the
"rolled a" lines. We take, with the opponent as subject: what they cast, play, discard, cycle,
reveal, sacrifice or mill, activate or trigger, `removes ... from [C]`, `chooses ... for [C]`;
`Opponent's [C]`; the source in `... with [C]` / `with [C]'s ability` (MTGO sometimes writes
"with with"); the cards revealed from their library; their hand revealed to our card (the hand,
not our card); attackers in `Me is being attacked by ...`. Never targets, blocks, our sentences
or unowned events (transforms, plotted). Reminder text in `( ... )` is removed first.

**`mtgo.log`** (`%LOCALAPPDATA%\Apps\2.0\<x>\<y>\mtgo..tion_<hash>\Logs\`, the newest one):

- The local player: `(Login|MtGO Login Last Success) Username: <name>` and similar lines.
  Without it, the player found in the most game logs. `--user` overrides both.
- `(Game Management|Match State Changed for <guid> from X to Y)`: the client logs the states of
  every match it knows (402 completed lines against 18 own matches), so only the GUID of the
  game log we follow counts. Its `...CompletedState` / `...ClosedState` ends the match.

**Event scope** (the owner's decision): live tracking is fine for casual play, leagues and
Challenges. The agent and the web app warn against using it in official Arena events and in MTGO
Showcase Challenges, Qualifiers and the MOCS. We only use cards the opponent has already shown,
which every player at the table saw (§3.3(a)(iii)).

**What we never do:** read or inject into MTGO's memory, load anything into its process, touch
its network traffic, automate play, or use hidden information. The agent never prints or sends
user names; the owner's MTGO files were read locally to learn the format and are never
committed (test fixtures are synthetic: Alice is me, Bob the opponent).

## Consequences

- Cards arrive when MTGO writes the sentence. The owner's files show the game log being created
  at match start and modified at its end; a real match has to confirm it is written during the
  game, not only at the end.
- The sentence patterns are English and were measured on 18 Pauper matches. New wordings are
  ignored (missed cards, never wrong ones) until we add them.
- MTGO can change its file format or folders in any update. The agent rescans the folders every
  30 s; a format change needs a code change.
- Daybreak may still treat any companion program as unauthorized. Reading files on disk is the
  least intrusive option, the same as ManaLab; users decide, and the README says so.
