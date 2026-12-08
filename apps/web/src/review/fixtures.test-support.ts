// Runs and drafts for the AI review tests.
import type { DraftComment, DraftSource, ReviewRun } from "@okaybox/contracts";

export const ref = (number = 1) => ({ owner: "a", repo: "r", number });

export const file = (path: string) => ({ path, additions: 1, deletions: 0 });

export const run = (change: Partial<ReviewRun> = {}): ReviewRun => ({
  id: "r1",
  ref: ref(),
  reviewer: "one",
  label: "One",
  headSha: "h1",
  status: "running",
  startedAt: 1000,
  coverage: { reviewed: [file("a.ts")], skipped: [] },
  ...change,
});

export const source = (label: string): DraftSource => ({
  reviewer: label.toLowerCase(),
  label,
  severity: "high",
  category: "bug",
  title: "T",
  body: "B",
});

export const draft = (id: string, change: Partial<DraftComment> = {}): DraftComment => ({
  id,
  ref: ref(),
  headSha: "h1",
  path: "a.ts",
  side: "RIGHT",
  line: 4,
  lines: ["old"],
  severity: "high",
  title: id,
  body: `${id} body`,
  sources: [source("One")],
  status: "pending",
  edited: false,
  createdAt: 1,
  ...change,
});

export const summary = {
  added: 0,
  alreadyInDrafts: 0,
  hiddenByDiscards: 0,
  onGitHub: 0,
  outsideDiff: 0,
  text: "",
};
