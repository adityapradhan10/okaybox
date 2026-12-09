// A square button with an icon and no label. The label is required: it's the accessible name and
// the tooltip, with the action's current key as caps.
import type { ButtonHTMLAttributes, Ref } from "react";

import styles from "./Button.module.css";
import { buttonState, cx, type ButtonSize, type ButtonVariant } from "./button.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { tip } from "./tip.ts";

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title" | "children"> {
  icon: IconName;
  label: string;
  /** The registry action this button runs, so its tooltip shows the viewer's key for it. */
  action?: string | undefined;
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  ref?: Ref<HTMLButtonElement> | undefined;
}

export function IconButton({
  icon,
  label,
  action,
  variant = "ghost",
  size,
  disabled,
  className,
  ...rest
}: Props) {
  const state = buttonState({ variant, size, disabled });
  return (
    <button
      {...rest}
      {...state.attrs}
      type="button"
      className={cx(styles.button, styles.square, className)}
      aria-label={label}
      {...tip(label, action)}
    >
      <Icon name={icon} size={state.iconSize} />
    </button>
  );
}
