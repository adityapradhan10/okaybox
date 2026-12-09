// What a list or panel shows when it has nothing: an icon, one line saying so, an optional line on
// why or what next, and an optional action.
import type { ReactNode } from "react";

import styles from "./EmptyState.module.css";
import { IconSlot, type IconName } from "./Icon.tsx";

interface Props {
  icon?: IconName | undefined;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon, title, children, action }: Props) {
  return (
    <div className={styles.empty}>
      <span className={styles.icon}>
        <IconSlot name={icon} size={16} />
      </span>
      <p className={styles.title}>{title}</p>
      <p className={styles.body}>{children}</p>
      <div className={styles.action}>{action}</div>
    </div>
  );
}
