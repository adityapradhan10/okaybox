// What Settings → Reviewers shows: each reviewer's state, whether it's on, and how often the
// viewer discards its drafts. Turning one off leaves it out of the picker. Reads only adapter ids
// and labels, never a reviewer's name.
import type { DesktopBridge, DiscardRate, ReviewerId, ReviewerInfo } from "@okaybox/contracts";
import type { Detection, ReviewerAdapter } from "@okaybox/reviewer-core";

import type { ReviewerSwitches } from "../settings/reviewerSwitches.ts";
import type { DraftService } from "./draftService.ts";

export interface ReviewerStatusDeps {
  adapters: readonly ReviewerAdapter[];
  switches: ReviewerSwitches;
  drafts: Pick<DraftService, "discardRates">;
}

export type ReviewerStatusService = Pick<DesktopBridge["reviewers"], "status" | "setEnabled"> & {
  /** The adapters the viewer hasn't turned off. */
  turnedOn(): Promise<ReviewerAdapter[]>;
};

const NOT_FOUND: Detection = { installed: false, signedIn: false };

/** What an adapter says about itself, with what `detect` found. Spends none of the viewer's usage. */
export async function infoOf(adapter: ReviewerAdapter): Promise<ReviewerInfo> {
  const { id, label, signInCommand, installCommand } = adapter;
  return {
    id,
    label,
    ...(signInCommand ? { signInCommand } : {}),
    ...(installCommand ? { installCommand } : {}),
    ...(await adapter.detect().catch(() => NOT_FOUND)),
  };
}

export function createReviewerStatus(deps: ReviewerStatusDeps): ReviewerStatusService {
  return {
    async status() {
      const ids = deps.adapters.map((adapter) => adapter.id);
      // The rate is a nicety: a drafts file that can't be read mustn't hide whether a reviewer runs.
      const rates: Promise<Partial<Record<ReviewerId, DiscardRate>>> = deps.drafts
        .discardRates(ids)
        .catch(() => ({}));
      const [infos, off, rate] = await Promise.all([
        Promise.all(deps.adapters.map(infoOf)),
        deps.switches.off(),
        rates,
      ]);
      const value = infos.map((info) => {
        const discards = rate[info.id];
        return { ...info, enabled: !off.includes(info.id), ...(discards ? { discards } : {}) };
      });
      return { ok: true, value };
    },

    async setEnabled(id, enabled) {
      if (!deps.adapters.some((adapter) => adapter.id === id)) {
        return { ok: false, error: { code: "invalid_input", message: "Unknown reviewer." } };
      }
      return deps.switches.set(id, enabled);
    },

    async turnedOn() {
      const off = await deps.switches.off();
      return deps.adapters.filter((adapter) => !off.includes(adapter.id));
    },
  };
}
