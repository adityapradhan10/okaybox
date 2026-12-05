// Whether Settings is open, which section, and the "Clear local data" question.
// Settings opens in the same window: the sidebar turns into this list of sections.
import type { Result } from "@okaybox/contracts";

import { createStore, type Store } from "../store.ts";

export const SECTIONS = [
  { id: "appearance", label: "Appearance" },
  { id: "github", label: "GitHub" },
  { id: "reviewers", label: "Reviewers" },
  { id: "keyboard", label: "Keyboard" },
  { id: "privacy", label: "Privacy and data" },
  { id: "about", label: "About" },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

interface SettingsView {
  open: boolean;
  section: SectionId;
  /** The "Clear local data" question while it's asked: whether it's running, and why it failed. */
  clear: { busy: boolean; error: string | null } | null;
}

export interface SettingsModel {
  store: Store<SettingsView>;
  open(section?: SectionId): void;
  close(): void;
  /** Moves to the next (1) or previous (-1) section, stopping at the ends. */
  step(delta: 1 | -1): void;
  /** Opens Privacy and data with the "Clear local data" question. Deletes nothing yet. */
  askToClear(): void;
  isAsking(): boolean;
  /** Takes the question back. Does nothing once clearing has started. */
  cancelClear(): void;
  /** Clears local data. Main signs out, which brings up the sign-in screen. */
  clear(): Promise<void>;
}

export function createSettingsModel(clearData: () => Promise<Result<void>>): SettingsModel {
  const store = createStore<SettingsView>({ open: false, section: "appearance", clear: null });
  const isBusy = () => store.get().clear?.busy === true;
  /** Leaving the question takes it back, unless clearing already started. */
  const leave = () => (isBusy() ? store.get().clear : null);
  const open = (section: SectionId = store.get().section) =>
    store.set({ open: true, section, clear: leave() });
  return {
    store,
    open,
    close() {
      if (store.get().open) store.set({ ...store.get(), open: false, clear: leave() });
    },
    step(delta) {
      const index = SECTIONS.findIndex((s) => s.id === store.get().section) + delta;
      const next = SECTIONS[Math.min(SECTIONS.length - 1, Math.max(0, index))];
      if (next) open(next.id);
    },
    askToClear() {
      const clear = leave() ?? { busy: false, error: null };
      store.set({ open: true, section: "privacy", clear });
    },
    isAsking: () => store.get().open && store.get().clear !== null,
    cancelClear: () => store.set({ ...store.get(), clear: leave() }),
    async clear() {
      if (isBusy()) return;
      store.set({ ...store.get(), clear: { busy: true, error: null } });
      const result = await clearData();
      const clear = result.ok ? null : { busy: false, error: result.error.message };
      store.set({ ...store.get(), clear });
    },
  };
}
