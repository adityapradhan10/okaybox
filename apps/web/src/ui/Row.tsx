// One line of a list: an optional leading icon or avatar, the label, and trailing meta such as a
// time, a count or a badge. 28px tall. Selected is the blue-tinted row the keyboard is on.
import type { HTMLAttributes, ReactNode, Ref } from "react";

import { cx } from "./button.ts";
import styles from "./Row.module.css";

interface Props extends HTMLAttributes<HTMLDivElement> {
  selected?: boolean | undefined;
  leading?: ReactNode;
  trailing?: ReactNode;
  ref?: Ref<HTMLDivElement> | undefined;
}

export function Row({ selected, leading, trailing, children, className, ...rest }: Props) {
  return (
    <div {...rest} className={cx(styles.row, className)} data-selected={selected === true}>
      <span className={styles.leading}>{leading}</span>
      <span className={styles.label}>{children}</span>
      <span className={styles.trailing}>{trailing}</span>
    </div>
  );
}
