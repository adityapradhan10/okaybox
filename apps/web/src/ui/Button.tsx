// The app's buttons. Primary is the one blue action on a surface; secondary the default; ghost sits
// in toolbars and rows; danger deletes or discards. A loading button keeps its width and ignores
// presses; one with `aria-disabled` keeps focus and its tooltip but ignores presses. A button's key
// shows in its tooltip, from `tip()` (see Tooltips.tsx); a dialog's main actions also show it on the
// button, through `shortcut`, as caps that fit the variant.
import type { ButtonHTMLAttributes, Ref } from "react";

import styles from "./Button.module.css";
import { buttonState, cx, type ButtonSize, type ButtonVariant } from "./button.ts";
import { IconSlot, type IconName } from "./Icon.tsx";
import { Kbd } from "./Kbd.tsx";

/** No `title`: a tooltip comes from `tip()`, so the browser never draws its own. */
export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  variant?: ButtonVariant | undefined;
  /** sm is 24px tall, md 28px. */
  size?: ButtonSize | undefined;
  /** Before the label. */
  icon?: IconName | undefined;
  /** After the label, e.g. a chevron on a menu's button. */
  iconEnd?: IconName | undefined;
  loading?: boolean | undefined;
  /** A binding shown as key caps at the button's end, such as "Enter" on a dialog's main action. */
  shortcut?: string | undefined;
  ref?: Ref<HTMLButtonElement> | undefined;
}

export function Button({
  variant,
  size,
  icon,
  iconEnd,
  loading,
  shortcut,
  disabled,
  className,
  children,
  type = "button",
  onClick,
  ...rest
}: ButtonProps) {
  const state = buttonState({ variant, size, icon, loading, disabled });
  // Off but focusable, so its tooltip can say why: a press does nothing.
  const off = rest["aria-disabled"] === true || rest["aria-disabled"] === "true";
  return (
    <button
      {...rest}
      {...state.attrs}
      type={type}
      className={cx(styles.button, className)}
      onClick={off ? undefined : onClick}
    >
      <IconSlot name={state.lead} size={state.iconSize} />
      <span className={styles.label}>{children}</span>
      <IconSlot name={iconEnd} size={state.iconSize} />
      <Kbd binding={shortcut} className={styles.shortcut} />
    </button>
  );
}
