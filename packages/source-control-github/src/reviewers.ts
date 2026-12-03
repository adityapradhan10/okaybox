// The PR's reviewers and labels as the PR detail query returns them: who is asked, where each
// reviewer's latest review stands, and the labels with their colours.
import type { PrLabel, PrReviewer, ReviewerState } from "@okaybox/contracts";

import { present, type Login } from "./threads.ts";

/** Avatars at twice the largest size shown, for sharp edges on a high-density screen. */
export const PERSON = "login avatarUrl(size: 64)";

export const REVIEWERS_FIELDS = `reviewRequests(first: 20) { nodes { requestedReviewer {
      typename: __typename
      ... on User { ${PERSON} } ... on Bot { ${PERSON} } ... on Mannequin { ${PERSON} }
      ... on Team { slug avatarUrl(size: 64) organization { login } }
    } } }
    latestReviews(first: 100) { nodes { state author { ${PERSON} } } }
    labels(first: 20) { nodes { name color } }`;

interface RequestedNode {
  typename: string;
  login?: string;
  avatarUrl?: string | null;
  slug?: string;
  organization?: { login: string } | null;
}

interface ReviewNode {
  state: string;
  author: Login | null;
}

export interface ReviewersNode {
  author: Login | null;
  reviewRequests: { nodes: Array<{ requestedReviewer: RequestedNode | null } | null> } | null;
  latestReviews: { nodes: Array<ReviewNode | null> } | null;
  latestOpinionatedReviews: { nodes: Array<ReviewNode | null> };
  labels: { nodes: Array<PrLabel | null> } | null;
}

const STATES: Record<string, ReviewerState> = {
  APPROVED: "approved",
  CHANGES_REQUESTED: "changes_requested",
  COMMENTED: "commented",
  DISMISSED: "dismissed",
};

function requested(node: RequestedNode): PrReviewer | null {
  if (node.typename === "Team") {
    if (!node.slug || !node.organization) return null;
    const login = `${node.organization.login}/${node.slug}`;
    return { login, avatarUrl: node.avatarUrl ?? "", team: true, state: "pending" };
  }
  if (!node.login) return null;
  return { login: node.login, avatarUrl: node.avatarUrl ?? "", team: false, state: "pending" };
}

/** Each reviewer's latest review, an approval or a request for changes over a later comment. */
function reviewed(node: ReviewersNode): PrReviewer[] {
  const latest = new Map<string, PrReviewer>();
  const add = (review: ReviewNode) => {
    const state = STATES[review.state];
    const login = review.author?.login;
    if (!state || !login) return;
    latest.set(login, { login, avatarUrl: review.author?.avatarUrl ?? "", team: false, state });
  };
  present(node.latestReviews?.nodes ?? []).forEach(add);
  present(node.latestOpinionatedReviews.nodes).forEach(add);
  return [...latest.values()];
}

/** Requested reviewers first, then those who reviewed and aren't asked again; never the author. */
export function toReviewers(node: ReviewersNode): PrReviewer[] {
  const asked = present(node.reviewRequests?.nodes ?? []).flatMap(({ requestedReviewer }) =>
    requestedReviewer ? (requested(requestedReviewer) ?? []) : [],
  );
  const askedLogins = new Set(asked.map((reviewer) => reviewer.login));
  const done = reviewed(node).filter(
    (reviewer) => !askedLogins.has(reviewer.login) && reviewer.login !== node.author?.login,
  );
  return [...asked, ...done];
}

export const toLabels = (node: ReviewersNode): PrLabel[] =>
  present(node.labels?.nodes ?? []).map(({ name, color }) => ({ name, color }));
