// The merge box's data from the PR's query: checks, reviews and conflicts.
import type { CheckRun, Person, PullRequest, ReviewThread } from "@okaybox/contracts";

import { countChecks, orderChecks, toChecks, type CheckRollup } from "./checks.ts";
import { present, type Login } from "./threads.ts";

export interface MergeNode {
  mergeable: string;
  reviewDecision: string | null;
  baseRef: { branchProtectionRule: { requiredApprovingReviewCount: number | null } | null } | null;
  latestOpinionatedReviews: { nodes: Array<{ state: string; author: Login | null } | null> };
  statusCheckRollup: CheckRollup | null;
}

export const toPerson = (login: Login | null): Person => ({
  login: login?.login ?? "ghost",
  avatarUrl: login?.avatarUrl ?? "",
});

function requiredApprovals(node: MergeNode): PullRequest["merge"]["required"] {
  const count = node.baseRef?.branchProtectionRule?.requiredApprovingReviewCount;
  return typeof count === "number" && count > 0
    ? count
    : { reviewRequired: node.reviewDecision === "REVIEW_REQUIRED" };
}

/** `moreChecks`: the checks past the query's first 100. */
export function toMerge(
  node: MergeNode,
  unresolved: ReviewThread[],
  moreChecks: CheckRun[],
): PullRequest["merge"] {
  const reviews = present(node.latestOpinionatedReviews.nodes);
  const approved = reviews.filter((review) => review.state === "APPROVED");
  const firstChecks = toChecks(node.statusCheckRollup?.contexts.nodes ?? []);
  return {
    checks: countChecks(node.statusCheckRollup),
    checkRuns: orderChecks([...firstChecks, ...moreChecks]),
    unresolvedThreads: unresolved,
    changesRequested: reviews
      .filter((review) => review.state === "CHANGES_REQUESTED")
      .map((review) => review.author?.login ?? "ghost"),
    conflicts: node.mergeable === "UNKNOWN" ? null : node.mergeable === "CONFLICTING",
    approvals: approved.length,
    approvedBy: approved.map((review) => toPerson(review.author)),
    required: requiredApprovals(node),
  };
}
