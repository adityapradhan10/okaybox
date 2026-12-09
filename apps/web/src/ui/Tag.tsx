// A repository's name with its colour dot, e.g. in an inbox row or a folder's heading.
import styles from "./Tag.module.css";
import { colourOf } from "./tag.ts";
import { tip } from "./tip.ts";

export function Tag({ name }: { name: string }) {
  return (
    <span className={styles.tag} {...tip(name)}>
      <span className={styles.dot} data-colour={colourOf(name)} aria-hidden="true" />
      <span className={styles.name}>{name}</span>
    </span>
  );
}
