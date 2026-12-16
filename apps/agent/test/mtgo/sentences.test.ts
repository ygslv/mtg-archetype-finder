import { describe, expect, it } from "vitest";
import {
  createSentenceJoiner,
  opponentCards,
  parseCardMarkup,
  parseMtgoLogLine,
  players,
  rolledBy,
  turnNumber,
} from "../../src/mtgo/sentences.js";
import { card } from "./game-log-writer.js";

// Alice is me, Bob is the opponent.
const cards = (sentence: string) => opponentCards(`@P${sentence}`, "Alice", "Bob");
const names = (sentence: string) => cards(sentence).map((seen) => seen.name);
const C = card;

describe("parseCardMarkup", () => {
  it("replaces cards by placeholders and drops reminder text", () => {
    expect(
      parseCardMarkup(
        `@PBob puts a triggered ability from ${C("Kor Skyfisher")} onto the stack (When this creature enters, return a permanent (or two) you control.) targeting ${C("Ash Barrens", 7, 8)}.`,
      ),
    ).toEqual({
      text: "Bob puts a triggered ability from [C0] onto the stack targeting [C1].",
      cards: ["Kor Skyfisher", "Ash Barrens"],
    });
  });
});

describe("opponentCards", () => {
  it.each([
    [`Bob casts ${C("Lightning Bolt")}.`, [{ name: "Lightning Bolt", zone: "stack" }]],
    [`Bob plays ${C("Mountain")}.`, [{ name: "Mountain", zone: "battlefield" }]],
    [`Bob discards ${C("Fireblast")}.`, [{ name: "Fireblast", zone: "graveyard" }]],
    [`Bob cycles ${C("Lórien Revealed")}.`, [{ name: "Lórien Revealed", zone: "graveyard" }]],
    [`Bob reveals ${C("Gurmag Angler")}.`, [{ name: "Gurmag Angler", zone: "revealed" }]],
    [`Bob sacrifices ${C("Chromatic Star")}.`, [{ name: "Chromatic Star", zone: "graveyard" }]],
    [
      `Bob activates an ability of ${C("Ash Barrens")} (Basic landcycling {1}).`,
      [{ name: "Ash Barrens", zone: "battlefield" }],
    ],
    [
      `Bob puts a triggered ability from ${C("Kiln Fiend")} onto the stack (Whenever you cast an instant or sorcery spell, this creature gets +3/+0 until end of turn.).`,
      [{ name: "Kiln Fiend" }],
    ],
    [
      `Bob puts a triggered ability from ${C("Weather the Storm")} onto the stack (Storm).`,
      [{ name: "Weather the Storm" }],
    ],
    [
      `Bob removes a depletion counter from ${C("Remote Isle")}.`,
      [{ name: "Remote Isle", zone: "battlefield" }],
    ],
    [`Bob chooses Discard for ${C("Cabal Therapy")}.`, [{ name: "Cabal Therapy" }]],
    [
      `Bob casts ${C("Ghostly Flicker")} with Flashback {2}{U} from the graveyard.`,
      [{ name: "Ghostly Flicker", zone: "stack" }],
    ],
    [`Bob casts ${C("Gush")} without paying its mana cost.`, [{ name: "Gush", zone: "stack" }]],
    [`Bob draws a card with ${C("Preordain")}.`, [{ name: "Preordain" }]],
    [`Bob draws two cards with ${C("Mulldrifter")}.`, [{ name: "Mulldrifter" }]],
  ])("takes the card in: %s", (sentence, expected) => {
    expect(cards(sentence)).toEqual(expected);
  });

  it("takes what they cast, not its target", () => {
    expect(names(`Bob casts ${C("Lightning Bolt")} targeting ${C("Kiln Fiend")}.`)).toEqual([
      "Lightning Bolt",
    ]);
    expect(
      names(`Bob casts ${C("Fiery Cannonade")} targeting ${C("Elves")} and ${C("Ninja")}.`),
    ).toEqual(["Fiery Cannonade"]);
  });

  it("takes only their card when they counter ours", () => {
    expect(names(`Bob counters ${C("Lightning Bolt")} with ${C("Counterspell")}.`)).toEqual([
      "Counterspell",
    ]);
    expect(
      names(`Bob counters ${C("Lightning Bolt")} with Triggered Ability from Spellstutter Sprite.`),
    ).toEqual(["Spellstutter Sprite"]);
  });

  it("counts attackers only when Alice is attacked", () => {
    expect(cards(`Alice is being attacked by ${C("Guttersnipe")} and ${C("Kiln Fiend")}`)).toEqual([
      { name: "Guttersnipe", zone: "battlefield" },
      { name: "Kiln Fiend", zone: "battlefield" },
    ]);
    expect(names(`Bob is being attacked by ${C("Llanowar Elves")}`)).toEqual([]);
  });

  it("takes the card in a possessive", () => {
    expect(cards(`Bob's ${C("Servo Exhibition")} creates a Servo Token.`)).toEqual([
      { name: "Servo Exhibition", zone: "battlefield" },
    ]);
    expect(names(`Alice's ${C("Bloodghast")} creates a Blood Token.`)).toEqual([]);
  });

  it("takes every card they mill or reveal from their library", () => {
    expect(names(`Bob mills ${C("Island")}, ${C("Gush")}, and ${C("Ponder")}.`)).toEqual([
      "Island",
      "Gush",
      "Ponder",
    ]);
    expect(
      names(
        `Bob reveals 2 cards with ${C("Augur of Bolas")}: ${C("Island")} and ${C("Brainstorm")}.`,
      ),
    ).toEqual(["Augur of Bolas", "Island", "Brainstorm"]);
  });

  it("takes the source of a 'with ... ability', but not the card it moved", () => {
    expect(
      names(
        `Bob returns ${C("Kiln Fiend")} to its owner's hand with ${C("Moon-Circuit Hacker")}'s ability.`,
      ),
    ).toEqual(["Moon-Circuit Hacker"]);
    expect(
      names(`Bob returns ${C("Kiln Fiend")} to its owner's hand with with ${C("Snap")}.`),
    ).toEqual(["Snap"]);
    expect(names(`Bob reveals ${C("Gurmag Angler")} with ${C("Dread Return")}.`)).toEqual([
      "Gurmag Angler",
      "Dread Return",
    ]);
  });

  it("takes their revealed hand, not the card of ours that made them reveal it", () => {
    expect(
      names(
        `Bob reveals their hand to ${C("Thoughtseize")}'s ability, containing ${C("Gush")} and ${C("Ponder")}.`,
      ),
    ).toEqual(["Gush", "Ponder"]);
  });

  it("takes nothing from Alice's sentences or from unowned events", () => {
    for (const sentence of [
      `Alice casts ${C("Lightning Bolt")} targeting ${C("Kiln Fiend")}.`,
      `Alice plays ${C("Mountain")}.`,
      `Alice reveals their hand to ${C("Duress")}, containing ${C("Fireblast")}.`,
      `Alice draws a card with ${C("Preordain")}.`,
      `Alice counters ${C("Gush")} with ${C("Counterspell")}.`,
      `${C("Kiln Fiend")} blocks ${C("Guttersnipe")}.`,
      `${C("Delver of Secrets")} transforms into ${C("Insectile Aberration")}.`,
      `Bob puts a +1/+1 counter on ${C("Guttersnipe")}.`,
      `Bob draws a card with The Monarch's Emblem.`,
      "Bob rolled a 3.",
    ]) {
      expect(names(sentence), sentence).toEqual([]);
    }
  });
});

describe("players, rolledBy and turnNumber", () => {
  it("finds the players from the 'rolled a' lines", () => {
    const game = ["@PAlice rolled a 5.", "@PBob rolled a 3.", "@P@PAlice joined the game."];
    expect(players(game)).toEqual(["Alice", "Bob"]);
    expect(rolledBy("@PBob rolled a 3.")).toBe("Bob");
    expect(rolledBy("@PBob rolls a 3 on a d6 with x.")).toBeUndefined();
  });

  it("reads turn numbers", () => {
    expect(turnNumber("@PTurn 7: Bob")).toBe(7);
    expect(turnNumber("@PBob casts x.")).toBeUndefined();
  });
});

describe("createSentenceJoiner", () => {
  it("joins card lists cut across records", () => {
    const joiner = createSentenceJoiner();
    const list = Array.from({ length: 10 }, (_, i) => C(`Card ${i}`)).join(", ");
    expect(joiner.push(`@PBob reveals 12 cards with ${C("Augur")}: ${list}, `)).toEqual([]);
    expect(joiner.push(`@P${C("Card 10")}, and ${C("Card 11")}.`)).toEqual([
      `@PBob reveals 12 cards with ${C("Augur")}: ${list}, ${C("Card 10")}, and ${C("Card 11")}.`,
    ]);
    expect(joiner.push("@PTurn 3: Bob")).toEqual(["@PTurn 3: Bob"]);
  });

  it("lets a held sentence go when the next record is not its end", () => {
    const joiner = createSentenceJoiner();
    expect(joiner.push(`@PBob mills ${C("A")}, `)).toEqual([]);
    expect(joiner.push("@PTurn 3: Bob")).toEqual([`@PBob mills ${C("A")}, `, "@PTurn 3: Bob"]);
    expect(joiner.push(`@PBob mills ${C("A")} and `)).toEqual([]);
    expect(joiner.flush()).toEqual([`@PBob mills ${C("A")} and `]);
  });
});

describe("parseMtgoLogLine", () => {
  it("reads who logged in", () => {
    for (const line of [
      "21:58:00 [INF] (Login|MtGO Login Last Success) Username: Alice",
      "21:58:00 [INF] (Login|MtGO Login Success) Username: Alice (123456)",
      "21:58:00 [INF] (UI|Login Executed) Username=Alice",
    ]) {
      expect(parseMtgoLogLine(line), line).toEqual({ type: "user", name: "Alice" });
    }
  });

  it("reads match state changes", () => {
    expect(
      parseMtgoLogLine(
        "23:09:07 [INF] (Game Management|Match State Changed for 0b5c7a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21 from MatchJoinedEventUnderwayState to MatchJoinedCompletedState) ",
      ),
    ).toEqual({
      type: "match_state",
      matchId: "0b5c7a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21",
      from: "MatchJoinedEventUnderwayState",
      to: "MatchJoinedCompletedState",
    });
  });

  it("ignores everything else", () => {
    expect(
      parseMtgoLogLine("21:58:01 [WRN] (Bot Detection|Possible bot code detected.) ..."),
    ).toBeUndefined();
  });
});
