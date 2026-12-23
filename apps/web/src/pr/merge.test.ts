import type { CheckRun, MergeState, PullRequest } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import {
  approvalsSummary,
  checkDuration,
  checksSummary,
  checkTally,
  mergeStatus,
  shortSha,
  threadsSummary,
} from "./merge.ts";

const merge = (overrides: Partial<MergeState> = {}): MergeState => ({
  checks: { passed: 12, failed: 0, pending: 0 },
  checkRuns: [],
  unresolvedThreads: [],
  changesRequested: [],
  conflicts: false,
  approvals: 1,
  approvedBy: [],
  required: 1,
  ...overrides,
});

function pr(overrides: Partial<PullRequest> = {}, mergeState: Partial<MergeState> = {}) {
  const partial: Partial<PullRequest> = { state: "open", merge: merge(mergeState), ...overrides };
  return partial as PullRequest;
}

const check = (state: CheckRun["state"], overrides: Partial<CheckRun> = {}): CheckRun => ({
  name: state,
  source: "CI",
  state,
  description: null,
  startedAt: null,
  completedAt: null,
  url: null,
  ...overrides,
});

describe("mergeStatus", () => {
  it.each([
    [pr({ state: "merged" }, { checks: { passed: 0, failed: 3, pending: 0 } }), "merged"],
    [pr({ state: "closed" }), "closed"],
    [pr({}, { conflicts: true, checks: { passed: 0, failed: 1, pending: 0 } }), "conflicts"],
    [pr({}, { checks: { passed: 1, failed: 2, pending: 0 } }), "blocked: 2 checks failing."],
    [pr({}, { changesRequested: ["ana", "bo"] }), "blocked: Changes requested by ana, bo."],
    [pr({ state: "draft" }, { approvals: 0 }), "draft"],
    [pr({}, { approvals: 0 }), "waiting: Review required."],
    [pr({}, { approvals: 0, required: { reviewRequired: true } }), "waiting: Review required."],
    [pr({}, { checks: { passed: 1, failed: 0, pending: 1 } }), "waiting: Checks are running."],
    [pr({}, { conflicts: null }), "waiting: GitHub is checking for conflicts."],
    [pr(), "ready"],
    [pr({}, { approvals: 0, required: { reviewRequired: false } }), "ready"],
  ])("reads %#", (input, expected) => {
    const status = mergeStatus(input);
    const [kind, text] = expected.split(": ");
    expect(status.kind).toBe(kind);
    if (text) expect(status.text).toBe(text);
  });
});

describe("checks", () => {
  it("tallies every state, skipped included", () => {
    const runs = [check("failed"), check("passed"), check("passed"), check("skipped")];
    expect(checkTally(runs)).toEqual({ passed: 2, failed: 1, pending: 0, skipped: 1 });
  });

  it.each([
    [[check("failed"), check("pending"), check("passed")], "1 failing/danger"],
    [[check("pending"), check("passed")], "1 running/warning"],
    [[check("passed"), check("skipped")], "1 passed/success"],
    [[check("skipped")], "1 skipped/muted"],
    [[], "None/muted"],
  ])("sums up %#", (runs, expected) => {
    const { text, tone } = checksSummary(runs);
    expect(`${text}/${tone}`).toBe(expected);
  });

  it.each([
    ["2026-12-01T10:00:00Z", "2026-12-01T10:00:42Z", "42s"],
    ["2026-12-01T10:00:00Z", "2026-12-01T10:03:12Z", "3m 12s"],
    ["2026-12-01T10:00:00Z", "2026-12-01T11:04:30Z", "1h 4m"],
    ["2026-12-01T10:00:00Z", null, ""],
    [null, null, ""],
  ])("times %s to %s", (startedAt, completedAt, expected) => {
    expect(checkDuration(check("passed", { startedAt, completedAt }))).toBe(expected);
  });
});

describe("threads and approvals", () => {
  it("counts open threads", () => {
    expect(threadsSummary(merge())).toEqual({ text: "None", tone: "success" });
    const open = merge({ unresolvedThreads: [{}, {}] as MergeState["unresolvedThreads"] });
    expect(threadsSummary(open)).toEqual({ text: "2 open", tone: "warning" });
  });

  it.each([
    [{ approvals: 1, required: 2 }, "1 of 2/warning"],
    [{ approvals: 2, required: 2 }, "2 of 2/success"],
    [{ approvals: 0, required: { reviewRequired: true } }, "Review required/warning"],
    [{ approvals: 1, required: { reviewRequired: true } }, "1, more needed/warning"],
    [{ approvals: 0, required: { reviewRequired: false } }, "None/muted"],
    [{ approvals: 3, required: { reviewRequired: false } }, "3/success"],
  ] as const)("reads %o", (overrides, expected) => {
    const { text, tone } = approvalsSummary(merge(overrides as Partial<MergeState>));
    expect(`${text}/${tone}`).toBe(expected);
  });

  it("shortens a commit", () => {
    expect(shortSha("0123456789abcdef")).toBe("0123456");
  });
});
