// A row of tabs over one panel, such as the PR screen's Overview, Commits, Checks and Files. Each tab
// can carry a count and a tooltip with its key. The chosen tab is the one Tab reaches; the arrows
// move between tabs while one has focus.
import type { KeyboardEvent } from "react";

import styles from "./Tabs.module.css";
import type { TipAttrs } from "./tip.ts";

export interface TabOption<Value extends string> {
  value: Value;
  label: string;
  /** A count after the label, muted. */
  count?: number | undefined;
  /** Its tooltip, usually with its key: `tip(label, action)`. */
  tip?: TipAttrs | undefined;
}

interface Props<Value extends string> {
  /** What the tabs switch between, for assistive tech. */
  label: string;
  options: readonly TabOption<Value>[];
  value: Value;
  /** The id prefix tying each tab to its panel: `${id}-tab-${value}` and `${id}-panel`. */
  id: string;
  onChange(value: Value): void;
}

/** The option `step` away from `value`, wrapping at the ends. */
function stepped<Value extends string>(
  options: readonly TabOption<Value>[],
  value: Value,
  step: number,
) {
  const at = options.findIndex((option) => option.value === value);
  return options[(at + step + options.length) % options.length]?.value ?? value;
}

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };

export function Tabs<Value extends string>({ label, options, value, id, onChange }: Props<Value>) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = stepped(options, value, step);
    onChange(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  };
  return (
    <div className={styles.tabs} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <button
            key={option.value}
            id={`${id}-tab-${option.value}`}
            type="button"
            role="tab"
            className={styles.tab}
            aria-selected={chosen}
            aria-controls={`${id}-panel`}
            tabIndex={chosen ? 0 : -1}
            {...option.tip}
            data-tab={option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
            {option.count === undefined ? null : (
              <span className={styles.count}>{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
