// What a Button renders from its props: the defaults, and what loading changes.
import type { IconName, IconSize } from "./Icon.tsx";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

interface ButtonLook {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  icon?: IconName | undefined;
  loading?: boolean | undefined;
  disabled?: boolean | undefined;
}

/** The icons inside a button of each size. */
const ICON_SIZE: Record<ButtonSize, IconSize> = { sm: 14, md: 16 };

/** A button's data attributes and state. Loading puts a spinner in the icon's place and disables it. */
export function buttonState(look: ButtonLook) {
  const loading = look.loading ?? false;
  const size = look.size ?? "md";
  return {
    attrs: {
      "data-variant": look.variant ?? "secondary",
      "data-size": size,
      "aria-busy": loading || undefined,
      disabled: look.disabled === true || loading,
    },
    lead: loading ? ("spinner" as const) : look.icon,
    iconSize: ICON_SIZE[size],
  };
}

/** Class names joined, skipping the ones not given. */
export const cx = (...names: (string | false | undefined)[]): string =>
  names.filter(Boolean).join(" ");
