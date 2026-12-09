// A small panel anchored to a button: a filter, a detail, a short form. Not modal: a press outside
// or Esc closes it, and it owns its keys while open (`data-own-keys`), like a menu. A `peek` panel
// is a readout instead: it opens on hover too, never takes focus, and its owner holds `open`, so a
// key or the trigger's focus can show it.
import { Popover as Base } from "@base-ui/react/popover";
import type { ReactElement, ReactNode } from "react";

import styles from "./Popover.module.css";

type Side = "top" | "bottom" | "left" | "right";
type Align = "start" | "center" | "end";

interface Props {
  /** The button that opens it. */
  trigger: ReactElement;
  /** A heading inside the panel, which also names it for assistive tech. */
  title: string;
  children: ReactNode;
  side?: Side | undefined;
  align?: Align | undefined;
  defaultOpen?: boolean | undefined;
}

interface PeekProps extends Omit<Props, "defaultOpen"> {
  open: boolean;
  onOpenChange(open: boolean): void;
}

export function Popover({ trigger, defaultOpen, ...panel }: Props) {
  return (
    <Base.Root defaultOpen={defaultOpen}>
      <Base.Trigger render={trigger} />
      <Panel {...panel} />
    </Base.Root>
  );
}

/** A readout shown while the trigger is hovered or focused, or while `open` says so. */
export function PeekPopover({ trigger, open, onOpenChange, ...panel }: PeekProps) {
  return (
    <Base.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <Base.Trigger
        render={trigger}
        openOnHover
        delay={150}
        onFocus={() => onOpenChange(true)}
        onBlur={() => onOpenChange(false)}
      />
      <Panel {...panel} peek />
    </Base.Root>
  );
}

function Panel({
  title,
  children,
  side,
  align,
  peek = false,
}: Omit<Props, "trigger" | "defaultOpen"> & { peek?: boolean }) {
  return (
    <Base.Portal>
      <Base.Positioner side={side} align={align} sideOffset={6} className={styles.positioner}>
        <Base.Popup
          {...(peek ? { initialFocus: false, finalFocus: false } : { "data-own-keys": "" })}
          className={styles.popup}
        >
          <Base.Title className={styles.title}>{title}</Base.Title>
          {children}
        </Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  );
}
