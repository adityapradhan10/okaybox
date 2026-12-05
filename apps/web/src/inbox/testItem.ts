// One inbox item for tests, a review request with nothing set.
import type { InboxItem } from "@okaybox/contracts";

export const testItem: InboxItem = {
  ref: { owner: "acme", repo: "web", number: 0 },
  title: "t",
  author: "dev",
  authorIsBot: false,
  url: "u",
  isDraft: false,
  headSha: "s",
  additions: 0,
  deletions: 0,
  changedFiles: 0,
  checks: "none",
  own: false,
  requestedAt: "2026-11-01T00:00:00Z",
  requestedAtApproximate: false,
  updatedAt: "2026-11-02T00:00:00Z",
  reviewDecision: null,
  reviewers: [],
  assignees: [],
};
