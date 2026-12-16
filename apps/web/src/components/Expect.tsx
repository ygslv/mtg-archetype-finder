import type { ExpectedCard } from "@scout/core";
import { percent } from "../percent";

type Props = { cards: readonly ExpectedCard[]; onAdd: (card: string) => void };

/** Cards the opponent probably has; tapping one marks it as seen. */
export function Expect({ cards, onAdd }: Props) {
  if (cards.length === 0) return null;
  return (
    <section className="expect" aria-labelledby="expect-title">
      <h2 id="expect-title" className="section-title">
        Likely in their deck
      </h2>
      <ul className="expect__list">
        {cards.map(({ card, probability }) => (
          <li key={card}>
            <button
              type="button"
              className="expect__card"
              aria-label={`Mark ${card} as seen`}
              onClick={() => onAdd(card)}
            >
              <span>{card}</span>
              <span className="expect__value">{percent(probability)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="note">Tap a card when it shows up.</p>
    </section>
  );
}
