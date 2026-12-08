// Drafts and the diff together: opening a draft at its line, `f`/`F` while the diff is open, and
// `c`. A draft shows in the diff only on the head commit the diff is of; else in the Overview's AI review.
import type { DraftComment } from "@okaybox/contracts";

import { diffPanel } from "../diff/session.ts";
import { showTab } from "../pr/tabs.ts";
import { review } from "./session.ts";
import { neighbourIn } from "./view.ts";

/** A draft the viewer can still decide on, whose lines the diff on screen (or about to be) has. */
export const canShowInDiff = (draft: DraftComment): boolean =>
  (draft.status === "pending" || draft.status === "approved") && diffPanel.shows(draft);

/** Opens the diff at the draft's lines, and focuses it there. */
export function showInDiff(draft: DraftComment): void {
  review.show(draft.id, "diff");
  diffPanel.openAt(draft);
}

/** The next or previous draft: in the diff while it's open and has its lines, else in the list. */
export function moveDraft(step: 1 | -1): void {
  const next = neighbourIn(review.store.get(), step);
  if (!next) return;
  if (diffPanel.store.get().open && canShowInDiff(next)) showInDiff(next);
  else {
    showTab("overview");
    review.show(next.id, "list");
  }
}

/** Starts a comment where `c` comments. */
export function commentHere(): void {
  const at = diffPanel.commentTarget();
  if (at) review.compose(at);
}
