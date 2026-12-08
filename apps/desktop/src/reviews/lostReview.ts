// Finding a review whose answer from GitHub was lost. It counts as found only when it's clearly
// there; otherwise the viewer is shown the reviews it could be, and decides.
// See docs/internals/04_github.md#posting-a-review.
import type { NewReview } from "@okaybox/contracts";
import type { OwnReview } from "@okaybox/source-control-github";
import { createHash } from "node:crypto";

import type { PostAttempt } from "./draftFiles.ts";

const STATE = {
  COMMENT: "COMMENTED",
  APPROVE: "APPROVED",
  REQUEST_CHANGES: "CHANGES_REQUESTED",
} as const;

export const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

/** The same texts, each as many times, as `hashes`. */
const sameTexts = (texts: readonly string[], hashes: readonly string[]) =>
  texts.map(hashOf).toSorted().join() === hashes.toSorted().join();

/**
 * The review `attempt` left on GitHub, if it's clearly there: new since, of its kind, with its
 * summary and every comment's text. A branch rule may have dismissed it already, and a force push
 * may have taken its commit. Anything less, and the viewer is asked.
 */
export const landedIn = (reviews: readonly OwnReview[], attempt: PostAttempt) =>
  reviews.find(
    (review) =>
      !attempt.before.includes(review.id) &&
      (review.state === STATE[attempt.event] || review.state === "DISMISSED") &&
      (review.headSha ?? attempt.headSha) === attempt.headSha &&
      hashOf(review.body) === attempt.summary &&
      review.commentCount === attempt.drafts.length &&
      sameTexts(
        review.comments,
        attempt.drafts.map(({ hash }) => hash),
      ),
  );

/** The viewer's reviews since the first try GitHub never answered: any of them could be it. */
export function newSince(
  reviews: readonly OwnReview[],
  [first]: readonly PostAttempt[],
): NewReview[] {
  const added = reviews.filter(({ id }) => !first?.before.includes(id));
  return added.flatMap(({ url, state, submittedAt, commentCount }) =>
    state === "PENDING" ? [] : [{ url, state, submittedAt, comments: commentCount }],
  );
}
