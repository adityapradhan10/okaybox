// The heading over a group of rows or a part of a screen: its title, an optional count, and
// actions at the far end.
import type { ReactNode } from "react";

import styles from "./SectionHeader.module.css";

interface Props {
  title: string;
  count?: number | undefined;
  actions?: ReactNode;
  /** Over a card rather than a list of rows: the title lines up with the card's edge. */
  flush?: boolean | undefined;
}

export function SectionHeader({ title, count, actions, flush }: Props) {
  return (
    <div className={styles.header} data-flush={flush === true}>
      <h2 className={styles.title}>{title}</h2>
      <span className={styles.count}>{count}</span>
      <span className={styles.actions}>{actions}</span>
    </div>
  );
}
