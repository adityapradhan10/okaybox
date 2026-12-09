// A one-line text field, 28px tall, with an optional icon inside its start, e.g. a search box.
// Bare keys typed here stay in it: the keyboard dispatcher leaves inputs alone except for Esc and
// ⌘/Ctrl chords.
import type { InputHTMLAttributes, Ref } from "react";

import { cx } from "./button.ts";
import { IconSlot, type IconName } from "./Icon.tsx";
import styles from "./TextInput.module.css";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  icon?: IconName | undefined;
  ref?: Ref<HTMLInputElement> | undefined;
}

export function TextInput({ icon, className, type = "text", ...rest }: Props) {
  return (
    <span className={cx(styles.field, className)}>
      <IconSlot name={icon} size={14} />
      <input {...rest} type={type} className={styles.input} />
    </span>
  );
}
