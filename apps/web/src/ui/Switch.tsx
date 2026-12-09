// An on/off switch. `label` names what it turns on, for assistive tech; `tip` is its tooltip, with
// the action's key. Space or Enter flips it, like any button.
import styles from "./Switch.module.css";
import type { TipAttrs } from "./tip.ts";

interface Props {
  checked: boolean;
  label: string;
  tip?: TipAttrs | undefined;
  disabled?: boolean | undefined;
  onChange(checked: boolean): void;
}

export function Switch({ checked, label, tip, disabled, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      className={styles.switch}
      aria-checked={checked}
      aria-label={label}
      {...tip}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className={styles.thumb} aria-hidden="true" />
    </button>
  );
}
