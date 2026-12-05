// The one panel or dialog on top of the window: the command palette, the filter picker, the
// key sheet, the post sheet or the account menu. It remembers what had
// focus so closing gives it back.
import { createStore } from "../store.ts";

export type Kind = "palette" | "filter" | "keys" | "post" | "account";

interface OpenOverlay<Focus> {
  kind: Kind;
  /** What had focus before the first overlay opened. */
  from: Focus;
}

export function createOverlay<Focus>(focused: () => Focus) {
  const store = createStore<OpenOverlay<Focus> | null>(null);
  /** Opens `kind`, replacing another overlay. Does nothing if it's already open. */
  const open = (kind: Kind) => {
    const shown = store.get();
    if (shown?.kind !== kind) store.set({ kind, from: shown ? shown.from : focused() });
  };
  return {
    store,
    isOpen: () => store.get() !== null,
    /** Opens `kind`, replacing another overlay, or closes it if it's already open. */
    toggle(kind: Kind) {
      if (store.get()?.kind === kind) store.set(null);
      else open(kind);
    },
    open,
    close: () => store.set(null),
  };
}

export const overlay = createOverlay(() => document.activeElement);
