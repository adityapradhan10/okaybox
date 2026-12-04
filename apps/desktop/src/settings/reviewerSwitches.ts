// Which reviewers the viewer turned off, kept in settings.json. Off leaves a reviewer out of the
// picker; the reviewers themselves never know.
import type { Result, ReviewerId } from "@okaybox/contracts";

import type { WriteQueue } from "../data/writeQueue.ts";
import type { SettingsStore } from "./settingsFile.ts";

export interface ReviewerSwitches {
  /** Ids of the reviewers turned off. */
  off(): Promise<ReviewerId[]>;
  set(id: ReviewerId, enabled: boolean): Promise<Result<void>>;
}

interface Deps {
  settings: SettingsStore;
  inOrder: WriteQueue;
  /** The signed-in viewer, or null. */
  login(): string | null;
}

export function createReviewerSwitches({ settings, inOrder, login }: Deps): ReviewerSwitches {
  return {
    off: () => inOrder(async () => (await settings.read()).reviewersOff),
    async set(id, enabled) {
      // "Clear local data" signs out first, so a late change can't bring settings.json back.
      if (!login()) {
        return {
          ok: false,
          error: { code: "signed_out", message: "Sign in to change reviewers." },
        };
      }
      return inOrder(async () => {
        const current = await settings.read();
        const others = current.reviewersOff.filter((off) => off !== id);
        await settings.write({ ...current, reviewersOff: enabled ? others : [...others, id] });
        return { ok: true, value: undefined };
      });
    },
  };
}
