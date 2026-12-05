// Settings → Appearance's theme. Main saves it and applies it to the window; the renderer's light and
// dark styles follow on their own.
import type { DesktopBridge, Theme } from "@okaybox/contracts";

import { createStore, type Store } from "../store.ts";

interface ThemeView {
  theme: Theme;
  /** Why the last change failed. */
  error: string | null;
}

export interface ThemeModel {
  store: Store<ThemeView>;
  /** Reads the saved theme. */
  load(): Promise<void>;
  /** Picks a theme: at once, and back if main can't save it. */
  set(theme: Theme): Promise<void>;
}

export const THEME_LABELS: Record<Theme, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

export function createThemeModel(bridge: DesktopBridge["appearance"]): ThemeModel {
  const store = createStore<ThemeView>({ theme: "system", error: null });
  return {
    store,
    async load() {
      const result = await bridge.getTheme();
      if (result.ok) store.set({ theme: result.value, error: null });
    },
    async set(theme) {
      const before = store.get().theme;
      store.set({ theme, error: null });
      const result = await bridge.setTheme(theme);
      if (!result.ok) store.set({ theme: before, error: result.error.message });
    },
  };
}
