/**
 * Reads the sentences of MTGO's game log and mtgo.log lines. Pure: no I/O, no clock.
 *
 * Game log sentences start with `@P` (sometimes twice). Cards are marked up as
 * `@[Card Name@:catalogId,objectId:@]`; other escapes (`@@`, `@-`, `{R}`) are left alone.
 *
 * We only take cards that are surely the opponent's (we never attribute a card that may be
 * ours): what they cast, play, discard, reveal..., their attackers, and the source of what they
 * do ("... with [C]"). Targets, blocks and everything said about us are ignored. Shapes measured
 * on the owner's logs (18 Pauper matches), see docs/adr/0007-mtgo-live-tracking.md.
 */

export type SeenCard = { name: string; zone?: string };

export type ParsedSentence = {
  /** The sentence without `@P`, cards replaced by `[C0]`, `[C1]`..., reminder text removed. */
  text: string;
  /** Card names, by placeholder number. */
  cards: string[];
};

const CARD_MARKUP = /@\[(.+?)@:[^@]*:@\]/g;
const PLACEHOLDER = /\[C(\d+)\]/g;

/** Replace card markup by placeholders and drop reminder text in `( ... )`. */
export function parseCardMarkup(sentence: string): ParsedSentence {
  const cards: string[] = [];
  let text = sentence.replace(/^(?:@P)+/, "").replace(CARD_MARKUP, (_match, name: string) => {
    cards.push(name);
    return `[C${cards.length - 1}]`;
  });
  // Reminder text can hold parentheses of its own: remove the innermost ones until none remain.
  for (let previous = ""; previous !== text;) {
    previous = text;
    text = text.replace(/\s*\([^()]*\)/g, "");
  }
  return { text: text.replace(/\s+/g, " ").trim(), cards };
}

function cardsIn(fragment: string, cards: readonly string[]): string[] {
  return [...fragment.matchAll(PLACEHOLDER)].map((match) => cards[Number(match[1])]!);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Verbs whose first card is the opponent's when they are the subject, and where it goes. */
const SUBJECT_VERBS: [RegExp, string | undefined][] = [
  [/^casts\b/, "stack"],
  [/^plays\b/, "battlefield"],
  [/^discards\b/, "graveyard"],
  [/^cycles\b/, "graveyard"],
  [/^reveals\b/, "revealed"],
  [/^sacrifices\b/, "graveyard"],
  [/^activates an ability of\b/, "battlefield"],
  [/^puts a triggered ability from\b/, undefined],
  [/^removes\b.* from \[C\d+\]/, "battlefield"],
  [/^chooses\b/, undefined],
];

const at = (name: string, zone?: string): SeenCard => (zone ? { name, zone } : { name });

/**
 * The opponent's cards in one game log sentence. `me` and `opponent` are the players' names
 * as the log writes them (from the "rolled a" lines).
 */
export function opponentCards(sentence: string, me: string, opponent: string): SeenCard[] {
  const { text, cards } = parseCardMarkup(sentence);

  // Our attackers are shown as "OPP is being attacked by"; theirs as "ME is being attacked by".
  const attacked = new RegExp(`^${escape(me)} is being attacked by (.*)$`).exec(text);
  if (attacked) return cardsIn(attacked[1]!, cards).map((name) => at(name, "battlefield"));

  const possessive = new RegExp(`^${escape(opponent)}'s \\[C(\\d+)\\]`).exec(text);
  if (possessive) return [at(cards[Number(possessive[1])]!, "battlefield")];

  if (!text.startsWith(`${opponent} `)) return [];
  const rest = text.slice(opponent.length + 1);
  const found: SeenCard[] = [];

  // "reveals their hand to [C]'s ability, containing ...": the source is ours, the hand theirs.
  const hand = /^reveals their hand to .*?, containing (.*)$/.exec(rest);
  if (hand) return cardsIn(hand[1]!, cards).map((name) => at(name, "revealed"));

  // "reveals 4 cards with [C]: [C], [C]..." and "mills [C] and [C].": every card is theirs.
  const revealedCards = /^reveals \w+ cards with (.*)$/.exec(rest);
  if (revealedCards) return cardsIn(revealedCards[1]!, cards).map((name) => at(name, "revealed"));
  if (/^mills\b/.test(rest)) return cardsIn(rest, cards).map((name) => at(name, "graveyard"));

  for (const [verb, zone] of SUBJECT_VERBS) {
    if (!verb.test(rest)) continue;
    const [first] = cardsIn(rest, cards);
    if (first !== undefined) found.push(at(first, zone));
    break;
  }

  // The source of what they do: "... with [C].", "... with [C]'s ability." (MTGO sometimes
  // writes "with with"). Also "counters [C] with Triggered Ability from Spellstutter Sprite."
  const source = /\bwith (?:with )?\[C(\d+)\](?:'s ability)?\.?$/.exec(rest);
  if (source) found.push(at(cards[Number(source[1])]!));
  const trigger = /\bwith Triggered Ability from ([^[\]]+?)\.?$/.exec(rest);
  if (trigger) found.push(at(trigger[1]!));

  return found.filter((card, i) => found.findIndex((other) => other.name === card.name) === i);
}

/** The players of a game, from its "Alice rolled a 5." lines, in order. */
export function players(sentences: Iterable<string>): string[] {
  const found: string[] = [];
  for (const sentence of sentences) {
    const name = rolledBy(sentence);
    if (name !== undefined && !found.includes(name)) found.push(name);
  }
  return found;
}

/** "Alice rolled a 5." -> "Alice". Every game starts with these lines. */
export function rolledBy(sentence: string): string | undefined {
  return /^(?:@P)+(.+) rolled a \d+\.$/.exec(sentence)?.[1];
}

/** "Turn 3: Alice" -> 3. */
export function turnNumber(sentence: string): number | undefined {
  const match = /^(?:@P)+Turn (\d+): /.exec(sentence);
  return match ? Number(match[1]) : undefined;
}

/**
 * Long card lists are cut into several records: "[C], [C], ..., " then "@P[C], [C], and [C].".
 * Joins them, so each sentence comes out whole. Holds a cut sentence until the next record.
 */
export function createSentenceJoiner() {
  let held: string | undefined;
  return {
    push(record: string): string[] {
      const out: string[] = [];
      let sentence = record;
      if (held !== undefined) {
        if (/^@P@\[/.test(record)) sentence = held + record.slice(2);
        else out.push(held);
        held = undefined;
      }
      if (/(?:, | and )$/.test(sentence)) held = sentence;
      else out.push(sentence);
      return out;
    },
    /** A sentence still waiting for its end (the file has ended). */
    flush(): string[] {
      const out = held === undefined ? [] : [held];
      held = undefined;
      return out;
    },
  };
}

export type MtgoLogEvent =
  | { type: "user"; name: string }
  | { type: "match_state"; matchId: string; from: string; to: string };

/**
 * One mtgo.log line (`HH:MM:SS [INF] (Category|Event) text`): who logged in, and match state
 * changes. The log lists the state of every match the client knows of, not only ours.
 */
export function parseMtgoLogLine(line: string): MtgoLogEvent | undefined {
  const user =
    /\((?:Login\|MtGO Login (?:Last )?Success)\) Username: (\S+)/.exec(line) ??
    /\(UI\|Login Executed\) Username=(\S+)/.exec(line);
  if (user) return { type: "user", name: user[1]! };
  const state =
    /\(Game Management\|Match State Changed for ([0-9a-f-]+) from (\w+) to (\w+)\)/i.exec(line);
  if (state) return { type: "match_state", matchId: state[1]!, from: state[2]!, to: state[3]! };
  return undefined;
}
