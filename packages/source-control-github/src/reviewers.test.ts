import { describe, expect, it } from "vitest";

import { toLabels, toReviewers, type ReviewersNode } from "./reviewers.ts";

const avatar = (n: number) => `https://avatars.githubusercontent.com/u/${n}`;

const node = (overrides: Partial<ReviewersNode> = {}): ReviewersNode => ({
  author: { login: "dev" },
  reviewRequests: { nodes: [] },
  latestReviews: { nodes: [] },
  latestOpinionatedReviews: { nodes: [] },
  labels: { nodes: [] },
  ...overrides,
});

describe("toReviewers", () => {
  it("lists requested users and teams first, as pending", () => {
    const reviewers = toReviewers(
      node({
        reviewRequests: {
          nodes: [
            { requestedReviewer: { typename: "User", login: "li", avatarUrl: avatar(1) } },
            {
              requestedReviewer: {
                typename: "Team",
                slug: "web",
                avatarUrl: avatar(2),
                organization: { login: "acme" },
              },
            },
            { requestedReviewer: { typename: "Team", slug: "lost", organization: null } },
            { requestedReviewer: null },
            null,
          ],
        },
      }),
    );
    expect(reviewers).toEqual([
      { login: "li", avatarUrl: avatar(1), team: false, state: "pending" },
      { login: "acme/web", avatarUrl: avatar(2), team: true, state: "pending" },
    ]);
  });

  it("gives each reviewer their latest review, an approval over a later comment", () => {
    const reviewers = toReviewers(
      node({
        latestReviews: {
          nodes: [
            { state: "COMMENTED", author: { login: "a", avatarUrl: avatar(3) } },
            { state: "COMMENTED", author: { login: "c" } },
            { state: "DISMISSED", author: { login: "d" } },
            { state: "PENDING", author: { login: "e" } },
            { state: "COMMENTED", author: null },
          ],
        },
        latestOpinionatedReviews: {
          nodes: [
            { state: "APPROVED", author: { login: "a", avatarUrl: avatar(3) } },
            { state: "CHANGES_REQUESTED", author: { login: "b" } },
          ],
        },
      }),
    );
    expect(reviewers.map(({ login, state }) => [login, state])).toEqual([
      ["a", "approved"],
      ["c", "commented"],
      ["d", "dismissed"],
      ["b", "changes_requested"],
    ]);
  });

  it("shows someone asked again as pending, and leaves out the author's own comments", () => {
    const reviewers = toReviewers(
      node({
        reviewRequests: { nodes: [{ requestedReviewer: { typename: "User", login: "li" } }] },
        latestReviews: {
          nodes: [
            { state: "CHANGES_REQUESTED", author: { login: "li" } },
            { state: "COMMENTED", author: { login: "dev" } },
          ],
        },
      }),
    );
    expect(reviewers).toEqual([{ login: "li", avatarUrl: "", team: false, state: "pending" }]);
  });

  it("copes with connections GitHub left out", () => {
    expect(toReviewers(node({ reviewRequests: null, latestReviews: null }))).toEqual([]);
    expect(toLabels(node({ labels: null }))).toEqual([]);
  });
});

describe("toLabels", () => {
  it("keeps each label's name and colour", () => {
    const labels = toLabels(
      node({ labels: { nodes: [{ name: "size:L", color: "d73a4a" }, null] } }),
    );
    expect(labels).toEqual([{ name: "size:L", color: "d73a4a" }]);
  });
});
