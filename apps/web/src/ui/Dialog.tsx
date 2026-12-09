// A modal dialog over a scrim: a title, an optional line under it, the body, and a footer of
// buttons. Open it through the overlay store (keyboard/overlay.ts), so the key registry runs Esc
// (`overlay.close`) and only the dialogs' keys work behind it; `returnFocus` is the overlay's `from`.
// Esc is never handled here: see dialog.ts.
import { Dialog as Base } from "@base-ui/react/dialog";
import type { ReactNode } from "react";

import { onDialogChange } from "./dialog.ts";
import styles from "./Dialog.module.css";

interface Props {
  open: boolean;
  onClose(): void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons at the bottom, primary last. */
  footer?: ReactNode;
  /** sm 400px, md 560px, lg 720px wide. */
  size?: "sm" | "md" | "lg" | undefined;
  /** What gets focus back when it closes. */
  returnFocus?: HTMLElement | null | undefined;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size,
  returnFocus,
}: Props) {
  return (
    <Base.Root open={open} onOpenChange={(next, change) => onDialogChange(next, change, onClose)}>
      <Base.Portal>
        <Base.Backdrop className={styles.scrim} />
        <Base.Popup
          className={styles.dialog}
          data-size={size}
          finalFocus={() => returnFocus ?? true}
        >
          <Base.Title className={styles.title}>{title}</Base.Title>
          <Description>{description}</Description>
          <div className={styles.body}>{children}</div>
          <div className={styles.footer}>{footer}</div>
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}

function Description({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <Base.Description className={styles.description}>{children}</Base.Description>;
}
