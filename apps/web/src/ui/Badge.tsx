// A short status next to a title or in a row: "Approved", "3 new", "Draft". Tone carries the
// meaning; the words must too, since colour alone doesn't reach everyone.
import type { ReactNode } from "react";

import styles from "./Badge.module.css";
import { IconSlot, type IconName } from "./Icon.tsx";

type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

interface Props {
  tone?: BadgeTone | undefined;
  icon?: IconName | undefined;
  children: ReactNode;
}

export function Badge({ tone = "neutral", icon, children }: Props) {
  return (
    <span className={styles.badge} data-tone={tone}>
      <IconSlot name={icon} size={14} />
      {children}
    </span>
  );
}
