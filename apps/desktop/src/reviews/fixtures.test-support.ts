// A small PR and findings on it, for the reviews tests.
import type { FilePatch, PullRequest, PullRequestRef, ReviewThread } from "@okaybox/contracts";
import type { Finding } from "@okaybox/reviewer-core";

export const ref = (number = 7): PullRequestRef => ({ owner: "acme", repo: "web", number });

export const HEAD = "a".repeat(40);

/** src/list.ts: lines 2 and 3 are new on the right. */
export const files: FilePatch[] = [
  {
    path: "src/list.ts",
    tooLarge: false,
    patch: [
      "@@ -1,5 +1,6 @@",
      ' import { fetchAll } from "./api";',
      "-const limit = 10;",
      "+const limit = 100;",
      "+const offset = limit * 2;",
      " export function run() {",
      "   return fetchAll(limit);",
      " }",
    ].join("\n"),
  },
];

export const finding = (title: string, change: Partial<Finding> = {}): Finding => ({
  file: "src/list.ts",
  line: 2,
  side: "RIGHT",
  severity: "medium",
  category: "correctness",
  title,
  body: `${title}. The page size is now ten times larger than the API allows.`,
  ...change,
});

export const thread = (body: string, line: number | null = 3): ReviewThread => ({
  author: "octo",
  path: "src/list.ts",
  line,
  side: "RIGHT",
  resolved: false,
  outdated: false,
  body,
  createdAt: "2026-12-01T00:00:00Z",
  replies: 0,
  firstReplies: [],
  url: `https://github.com/acme/web/pull/7#discussion_r${line ?? 0}`,
});

export const pullRequest = (threads: ReviewThread[] = []): PullRequest => ({
  ref: ref(),
  id: "PR_1",
  title: "Raise the page size",
  body: "",
  author: "octo",
  authorAvatar: "",
  state: "open",
  commits: [],
  commitCount: 0,
  url: "https://github.com/acme/web/pull/7",
  baseRef: "main",
  headRef: "page-size",
  baseSha: "b".repeat(40),
  headSha: HEAD,
  isDraft: false,
  additions: 2,
  deletions: 1,
  changedFiles: 1,
  merge: {
    checks: { passed: 0, failed: 0, pending: 0 },
    unresolvedThreads: [],
    checkRuns: [],
    approvedBy: [],
    changesRequested: [],
    conflicts: false,
    approvals: 0,
    required: 0,
  },
  linkedIssues: [],
  files: [],
  threads,
  reviewers: [],
  labels: [],
});
