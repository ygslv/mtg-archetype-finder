import { createCardIndex, createClassifier, type FormatMeta } from "@scout/core";
import { useMemo, useState } from "react";
import { CardInput } from "./components/CardInput";
import { Expect } from "./components/Expect";
import { Footer } from "./components/Footer";
import { Results } from "./components/Results";
import { SeenCards } from "./components/SeenCards";
import { DEFAULT_FORMAT, findFormat, FORMATS } from "./formats";
import { createSearchIndex } from "./search";
import { useGame } from "./useGame";
import { useMeta } from "./useMeta";

const FORMAT_KEY = "scout:format";

function Scout({
  meta,
  formatId,
  formatLabel,
}: {
  meta: FormatMeta;
  formatId: string;
  formatLabel: string;
}) {
  const game = useGame(formatId);
  const classifier = useMemo(() => createClassifier(meta), [meta]);
  const cardIndex = useMemo(() => createCardIndex(meta), [meta]);
  const searchIndex = useMemo(() => createSearchIndex(meta), [meta]);
  const colors = useMemo(() => new Map(meta.archetypes.map((a) => [a.name, a.colors])), [meta]);
  const result = useMemo(() => classifier.classify(game.seen), [classifier, game.seen]);
  const hasEvidence = result.seen.length > result.unknownCards.length;

  return (
    <>
      <main className="content">
        <Results result={result} colorsOf={(name) => colors.get(name)} isPrior={!hasEvidence} />
        {!hasEvidence && <p className="hint">Add the first card your opponent plays.</p>}
        <SeenCards
          seen={game.seen}
          unknown={result.unknownCards}
          formatLabel={formatLabel}
          canUndo={game.canUndo}
          onRemove={game.remove}
          onUndo={game.undo}
          onReset={game.reset}
        />
        {hasEvidence && <Expect cards={result.expect} onAdd={game.add} />}
        <Footer meta={meta} formatLabel={formatLabel} />
      </main>
      <div className="dock">
        <CardInput
          index={searchIndex}
          seen={game.seen}
          resolve={cardIndex.resolve}
          onAdd={game.add}
        />
      </div>
    </>
  );
}

export function App() {
  const [formatId, setFormatId] = useState(
    () => localStorage.getItem(FORMAT_KEY) ?? DEFAULT_FORMAT,
  );
  const format = findFormat(formatId);
  const state = useMeta(format.metaUrl);

  return (
    <div className="app">
      <header className="header">
        <h1 className="brand">Archetype Scout</h1>
        <label className="format">
          <span className="visually-hidden">Format</span>
          <select
            value={format.id}
            onChange={(event) => {
              setFormatId(event.target.value);
              localStorage.setItem(FORMAT_KEY, event.target.value);
            }}
          >
            {FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
      </header>
      {state.status === "loading" && <p className="status">Loading the {format.label} meta…</p>}
      {state.status === "error" && (
        <p className="status status--error" role="alert">
          Could not load the {format.label} meta ({state.message}). Check your connection and
          reload.
        </p>
      )}
      {state.status === "ready" && (
        <Scout key={format.id} meta={state.meta} formatId={format.id} formatLabel={format.label} />
      )}
    </div>
  );
}
