// A text area in the UI font, as tall as its text between a minimum and half the window: a review's
// summary, a draft's text, a new comment. Bare keys typed here stay in it, like a TextInput's.
import type { Ref, TextareaHTMLAttributes } from "react";

import { cx } from "./button.ts";
import styles from "./TextArea.module.css";

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** sm starts three lines tall, md five. */
  size?: "sm" | "md" | undefined;
  ref?: Ref<HTMLTextAreaElement> | undefined;
}

export function TextArea({ size = "md", className, ...rest }: Props) {
  return <textarea {...rest} data-size={size} className={cx(styles.area, className)} />;
}
