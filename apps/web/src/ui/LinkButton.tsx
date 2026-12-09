// A link that looks like a Button, for a page that opens in the browser: "Open on GitHub". It stays a
// real anchor, so it opens in the browser rather than in the window. Its key shows in its tooltip,
// from `tip()`.
import type { AnchorHTMLAttributes } from "react";

import styles from "./Button.module.css";
import { cx, type ButtonSize, type ButtonVariant } from "./button.ts";
import { Icon, IconSlot, type IconName } from "./Icon.tsx";

interface Props extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "title"> {
  href: string | undefined;
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  icon?: IconName | undefined;
  /** Shows the external-link mark after the label. */
  external?: boolean | undefined;
}

export function LinkButton({
  variant = "secondary",
  size = "md",
  icon,
  external,
  className,
  children,
  ...rest
}: Props) {
  const iconSize = size === "sm" ? 14 : 16;
  return (
    <a
      target="_blank"
      rel="noreferrer"
      {...rest}
      data-variant={variant}
      data-size={size}
      className={cx(styles.button, className)}
    >
      <IconSlot name={icon} size={iconSize} />
      <span className={styles.label}>{children}</span>
      {external ? <Icon name="external" size={iconSize} /> : null}
    </a>
  );
}
