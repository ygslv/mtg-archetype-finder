import { detectArchetype } from "../archetypes/detect.js";
import { loadFormatRules } from "../archetypes/rules.js";
import type { FormatConfig } from "../formats.js";
import { loadDecklists, type Decklist, type DateWindow } from "../sources/decklists.js";
import { FORMAT_DATA_ROOT } from "../sources/format-data.js";
import { readCardDatabase } from "../sources/scryfall.js";
import { readSources, type Sources } from "../sources/sources-file.js";
import { createCardCatalog, type CardCatalog } from "./build-meta.js";

/** A decklist with its archetype and canonical main-deck card names. */
export type PreparedDeck = {
  deck: Decklist;
  archetype: string;
  color: string;
  main: Map<string, number>;
};

export type Prepared = {
  window: DateWindow;
  sources: Sources;
  catalog: CardCatalog;
  labelled: PreparedDeck[];
  unlabelled: Decklist[];
  /** Decks where several rules matched (solved by "prefer simpler"). */
  conflicts: { deck: Decklist; names: string[] }[];
  /** Labelled by a fallback ("pile") rather than a specific archetype. */
  fallbackCount: number;
};

/** Load the window's decklists from .cache/, label them and canonicalise card names. */
export async function prepareDecks(
  format: FormatConfig,
  options: { days: number; to?: string },
): Promise<Prepared> {
  const sources = await readSources();
  const rules = await loadFormatRules(FORMAT_DATA_ROOT, format.formatDataName);
  const catalog = createCardCatalog((await readCardDatabase()).cards);
  const { window, decks } = await loadDecklists(format, options);

  const labelled: PreparedDeck[] = [];
  const unlabelled: Decklist[] = [];
  const conflicts: Prepared["conflicts"] = [];
  let fallbackCount = 0;

  for (const deck of decks) {
    // Rules use the names as the source writes them, so match before canonicalising.
    const result = detectArchetype(deck, rules);
    if (result.conflicts.length > 0) conflicts.push({ deck, names: result.conflicts });
    const match = result.matches[0];
    if (!match) {
      unlabelled.push(deck);
      continue;
    }
    if (match.archetype.kind === "fallback") fallbackCount++;
    const main = new Map<string, number>();
    for (const [name, count] of deck.main) {
      const canonical = catalog.canonical(name);
      main.set(canonical, (main.get(canonical) ?? 0) + count);
    }
    labelled.push({ deck, archetype: match.name, color: result.color, main });
  }

  return { window, sources, catalog, labelled, unlabelled, conflicts, fallbackCount };
}
