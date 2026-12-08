// The post sheet's actions, part of the registry. `P`, `a` and `x` open the sheet, or switch it once
// it's open; none of them sends. On the viewer's own PR only `P` works: GitHub takes only a comment. The keys that send work only in the sheet, where the viewer sees
// what goes out, so they have no palette entry. When a lost try may have landed, `Enter` doesn't
// send; the viewer answers with `G` or `s`.
import type { ReviewEvent } from "@okaybox/contracts";

import {
  canSend,
  focusSummary,
  isAsking,
  isOwnPr,
  isSheetOpen,
  openPostSheet,
  post,
  sendReview,
  sendReviewAgain,
  whyNotSend,
} from "../post/session.ts";
import { pullRequests } from "../pr/session.ts";
import { review } from "../review/session.ts";
import type { Action } from "./dispatch.ts";

const canOpen = () => pullRequests.store.get().pr !== null && review.store.get().picker === null;

/** The action that opens the sheet for each kind of review. */
export const EVENT_ACTIONS: Record<ReviewEvent, string> = {
  COMMENT: "post.comment",
  APPROVE: "post.approve",
  REQUEST_CHANGES: "post.requestChanges",
};

const opens = (event: ReviewEvent, title: string, key: string): Action => ({
  id: EVENT_ACTIONS[event],
  title,
  scope: "pr",
  keys: [key],
  when: () => canOpen() && (event === "COMMENT" || !isOwnPr()),
  run: () => openPostSheet(event),
});

const inSheet = (action: Omit<Action, "scope">): Action => ({
  when: isSheetOpen,
  ...action,
  scope: "pr",
});

/** The keys that send do nothing until the review has what it needs, as the button is off. */
const sendable = () => isSheetOpen() && canSend();

export const postActions: readonly Action[] = [
  opens("COMMENT", "Post approved drafts as a review", "P"),
  opens("APPROVE", "Approve the PR", "a"),
  opens("REQUEST_CHANGES", "Request changes", "x"),
  inSheet({
    id: "post.send",
    title: "Send the review",
    keys: ["Enter"],
    when: sendable,
    run: sendReview,
  }),
  inSheet({
    id: "post.sendFromSummary",
    title: "Send the review, from its summary",
    keys: ["$mod+Enter"],
    when: sendable,
    run: sendReview,
  }),
  inSheet({ id: "post.summary", title: "Edit the summary", keys: ["e"], run: focusSummary }),
  {
    id: "post.markPosted",
    title: "The last try is on GitHub: mark its drafts posted",
    scope: "pr",
    keys: ["G"],
    when: isAsking,
    run: () => void post.markPosted(),
  },
  {
    id: "post.sendAgain",
    title: "The last try isn't on GitHub: send the review again",
    scope: "pr",
    keys: ["s"],
    when: () => isAsking() && whyNotSend() === null,
    run: sendReviewAgain,
  },
];
