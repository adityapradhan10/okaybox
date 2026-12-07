import type { FilePatch } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { firstChange, hunkOfLine, inPatch, rangeOf, selectionOf } from "./lines.ts";

const patch = (text: string | null): FilePatch => ({ path: "a.ts", patch: text, tooLarge: false });

// Two hunks: lines 2–3 added after line 1, and line 21 replaced with line 22.
const file = patch(
  [
    "@@ -1,2 +1,4 @@",
    " one",
    "+two",
    "+three",
    " four",
    "@@ -20,3 +22,3 @@",
    " twenty",
    "-old",
    "+new",
    " end",
  ].join("\n"),
);

describe("rangeOf", () => {
  it("reads the lines the viewer picked, either way round", () => {
    expect(rangeOf("a.ts", { start: 3, side: "additions", end: 2 })).toEqual({
      path: "a.ts",
      side: "RIGHT",
      line: 2,
      endLine: 3,
    });
    expect(rangeOf("a.ts", { start: 21, side: "deletions", end: 21 })).toEqual({
      path: "a.ts",
      side: "LEFT",
      line: 21,
    });
  });

  it("keeps only the line a pick across sides ended on", () => {
    const picked = { start: 21, side: "deletions", end: 23, endSide: "additions" } as const;
    expect(rangeOf("a.ts", picked)).toEqual({ path: "a.ts", side: "RIGHT", line: 23 });
  });

  it("turns back into the same selection", () => {
    const range = { path: "a.ts", side: "LEFT", line: 20, endLine: 21 } as const;
    expect(rangeOf("a.ts", selectionOf(range))).toEqual(range);
  });
});

describe("inPatch", () => {
  it.each([
    [{ side: "RIGHT", line: 2, endLine: 3 }, true],
    [{ side: "RIGHT", line: 4 }, true],
    [{ side: "LEFT", line: 21 }, true],
    [{ side: "RIGHT", line: 4, endLine: 22 }, false],
    [{ side: "LEFT", line: 2 }, true],
    [{ side: "LEFT", line: 5 }, false],
    [{ side: "RIGHT", line: 30 }, false],
  ] as const)("%o is in the patch: %s", (at, inside) => {
    expect(inPatch(file, { path: "a.ts", ...at })).toBe(inside);
  });

  it("has nothing for a file without lines", () => {
    expect(inPatch(patch(null), { path: "a.ts", side: "RIGHT", line: 1 })).toBe(false);
    expect(inPatch(undefined, { path: "a.ts", side: "RIGHT", line: 1 })).toBe(false);
  });
});

describe("firstChange", () => {
  it("is the hunk's first added line, else its first deleted one", () => {
    expect(firstChange(file, 0)).toEqual({ path: "a.ts", side: "RIGHT", line: 2 });
    expect(firstChange(file, 1)).toEqual({ path: "a.ts", side: "RIGHT", line: 23 });
    const deleted = patch("@@ -5,2 +5,1 @@\n keep\n-gone");
    expect(firstChange(deleted, 0)).toEqual({ path: "a.ts", side: "LEFT", line: 6 });
  });

  it("is nothing without a change or a hunk", () => {
    expect(firstChange(patch("@@ -1,1 +1,1 @@\n same"), 0)).toBeNull();
    expect(firstChange(file, 2)).toBeNull();
    expect(firstChange(patch(null), 0)).toBeNull();
  });
});

describe("hunkOfLine", () => {
  it.each([
    ["RIGHT", 3, 0],
    ["RIGHT", 23, 1],
    ["LEFT", 21, 1],
    ["LEFT", 2, 0],
  ] as const)("puts %s %i in hunk %i", (side, line, hunk) => {
    expect(hunkOfLine(file, side, line)).toBe(hunk);
  });

  it("is the first hunk without a patch", () => {
    expect(hunkOfLine(undefined, "RIGHT", 9)).toBe(0);
  });
});
