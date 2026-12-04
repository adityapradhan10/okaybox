// The theme the viewer picked, kept in settings.json. Main applies it to the window through
// Electron's native theme, so the renderer's light and dark styles and the diff follow it.
import type { Result, Theme } from "@okaybox/contracts";

import type { WriteQueue } from "../data/writeQueue.ts";
import type { SettingsStore } from "./settingsFile.ts";

export interface AppearanceService {
  getTheme(): Promise<Result<Theme>>;
  setTheme(theme: Theme): Promise<Result<void>>;
  /** Applies the saved theme: at launch, and after "Clear local data" puts the default back. */
  restore(): Promise<void>;
}

interface Deps {
  settings: SettingsStore;
  inOrder: WriteQueue;
  /** The signed-in viewer, or null. */
  login(): string | null;
  /** Shows the window in this theme. */
  apply(theme: Theme): void;
}

export function createAppearance({ settings, inOrder, login, apply }: Deps): AppearanceService {
  const saved = () => inOrder(async () => (await settings.read()).theme);
  return {
    getTheme: async () => ({ ok: true, value: await saved() }),
    async setTheme(theme) {
      // "Clear local data" signs out first, so a late change can't bring settings.json back.
      if (!login()) {
        return {
          ok: false,
          error: { code: "signed_out", message: "Sign in to change the theme." },
        };
      }
      await inOrder(async () => settings.write({ ...(await settings.read()), theme }));
      apply(theme);
      return { ok: true, value: undefined };
    },
    // Not queued: at launch the queue is busy loading caches, and the window waits for this.
    restore: async () => apply((await settings.read()).theme),
  };
}
