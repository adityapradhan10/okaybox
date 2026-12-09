// One choice out of a few, side by side: a review's Comment / Approve / Request changes, the compare
// view's reviewers. Each option is a button the keyboard can reach with Tab; the chosen one is
// pressed. An option can carry a count after its label and a tooltip with its key.
import styles from "./Segmented.module.css";
import { IconSlot, type IconName } from "./Icon.tsx";
import type { TipAttrs } from "./tip.ts";

interface SegmentedOption<Value extends string> {
  value: Value;
  label: string;
  icon?: IconName | undefined;
  /** A count or short note after the label, muted. */
  detail?: string | number | undefined;
  /** Its tooltip, usually with its key: `tip(label, action)`. */
  tip?: TipAttrs | undefined;
}

interface Props<Value extends string> {
  /** What the choice is about, for assistive tech: "Theme". */
  label: string;
  options: readonly SegmentedOption<Value>[];
  value: Value;
  disabled?: boolean | undefined;
  onChange(value: Value): void;
}

export function Segmented<Value extends string>({
  label,
  options,
  value,
  disabled,
  onChange,
}: Props<Value>) {
  return (
    <div className={styles.segmented} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={styles.option}
          aria-pressed={option.value === value}
          {...option.tip}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          <IconSlot name={option.icon} size={14} />
          {option.label}
          {option.detail === undefined ? null : (
            <span className={styles.detail}>{option.detail}</span>
          )}
        </button>
      ))}
    </div>
  );
}
