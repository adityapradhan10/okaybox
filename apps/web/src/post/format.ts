// What the post sheet sends, what it leaves out, and how it says so. Pure, so it's tested.
import type { DraftComment, NewReview, ReviewEvent } from "@okaybox/contracts";
import { isSendable, missingFrom } from "@okaybox/shared";

import { updatedAgo } from "../inbox/format.ts";
import { isOutdated, listedIn, outdatedIn, type ReviewView } from "../review/view.ts";

/** What each kind of review is called, on its button and in "Comment as @viewer on …". */
export const EVENTS: Record<ReviewEvent, string> = {
  COMMENT: "Comment",
  APPROVE: "Approve",
  REQUEST_CHANGES: "Request changes",
};

/** Why the sheet offers only Comment on the viewer's own PR. */
export const OWN_PR_NOTE =
  "This is your pull request. GitHub doesn't let you approve or request changes on your own, so you can only comment.";

/** The kinds of review the sheet offers: only Comment on the viewer's own PR. */
export const eventsFor = (own: boolean): ReviewEvent[] =>
  own ? ["COMMENT"] : (Object.keys(EVENTS) as ReviewEvent[]);

/** Whether `author` is the viewer; GitHub logins ignore case. */
export const isViewer = (author: string | undefined, login: string | null): boolean =>
  author !== undefined && login !== null && author.toLowerCase() === login.toLowerCase();

export const sendableIn = ({ drafts, headSha }: ReviewView): DraftComment[] =>
  (drafts ?? []).filter((draft) => isSendable(draft, headSha));

const MOVED = "The PR was reloaded behind this sheet. Close it and look at the new commits first.";

/** What the review still needs before it can be sent; null when it's ready. */
export function missingIn(
  { event, summary, headSha }: { event: ReviewEvent; summary: string; headSha: string | null },
  review: ReviewView,
): string | null {
  // New commits came in behind the sheet, and the viewer hasn't seen them.
  if (headSha !== review.headSha) return MOVED;
  if (review.drafts === null) return "Loading your drafts…";
  return missingFrom({ event, summary, drafts: sendableIn(review).length });
}

const withStatus = (status: DraftComment["status"]) => (draft: DraftComment) =>
  draft.status === status;

/**
 * "4 pending · 2 outdated · 3 discarded won't be sent", or null when nothing is left out. Text the
 * viewer hasn't saved counts too: the sheet shows the draft as it was saved.
 */
export function leftOutLine(review: ReviewView): string | null {
  const { drafts, composer, headSha } = review;
  const open = [...listedIn(review), ...outdatedIn(review)];
  const edits = open.filter(({ id }) => review.edits.has(id)).length;
  const elsewhere = (draft: DraftComment) =>
    draft.status === "approved" && !isOutdated(draft) && !isSendable(draft, headSha);
  const counts = [
    [listedIn(review).filter(withStatus("pending")).length, "pending"],
    [outdatedIn(review).length, "outdated"],
    [(drafts ?? []).filter(elsewhere).length, "approved on another commit"],
    [(drafts ?? []).filter(withStatus("discarded")).length, "discarded"],
    [(drafts ?? []).filter(withStatus("hidden")).length, "hidden"],
    [edits, edits === 1 ? "unsaved edit" : "unsaved edits"],
    [composer?.text.trim() ? 1 : 0, "unsaved comment"],
  ] as const;
  const said = counts.flatMap(([count, what]) => (count > 0 ? [`${count} ${what}`] : []));
  return said.length > 0 ? `${said.join(" · ")} won't be sent.` : null;
}

const STATES: Record<NewReview["state"], string> = {
  COMMENTED: "Commented",
  APPROVED: "Approved",
  CHANGES_REQUESTED: "Requested changes",
  DISMISSED: "Dismissed",
};

/** "Commented with 2 comments, 3 min ago". */
export function newReviewLine({ state, comments, submittedAt }: NewReview, now: number): string {
  const count = comments === 1 ? "1 comment" : `${comments} comments`;
  const when = submittedAt ? `, ${updatedAgo(Date.parse(submittedAt), now)}` : "";
  return `${STATES[state]} with ${count}${when}`;
}
