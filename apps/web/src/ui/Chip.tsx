// An active filter: its name and value, and a button that removes it.
import { Icon } from "./Icon.tsx";
import styles from "./Chip.module.css";
import { tip } from "./tip.ts";

interface Props {
  name: string;
  value: string;
  onRemove(): void;
}

export function Chip({ name, value, onRemove }: Props) {
  return (
    <span className={styles.chip}>
      <span className={styles.name}>{name}</span>
      <span className={styles.value} {...tip(value)}>
        {value}
      </span>
      <button
        type="button"
        className={styles.remove}
        aria-label={`Remove the ${name.toLowerCase()} filter`}
        {...tip("Remove")}
        onClick={onRemove}
      >
        <Icon name="x" size={14} />
      </button>
    </span>
  );
}
