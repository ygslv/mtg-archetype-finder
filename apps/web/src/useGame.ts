import { useCallback, useEffect, useState } from "react";

const MAX_HISTORY = 50;

/** One game: the opponent's cards, and the agent's match id when an agent started it. */
type Snapshot = { seen: string[]; gameId?: string };

type GameState = Snapshot & {
  /** Earlier snapshots, for Undo (also undoes "New game"). */
  history: Snapshot[];
};

export type Game = {
  seen: readonly string[];
  add: (card: string) => void;
  remove: (card: string) => void;
  undo: () => void;
  canUndo: boolean;
  reset: () => void;
  /** An agent saw a match start: a new game unless it is the one already shown. */
  startMatch: (gameId: string) => void;
};

const storageKey = (format: string) => `scout:game:${format}`;

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((card) => typeof card === "string");

function load(format: string): GameState {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(format)) ?? "[]");
    if (isStringArray(saved)) return { seen: saved, history: [] }; // Phase 2 format.
    if (typeof saved === "object" && saved !== null && "seen" in saved) {
      const { seen, gameId } = saved as { seen: unknown; gameId?: unknown };
      if (isStringArray(seen)) {
        return { seen, ...(typeof gameId === "string" ? { gameId } : {}), history: [] };
      }
    }
  } catch {
    // Unreadable storage: start a new game.
  }
  return { seen: [], history: [] };
}

const snapshot = ({ seen, gameId }: GameState): Snapshot => ({
  seen,
  ...(gameId === undefined ? {} : { gameId }),
});

/** The opponent's cards seen this game, saved per format so a reload keeps the game. */
export function useGame(format: string): Game {
  const [state, setState] = useState<GameState>(() => load(format));
  const [loadedFormat, setLoadedFormat] = useState(format);

  // Switching formats loads that format's game (state adjusted during render, per React docs).
  if (loadedFormat !== format) {
    setLoadedFormat(format);
    setState(load(format));
  }

  useEffect(() => {
    localStorage.setItem(storageKey(format), JSON.stringify(snapshot(state)));
  }, [format, state]);

  const change = useCallback((next: (current: Snapshot) => Snapshot) => {
    setState((current) => {
      const updated = next(snapshot(current));
      if (updated.seen === current.seen && updated.gameId === current.gameId) return current;
      return {
        ...updated,
        history: [...current.history, snapshot(current)].slice(-MAX_HISTORY),
      };
    });
  }, []);

  const withSeen = (current: Snapshot, seen: string[]): Snapshot => ({ ...current, seen });

  return {
    seen: state.seen,
    add: useCallback(
      (card: string) =>
        change((current) =>
          current.seen.includes(card) ? current : withSeen(current, [...current.seen, card]),
        ),
      [change],
    ),
    remove: useCallback(
      (card: string) =>
        change((current) =>
          current.seen.includes(card)
            ? withSeen(
                current,
                current.seen.filter((c) => c !== card),
              )
            : current,
        ),
      [change],
    ),
    reset: useCallback(
      () => change((current) => (current.seen.length === 0 ? current : { seen: [] })),
      [change],
    ),
    startMatch: useCallback(
      (gameId: string) =>
        change((current) => (current.gameId === gameId ? current : { seen: [], gameId })),
      [change],
    ),
    undo: useCallback(
      () =>
        setState(({ history, ...current }) => {
          const previous = history.at(-1);
          return previous
            ? { ...previous, history: history.slice(0, -1) }
            : { ...current, history };
        }),
      [],
    ),
    canUndo: state.history.length > 0,
  };
}
