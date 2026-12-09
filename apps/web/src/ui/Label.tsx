// A GitHub label as a small pill in its own colour, tinted so its name reads in both themes
// (see label.ts).
import { useMemo } from "react";

import styles from "./Label.module.css";
import { labelColours } from "./label.ts";
import { tip } from "./tip.ts";

export function Label({ name, color }: { name: string; color: string }) {
  const style = useMemo(() => labelColours(color), [color]);
  return (
    <span className={styles.label} style={style} {...tip(name)}>
      {name}
    </span>
  );
}
