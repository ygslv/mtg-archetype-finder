import { useCallback, useEffect, useState } from "react";

const MAX_HISTORY = 50;

type GameState = {
  /** Cards seen this game, in the order they were added. */
  seen: string[];
  /** Earlier versions of `seen`, for Undo (also undoes "New game"). */
  history: string[][];
};

export type Game = {
  seen: readonly string[];
  add: (card: string) => void;
  remove: (card: string) => void;
  undo: () => void;
  canUndo: boolean;
  reset: () => void;
};

const storageKey = (format: string) => `scout:game:${format}`;

function load(format: string): GameState {
  try {
    const seen: unknown = JSON.parse(localStorage.getItem(storageKey(format)) ?? "[]");
    if (Array.isArray(seen) && seen.every((card) => typeof card === "string")) {
      return { seen, history: [] };
    }
  } catch {
    // Unreadable storage: start a new game.
  }
  return { seen: [], history: [] };
}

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
    localStorage.setItem(storageKey(format), JSON.stringify(state.seen));
  }, [format, state.seen]);

  const change = useCallback((next: (seen: string[]) => string[]) => {
    setState(({ seen, history }) => {
      const updated = next(seen);
      if (updated === seen) return { seen, history };
      return { seen: updated, history: [...history, seen].slice(-MAX_HISTORY) };
    });
  }, []);

  return {
    seen: state.seen,
    add: useCallback(
      (card: string) => change((seen) => (seen.includes(card) ? seen : [...seen, card])),
      [change],
    ),
    remove: useCallback(
      (card: string) =>
        change((seen) => (seen.includes(card) ? seen.filter((c) => c !== card) : seen)),
      [change],
    ),
    reset: useCallback(() => change((seen) => (seen.length === 0 ? seen : [])), [change]),
    undo: useCallback(
      () =>
        setState(({ seen, history }) => {
          const previous = history.at(-1);
          return previous ? { seen: previous, history: history.slice(0, -1) } : { seen, history };
        }),
      [],
    ),
    canUndo: state.history.length > 0,
  };
}
