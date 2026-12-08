// What a review takes: which drafts go with it, and what it still needs. The post sheet and main
// both read this, so what the viewer sees is what main sends.

interface Sendable {
  status: string;
  headSha: string;
  outdatedOn?: string;
}

/** Only approved drafts whose lines are on the commit the review is posted on. */
export const isSendable = (draft: Sendable, headSha: string | null): boolean =>
  draft.status === "approved" && draft.outdatedOn === undefined && draft.headSha === headSha;

/**
 * What to do before this review can be sent, or null when it's ready. Requesting changes always
 * needs a summary. GitHub refuses a comment that has neither a summary nor drafts.
 */
export function missingFrom(review: {
  event: "COMMENT" | "APPROVE" | "REQUEST_CHANGES";
  summary: string;
  drafts: number;
}): string | null {
  if (review.event === "APPROVE" || review.summary.trim() !== "") return null;
  if (review.event === "REQUEST_CHANGES") return "Write a summary that says what should change.";
  return review.drafts > 0 ? null : "Approve a draft or write a summary first.";
}
