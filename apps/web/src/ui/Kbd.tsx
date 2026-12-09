// A binding as key caps, written for this platform: "$mod+k" is one cap, "⌘K" or "Ctrl+K"; "g i" is
// two. Nothing for an action without a key. The caps take their colours from --kbd-bg and --kbd-fg,
// so a control can set them for its own surface (a primary button darkens its accent).
import { formatBinding } from "@okaybox/shared";

import { mac } from "../keyboard/session.ts";
import { cx } from "./button.ts";
import styles from "./Kbd.module.css";

export function Kbd({
  binding,
  className,
}: {
  binding: string | undefined;
  className?: string | undefined;
}) {
  if (!binding) return null;
  return (
    <span className={cx(styles.keys, className)}>
      {formatBinding(binding, mac).map((label, i) => (
        <kbd key={i} className={styles.cap}>
          {label}
        </kbd>
      ))}
    </span>
  );
}
