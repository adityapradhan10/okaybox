// One choice shown as cards, each a picture over its name: Settings → Appearance's colour schemes.
// A radio group: Tab reaches the chosen card, the arrows move between cards, Enter or Space picks
// the focused one. The arrows stay here rather than reaching the app's own keys.
import { useRef, type KeyboardEvent, type ReactNode } from "react";

import styles from "./RadioCards.module.css";
import { ARROW_STEP, stepped } from "./radio.ts";

interface Card<Value extends string> {
  value: Value;
  label: string;
  /** What the card shows above its name. */
  picture: ReactNode;
}

interface Props<Value extends string> {
  /** What the choice is about, for assistive tech: "Color scheme". */
  label: string;
  options: readonly Card<Value>[];
  value: Value;
  onChange(value: Value): void;
}

export function RadioCards<Value extends string>({
  label,
  options,
  value,
  onChange,
}: Props<Value>) {
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const step = ARROW_STEP[event.key];
    if (step === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const cards = [...(group.current?.querySelectorAll<HTMLElement>("[role=radio]") ?? [])];
    const at = cards.indexOf(document.activeElement as HTMLElement);
    cards[stepped(cards.length, Math.max(0, at), step)]?.focus();
  };
  return (
    <div
      ref={group}
      className={styles.group}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          className={styles.card}
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => onChange(option.value)}
        >
          <span className={styles.picture} aria-hidden="true">
            {option.picture}
          </span>
          <span className={styles.label}>{option.label}</span>
        </button>
      ))}
    </div>
  );
}
