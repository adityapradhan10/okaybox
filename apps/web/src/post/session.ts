// The app's one post sheet, bound to the real bridge and following the open PR.
import type { PullRequestRef, ReviewEvent } from "@okaybox/contracts";

import { session } from "../auth/session.ts";
import { inbox } from "../inbox/session.ts";
import { overlay } from "../keyboard/overlay.ts";
import { keyOf } from "../pr/prModel.ts";
import { pullRequests } from "../pr/session.ts";
import { review } from "../review/session.ts";
import { useStore } from "../store.ts";
import { isViewer, missingIn } from "./format.ts";
import { createPostModel } from "./postModel.ts";

/** The open PR is the viewer's own, so GitHub takes only a comment on it. */
export function isOwnPr(): boolean {
  const { auth } = session.store.get();
  const login = auth?.status === "signed-in" ? auth.login : null;
  return isViewer(pullRequests.store.get().pr?.author, login);
}

export const isSheetOpen = () => overlay.store.get()?.kind === "post";

/** The review is on GitHub: the sheet closes, and the PR and inbox catch up. */
function done(ref: PullRequestRef) {
  const { open } = pullRequests.store.get();
  if (open && keyOf(open) === keyOf(ref)) {
    if (isSheetOpen()) overlay.close();
    void pullRequests.recheck();
  }
  void inbox.refresh();
}

export const post = createPostModel({
  post: (input) => window.okaybox.drafts.post(input),
  markPosted: (ref) => window.okaybox.drafts.markPosted(ref),
  review: review.store.get,
  done,
});

pullRequests.store.subscribe(() => post.follow(pullRequests.store.get().open));

let sheetWasOpen = false;
overlay.store.subscribe(() => {
  // Closing the sheet puts away the failure or the question it showed, and decides nothing.
  const { error, unsure } = post.store.get();
  if (sheetWasOpen && !isSheetOpen() && (error || unsure)) post.dismiss();
  if (!sheetWasOpen && isSheetOpen()) {
    if (isOwnPr()) post.choose("COMMENT");
    post.opened();
  }
  sheetWasOpen = isSheetOpen();
});

/** Opens the sheet set to `event`, or switches the open one; only Comment on the viewer's own PR. */
export function openPostSheet(event: ReviewEvent): void {
  post.choose(isOwnPr() ? "COMMENT" : event);
  overlay.open("post");
}

const needsSummary = () => {
  const { event, summary } = post.store.get();
  return event === "REQUEST_CHANGES" && summary.trim() === "";
};

/** Sends the review, or takes the viewer to the summary when that's what's missing. */
export function sendReview(): void {
  if (needsSummary()) return focusSummary();
  void post.send();
}

/** The last try may have landed, and isn't on GitHub, the viewer says: sends the review. */
export function sendReviewAgain(): void {
  if (needsSummary()) return focusSummary();
  void post.sendAgain();
}

/** Why the review can't be sent yet, from the sheet's hint line; null when it can. */
export const whyNotSend = (): string | null => missingIn(post.store.get(), review.store.get());

/** The review has what it needs, and nothing is on its way. */
export const canSend = () => whyNotSend() === null && !post.store.get().sending;

/** Asked whether the last try may have landed, and nothing is on its way. */
export const isAsking = () =>
  isSheetOpen() && post.store.get().unsure !== null && !post.store.get().sending;

export const focusSummary = () =>
  document.querySelector<HTMLElement>("[data-part=summary]")?.focus();

export const usePostView = () => useStore(post.store);
