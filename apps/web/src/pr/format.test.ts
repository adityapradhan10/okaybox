import type { InboxItem, PullRequest, ReviewThread } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import {
  commentParts,
  fileNotes,
  hasNewCommits,
  heading,
  threadPlace,
  viewedCount,
  visibleBody,
} from "./format.ts";

const thread = (overrides: Partial<ReviewThread> = {}): ReviewThread => ({
  author: "li",
  path: "src/webhooks/retry.ts",
  line: 58,
  side: "RIGHT",
  resolved: false,
  outdated: false,
  body: "Why?",
  createdAt: "2026-12-01T12:00:00Z",
  replies: 0,
  firstReplies: [],
  url: "u",
  ...overrides,
});

describe("threads", () => {
  it("names the file and line", () => {
    expect(threadPlace(thread())).toBe("retry.ts:58");
    expect(threadPlace(thread({ path: "README.md", line: null, outdated: true }))).toBe(
      "README.md (outdated)",
    );
    expect(threadPlace(thread({ path: "README.md", line: null }))).toBe("README.md");
  });
});

describe("thread comments", () => {
  const suggested = "Use the constant.\n\n```suggestion\nconst limit = MAX;\n```\n";

  it("splits a comment into its text and suggested lines, without the blank lines around them", () => {
    expect(commentParts(suggested)).toEqual([
      { kind: "text", text: "Use the constant." },
      { kind: "suggestion", text: "const limit = MAX;" },
    ]);
  });
});

describe("visibleBody", () => {
  it("drops HTML comments", () => {
    expect(visibleBody("<!-- hint\n-->\nFixes #1\n<!-- x -->")).toBe("Fixes #1");
  });
});

const sample: PullRequest = {
  ref: { owner: "acme", repo: "web", number: 7 },
  id: "PR_1",
  title: "t",
  body: "",
  author: "dev",
  authorAvatar: "",
  state: "open",
  commits: [],
  commitCount: 0,
  url: "u",
  baseRef: "main",
  headRef: "feature",
  baseSha: "b1",
  headSha: "h1",
  isDraft: false,
  additions: 0,
  deletions: 0,
  changedFiles: 0,
  merge: {
    checks: { passed: 0, failed: 0, pending: 0 },
    unresolvedThreads: [],
    checkRuns: [],
    approvedBy: [],
    changesRequested: [],
    conflicts: false,
    approvals: 0,
    required: { reviewRequired: false },
  },
  linkedIssues: [],
  files: [],
  threads: [],
  reviewers: [],
  labels: [],
};
const inboxItem: InboxItem = {
  ref: { owner: "a", repo: "r", number: 1 },
  title: "From inbox",
  author: "dev",
  authorIsBot: false,
  url: "u",
  isDraft: true,
  headSha: "h0",
  additions: 1,
  deletions: 1,
  changedFiles: 1,
  checks: "none",
  requestedAt: "2026-12-01T00:00:00Z",
  own: false,
  requestedAtApproximate: false,
  updatedAt: "2026-11-02T00:00:00Z",
  reviewDecision: null,
  reviewers: [],
  assignees: [],
};
const detail = sample;

describe("hasNewCommits", () => {
  it("is true only when GitHub reported a different head", () => {
    expect(hasNewCommits(detail, "h2")).toBe(true);
    expect(hasNewCommits(detail, "h1")).toBe(false);
    expect(hasNewCommits(detail, null)).toBe(false);
    expect(hasNewCommits(null, "h2")).toBe(false);
  });
});

describe("heading", () => {
  const item = inboxItem;

  it("paints from the inbox until the detail arrives", () => {
    expect(heading(item, null)).toMatchObject({
      title: "From inbox",
      number: 1,
      state: "draft",
      isDraft: true,
      branches: null,
    });
    expect(heading(item, { ...detail, title: "Fresh" })).toMatchObject({
      title: "Fresh",
      state: "open",
      branches: { head: "feature", base: "main" },
    });
    expect(heading(null, null)).toBeNull();
  });
});

describe("viewedCount", () => {
  it("counts viewed files", () => {
    const file = { path: "a", additions: 0, deletions: 0, threads: 0 };
    expect(
      viewedCount([
        { ...file, viewed: true },
        { ...file, viewed: false },
      ]),
    ).toBe(1);
  });
});

const withThreads = (threads: number) => ({
  path: "a.ts",
  additions: 1,
  deletions: 0,
  viewed: false,
  threads,
});

describe("fileNotes", () => {
  it.each([
    [0, 0, ""],
    [1, 0, "1 draft"],
    [0, 2, "2 threads"],
    [3, 1, "3 drafts · 1 thread"],
  ])("%i drafts and %i threads read %j", (drafts, threads, text) => {
    expect(fileNotes(withThreads(threads), drafts)).toBe(text);
  });
});
