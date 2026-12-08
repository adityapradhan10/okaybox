import { describe, expect, it } from "vitest";

import { candidate, dice, lineGap, score, textSim, type Finding } from "./similarity.ts";

const at = (line: number, title: string, more: Partial<Finding> = {}): Finding => ({
  path: "src/api.ts",
  side: "RIGHT",
  line,
  title,
  body: "",
  ...more,
});

describe("textSim", () => {
  it("scores the same problem in other words as alike", () => {
    const a = {
      title: "Error swallowed in `saveUser`",
      body: "The catch block ignores the exception.",
    };
    const b = {
      title: "`saveUser` silently ignores failures",
      body: "Exceptions are caught and dropped.",
    };
    expect(textSim(a, b)).toBeGreaterThanOrEqual(0.35);
  });

  it("uses the body when the titles are worded apart", () => {
    const a = {
      title: "Token is never refreshed",
      body: "`refreshToken` is not called when the session expires.",
    };
    const b = {
      title: "Stale credentials after expiry",
      body: "refreshToken never runs once the session expires.",
    };
    expect(textSim(a, b)).toBeGreaterThan(
      Math.max(0.35, textSim({ ...a, body: "" }, { ...b, body: "" })),
    );
  });

  it("scores titles naming different code in backticks as 0", () => {
    expect(
      textSim(
        { title: "Missing validation for `limit`", body: "" },
        { title: "Missing validation for `offset`", body: "" },
      ),
    ).toBe(0);
  });

  it("scores two empty texts as 0", () => {
    expect(dice(new Set(), new Set())).toBe(0);
  });
});

describe("candidate", () => {
  it("needs the same file and side within 6 lines", () => {
    expect(candidate(at(10, "Token leak"), at(16, "Token leaks"))).not.toBeNull();
    expect(candidate(at(10, "Token leak"), at(17, "Token leaks"))).toBeNull();
    expect(candidate(at(10, "Token leak"), at(10, "Token leaks", { side: "LEFT" }))).toBeNull();
    expect(candidate(at(10, "Token leak"), at(10, "Token leaks", { path: "src/b.ts" }))).toBeNull();
  });

  it("measures the gap between line ranges, 0 when they overlap", () => {
    expect(lineGap(at(10, "a", { endLine: 20 }), at(15, "b"))).toBe(0);
    expect(lineGap(at(10, "a", { endLine: 12 }), at(18, "b"))).toBe(6);
  });

  it("adds a small bonus for the same category, ignoring case", () => {
    const a = at(1, "Token leak", { category: "Security" });
    expect(score(a, at(1, "Token leak", { category: "security " }))).toBeCloseTo(1.05);
    expect(score(a, at(1, "Token leak", { category: "bug" }))).toBe(1);
    expect(score(at(1, "Token leak"), at(1, "Token leak"))).toBe(1);
  });
});
