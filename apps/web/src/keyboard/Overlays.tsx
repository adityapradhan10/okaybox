// The palette, the filter picker, the key sheet, the post sheet or the account menu, in a modal dialog over the window. Closing it gives focus back to what had it before.
import { useEffect, useRef, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { FILTER_WORDS, pickerActions } from "../inbox/filterChoices.ts";
import { anyFilter } from "../inbox/session.ts";
import { PostSheet } from "../post/PostSheet.tsx";
import prStyles from "../pr/PullRequest.module.css";
import { AccountMenu } from "../shell/Account.tsx";
import shellStyles from "../shell/Shell.module.css";
import { useStore } from "../store.ts";
import { isLive, scopesAt, type Action } from "./dispatch.ts";
import styles from "./Keyboard.module.css";
import { KeySheet } from "./KeySheet.tsx";
import { overlay, type Kind } from "./overlay.ts";
import { Palette } from "./Palette.tsx";
import { bound } from "./registry.ts";

function Modal({
  from,
  label,
  className = styles.dialog,
  children,
}: {
  from: Element | null;
  label: string;
  className?: string | undefined;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    ref.current?.querySelector<HTMLElement>("[data-part=post]")?.focus();
    return () => (from as HTMLElement | null)?.focus?.();
  }, [from]);
  return (
    <dialog
      ref={ref}
      className={className}
      aria-label={label}
      // Esc closes it through the registry, where the viewer can change or turn off that key.
      closedby="none"
      onClick={(event) => event.target === event.currentTarget && overlay.close()}
    >
      {children}
    </dialog>
  );
}

/** Opening or closing the palette from inside it does nothing useful; Esc and ⌘K still do. */
const ABOUT_PALETTE = new Set(["palette.toggle", "overlay.close"]);

/** Closes the palette, so focus is back where it was, then runs the action there. */
function runFromPalette(action: Action) {
  flushSync(overlay.close);
  action.run();
}

/** The dialogs that show one thing, by kind, with their label and look. */
const SIMPLE: Partial<
  Record<Kind, { label: string; className: string | undefined; body: () => ReactNode }>
> = {
  filter: {
    label: "Filter the inbox",
    className: styles.dialog,
    body: () => (
      <Palette actions={pickerActions(anyFilter())} onRun={runFromPalette} words={FILTER_WORDS} />
    ),
  },
  keys: {
    label: "Key bindings",
    className: styles.dialog,
    body: () => <KeySheet actions={bound()} />,
  },
  post: { label: "Post a review", className: prStyles.dialog, body: () => <PostSheet /> },
  account: { label: "Account", className: shellStyles.accountMenu, body: () => <AccountMenu /> },
};

export function Overlays() {
  const open = useStore(overlay.store);
  if (!open) return null;
  const simple = SIMPLE[open.kind];
  if (simple) {
    return (
      <Modal from={open.from} label={simple.label} className={simple.className}>
        {simple.body()}
      </Modal>
    );
  }
  const scopes = scopesAt(open.from);
  const live = bound().filter((a) => !ABOUT_PALETTE.has(a.id) && isLive(a, scopes));
  return (
    <Modal from={open.from} label="Command palette">
      <Palette actions={live} onRun={runFromPalette} />
    </Modal>
  );
}
