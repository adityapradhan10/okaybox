import { describe, expect, it } from "vitest";

import { compareDrafts, higherSeverity, type Ordered } from "./order.ts";

/** A draft raised by `reviewers` reviewers, at `where` ("path:line"). */
function d(
  name: string,
  reviewers: number,
  [severity, where = "a.ts:1"]: [Ordered["severity"], string?],
) {
  const [path = "", line = "0"] = where.split(":");
  return { name, reviewers, severity, path, line: Number(line) };
}

describe("compareDrafts", () => {
  it("orders by agreement, severity with the viewer's own after High, then file and line", () => {
    const drafts = [
      d("low", 1, ["low"]),
      d("own", 1, [null]),
      d("medium", 1, ["medium"]),
      d("agreed low", 2, ["low"]),
      d("high b.ts", 1, ["high", "b.ts:1"]),
      d("high a.ts:9", 1, ["high", "a.ts:9"]),
      d("high a.ts:2", 1, ["high", "a.ts:2"]),
      d("critical", 1, ["critical"]),
    ];
    expect(drafts.toSorted(compareDrafts).map((x) => x.name)).toEqual([
      "agreed low",
      "critical",
      "high a.ts:2",
      "high a.ts:9",
      "high b.ts",
      "own",
      "medium",
      "low",
    ]);
  });
});

describe("higherSeverity", () => {
  it("keeps the higher of two severities", () => {
    expect(higherSeverity("medium", "critical")).toBe("critical");
    expect(higherSeverity("high", "low")).toBe("high");
  });
});
