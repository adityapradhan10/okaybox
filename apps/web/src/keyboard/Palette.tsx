// The command palette: a text field filtering every live action, as an ARIA
// combobox. ↑/↓ move, Enter runs, Esc closes (through the registry). The
// filter picker is the same list, of filters.
import { rank } from "@okaybox/shared";
import { useState, type KeyboardEvent } from "react";

import type { Action } from "./dispatch.ts";
import styles from "./Keyboard.module.css";
import { Kbd } from "../ui/Kbd.tsx";
import { TextInput } from "../ui/TextInput.tsx";

/** What the list holds, in its field, its label and its empty state. */
export interface Words {
  search: string;
  placeholder: string;
  list: string;
  empty: string;
}

const ACTIONS: Words = {
  search: "Search actions",
  placeholder: "Type an action…",
  list: "Actions",
  empty: "No action matches.",
};

interface Props {
  actions: readonly Action[];
  onRun(action: Action): void;
  words?: Words;
}

const optionId = (action: Action) => `palette-${action.id}`;

function Option({
  action,
  active,
  onHover,
  onRun,
}: {
  action: Action;
  active: boolean;
  onHover(): void;
  onRun(): void;
}) {
  return (
    <li
      id={optionId(action)}
      role="option"
      aria-selected={active}
      className={styles.option}
      onMouseMove={onHover}
      onClick={onRun}
    >
      <span>{action.title}</span>
      <Kbd binding={action.keys?.[0]} />
    </li>
  );
}

export function Palette({ actions, onRun, words = ACTIONS }: Props) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const items = rank(actions, query, (action) => action.title);
  const active = items[Math.min(index, items.length - 1)];

  const onKeyDown = (event: KeyboardEvent) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (move !== undefined && items.length > 0) {
      event.preventDefault();
      setIndex((Math.min(index, items.length - 1) + move + items.length) % items.length);
    } else if (event.key === "Enter" && active) {
      event.preventDefault();
      onRun(active);
    }
  };

  return (
    <div className={styles.palette}>
      <TextInput
        className={styles.query}
        icon="search"
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={active ? optionId(active) : undefined}
        aria-label={words.search}
        placeholder={words.placeholder}
        value={query}
        autoFocus
        onChange={(event) => {
          setQuery(event.target.value);
          setIndex(0);
        }}
        onKeyDown={(event) => {
          // Enter and the arrows belong to the input method while it's composing.
          if (!event.nativeEvent.isComposing) onKeyDown(event);
        }}
      />
      <ul id="palette-list" role="listbox" aria-label={words.list} className={styles.list}>
        {items.map((action, i) => (
          <Option
            key={action.id}
            action={action}
            active={action === active}
            onHover={() => setIndex(i)}
            onRun={() => onRun(action)}
          />
        ))}
      </ul>
      {items.length === 0 ? <p className={styles.empty}>{words.empty}</p> : null}
    </div>
  );
}
