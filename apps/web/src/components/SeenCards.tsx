type Props = {
  seen: readonly string[];
  unknown: readonly string[];
  formatLabel: string;
  canUndo: boolean;
  onRemove: (card: string) => void;
  onUndo: () => void;
  onReset: () => void;
};

export function SeenCards({
  seen,
  unknown,
  formatLabel,
  canUndo,
  onRemove,
  onUndo,
  onReset,
}: Props) {
  if (seen.length === 0 && !canUndo) return null;
  return (
    <section className="seen" aria-label="Cards seen this game">
      <div className="seen__actions">
        <h2 className="section-title">
          {seen.length === 0 ? "No cards yet" : `${seen.length} seen this game`}
        </h2>
        <button type="button" className="text-button" onClick={onUndo} disabled={!canUndo}>
          Undo
        </button>
        <button
          type="button"
          className="text-button"
          onClick={onReset}
          disabled={seen.length === 0}
        >
          New game
        </button>
      </div>
      {seen.length > 0 && (
        <ul className="chips">
          {seen.map((card) => {
            const isUnknown = unknown.includes(card);
            return (
              <li key={card} className={isUnknown ? "chip chip--unknown" : "chip"}>
                <span title={isUnknown ? `Not in the ${formatLabel} meta` : undefined}>{card}</span>
                <button type="button" aria-label={`Remove ${card}`} onClick={() => onRemove(card)}>
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {unknown.length > 0 && (
        <p className="note">
          Not in the {formatLabel} meta, so ignored: {unknown.join(", ")}.
        </p>
      )}
    </section>
  );
}
