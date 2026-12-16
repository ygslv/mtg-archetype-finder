import type { CardEvidence, Classification } from "@scout/core";
import { useState, type CSSProperties } from "react";
import { manaGradient } from "../mana";
import { percent } from "../percent";

type Props = {
  result: Classification;
  colorsOf: (archetype: string) => string | undefined;
  /** No cards seen yet: the bars are just the meta shares. */
  isPrior: boolean;
};

function strength(llr: number): string {
  if (llr >= 3) return "strong sign";
  if (llr >= 1) return "sign";
  if (llr > -1) return "weak";
  return "points away";
}

function Evidence({
  archetype,
  evidence,
}: {
  archetype: string;
  evidence: readonly CardEvidence[];
}) {
  if (evidence.length === 0) return null;
  return (
    <div className="why">
      <h3 className="why__title">
        Why {archetype} <span className="why__hint">(tap another archetype to compare)</span>
      </h3>
      <ul>
        {evidence.map(({ card, llr }) => (
          <li key={card} className={llr <= -1 ? "why__item why__item--against" : "why__item"}>
            <span>{card}</span>
            <span className="why__strength">{strength(llr)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Results({ result, colorsOf, isPrior }: Props) {
  const [picked, setPicked] = useState<string>();
  const selected = result.ranked.find((r) => r.name === picked) ?? result.ranked[0];

  return (
    <section className="results" aria-label="Likely archetypes" aria-live="polite">
      {isPrior && <h2 className="section-title">Most played this month</h2>}
      <ol className="ranking">
        {result.ranked.map((archetype, i) => {
          const style = {
            "--share": archetype.probability,
            "--bar": manaGradient(colorsOf(archetype.name)),
          } as CSSProperties;
          const isSelected = !isPrior && archetype === selected;
          return (
            <li key={archetype.name} className={i === 0 ? "rank rank--top" : "rank"} style={style}>
              <button
                type="button"
                className="rank__button"
                aria-expanded={isPrior ? undefined : isSelected}
                disabled={isPrior}
                onClick={() => setPicked(archetype.name)}
              >
                <span className="rank__name">{archetype.name}</span>
                <span className="rank__value">{percent(archetype.probability)}</span>
                <span className="rank__bar" aria-hidden="true" />
              </button>
            </li>
          );
        })}
        <li className="rank rank--other" style={{ "--share": result.other } as CSSProperties}>
          <div className="rank__button">
            <span className="rank__name">Other</span>
            <span className="rank__value">{percent(result.other)}</span>
            <span className="rank__bar" aria-hidden="true" />
          </div>
        </li>
      </ol>
      {!isPrior && selected && <Evidence archetype={selected.name} evidence={selected.evidence} />}
    </section>
  );
}
