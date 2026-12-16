import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { searchCards, type SearchIndex } from "../search";

type Props = {
  index: SearchIndex;
  seen: readonly string[];
  /** Resolve typed text to a meta card name, if it is one. */
  resolve: (name: string) => string | undefined;
  onAdd: (card: string) => void;
};

type Option = { card: string; known: boolean };

/** Accessible combobox: type, then Enter / arrow keys / tap to add a card. */
export function CardInput({ index, seen, resolve, onAdd }: Props) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  const options = useMemo<Option[]>(() => {
    const text = query.trim();
    if (!text) return [];
    const matches = searchCards(index, text, new Set(seen)).map((card) => ({ card, known: true }));
    const exact = resolve(text);
    // Allow cards that are not in the meta: they show up as "not in the meta".
    if (matches.length === 0 && !exact) return [{ card: text, known: false }];
    return matches;
  }, [index, query, resolve, seen]);

  const open = options.length > 0;
  const activeIndex = Math.min(active, options.length - 1);

  function choose(option: Option | undefined) {
    if (!option) return;
    onAdd(option.card);
    setQuery("");
    setActive(0);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && open) {
      event.preventDefault();
      setActive((activeIndex + 1) % options.length);
    } else if (event.key === "ArrowUp" && open) {
      event.preventDefault();
      setActive((activeIndex - 1 + options.length) % options.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(options[activeIndex]);
    } else if (event.key === "Escape") {
      setQuery("");
    }
  }

  const optionId = (i: number) => `${listId}-${i}`;

  return (
    <div className="card-input">
      {open && (
        <ul id={listId} role="listbox" aria-label="Matching cards" className="suggestions">
          {options.map((option, i) => (
            <li
              key={option.card}
              id={optionId(i)}
              role="option"
              aria-selected={i === activeIndex}
              className={option.known ? "suggestion" : "suggestion suggestion--unknown"}
              onMouseDown={(event) => event.preventDefault()} // Keep focus (and the keyboard) in the input.
              onClick={() => choose(option)}
              onMouseEnter={() => setActive(i)}
            >
              {option.known ? option.card : `Add “${option.card}” (not in the meta)`}
            </li>
          ))}
        </ul>
      )}
      <input
        type="text"
        role="combobox"
        aria-label="Add a card your opponent played"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? optionId(activeIndex) : undefined}
        placeholder="Opponent's card…"
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="done"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
