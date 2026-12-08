import { describe, expect, it } from "vitest";

import { isDraftChange, isId, isNewComment, isPostReview, isReviewerIds } from "./input.ts";

describe("renderer input", () => {
  it("takes a short list of reviewer ids", () => {
    expect(isReviewerIds(["claude", "codex"])).toBe(true);
    expect(isReviewerIds([])).toBe(true);
    expect(isReviewerIds("claude")).toBe(false);
    expect(isReviewerIds([1])).toBe(false);
    expect(isReviewerIds(Array.from({ length: 17 }, () => "x"))).toBe(false);
  });

  it("takes ids main hands out, never a path", () => {
    expect(isId("6f1c2d3e-0000-4000-8000-000000000000")).toBe(true);
    expect(isId("../drafts")).toBe(false);
    expect(isId("")).toBe(false);
    expect(isId(7)).toBe(false);
  });

  it.each([
    [{ body: "Cap it at 50." }, true],
    [{ status: "approved" }, true],
    [{ status: "pending" }, true],
    [{ status: "discarded" }, true],
    [{ status: "posted" }, false],
    [{ status: "hidden" }, false],
    [{ body: "   " }, false],
    [{ body: "x".repeat(65_537) }, false],
    [{ body: "x", status: "approved" }, false],
    [{}, false],
    [null, false],
    ["approved", false],
  ])("%j is a change: %s", (change, ok) => {
    expect(isDraftChange(change)).toBe(ok);
  });

  const comment = { path: "src/a.ts", side: "RIGHT", line: 4, body: "Why?" };

  it.each([
    [comment, true],
    [{ ...comment, side: "LEFT", endLine: 6 }, true],
    [{ ...comment, endLine: 4 }, false],
    [{ ...comment, endLine: 3 }, false],
    [{ ...comment, line: 0 }, false],
    [{ ...comment, line: 1.5 }, false],
    [{ ...comment, side: "BOTH" }, false],
    [{ ...comment, path: "" }, false],
    [{ ...comment, body: " " }, false],
    [{ ...comment, body: "x".repeat(65_537) }, false],
    [{ ...comment, severity: "high" }, false],
    [null, false],
  ])("%j is a comment: %s", (value, ok) => {
    expect(isNewComment(value)).toBe(ok);
  });
});

describe("isPostReview", () => {
  const good = {
    event: "APPROVE",
    summary: "",
    headSha: "a".repeat(40),
    drafts: [{ id: "d1", text: "x" }],
  };

  it("takes a review with or without drafts", () => {
    expect(isPostReview(good)).toBe(true);
    expect(isPostReview({ ...good, drafts: [] })).toBe(true);
    expect(isPostReview({ ...good, sendAgain: true })).toBe(true);
  });

  it.each([
    null,
    { ...good, event: "PENDING" },
    { ...good, summary: "x".repeat(65_537) },
    { ...good, headSha: "main" },
    { ...good, drafts: undefined },
    { ...good, drafts: [null] },
    { ...good, drafts: [{ id: "../x", text: "x" }] },
    { ...good, sendAgain: "yes" },
  ])("refuses %o", (value) => {
    expect(isPostReview(value)).toBe(false);
  });
});
