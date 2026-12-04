// The key bindings the viewer changed, kept in settings.json. The renderer owns
// what they mean; main only stores them.
import type { KeyBindings, Result } from "@okaybox/contracts";

import type { WriteQueue } from "../data/writeQueue.ts";
import type { SettingsStore } from "./settingsFile.ts";

export interface KeyBindingsService {
  get(): Promise<Result<KeyBindings>>;
  set(keys: KeyBindings): Promise<Result<void>>;
}

interface Deps {
  settings: SettingsStore;
  inOrder: WriteQueue;
  /** The signed-in viewer, or null. */
  login(): string | null;
}

export function createKeyBindings({ settings, inOrder, login }: Deps): KeyBindingsService {
  return {
    get: () => inOrder(async () => ({ ok: true, value: (await settings.read()).keys })),
    async set(keys) {
      // "Clear local data" signs out first, so a late change can't bring settings.json back.
      if (!login()) {
        return { ok: false, error: { code: "signed_out", message: "Sign in to change keys." } };
      }
      return inOrder(async () => {
        await settings.write({ ...(await settings.read()), keys });
        return { ok: true, value: undefined };
      });
    },
  };
}
