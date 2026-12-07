import type { ChangedFile, FilePatch, PullRequestDiff } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { endsOf, hunkAt, neighbourOf, type DiffPosition, type Shown } from "./position.ts";

const file = (path: string, additions = 1): ChangedFile => ({
  path,
  additions,
  deletions: 0,
  viewed: false,
  threads: 0,
});
const hunks = (n: number) =>
  Array.from({ length: n }, (_, i) => `@@ -${i * 10 + 1},1 +${i * 10 + 1},1 @@\n-a @@ x\n+b`).join(
    "\n",
  );
const patch = (path: string, text: string | null, tooLarge = false): FilePatch => ({
  path,
  patch: text,
  tooLarge,
});

const files = [file("a.ts"), file("bin.png", 0), file("big.ts", 6000), file("c.ts")];
const diff: PullRequestDiff = {
  ref: { owner: "acme", repo: "web", number: 7 },
  baseSha: "b",
  headSha: "h",
  files: [
    patch("a.ts", hunks(3)),
    patch("bin.png", null),
    patch("big.ts", hunks(4)),
    patch("c.ts", hunks(2)),
  ],
};
const shown = (expanded: string[] = []): Shown => ({ files, diff, expanded: new Set(expanded) });
const at = (path: string, hunk = 0): DiffPosition => ({ path, hunk });

const hunk = (from: DiffPosition, step: 1 | -1, expanded?: string[]) =>
  neighbourOf(shown(expanded), from, { unit: "hunk", step });
const fileStep = (from: DiffPosition, step: 1 | -1) =>
  neighbourOf({ ...shown(), diff: null }, from, { unit: "file", step });

describe("neighbourOf", () => {
  it("moves hunk by hunk inside a file, then on to the next file", () => {
    expect(hunk(at("a.ts"), 1)).toEqual(at("a.ts", 1));
    expect(hunk(at("a.ts", 2), 1)).toEqual(at("bin.png"));
  });

  it("stops once on a file without lines, and on a collapsed large file", () => {
    expect(hunk(at("bin.png"), 1)).toEqual(at("big.ts"));
    expect(hunk(at("big.ts"), 1)).toEqual(at("c.ts"));
    expect(hunk(at("big.ts"), 1, ["big.ts"])).toEqual(at("big.ts", 1));
  });

  it("goes back to the previous file's last hunk", () => {
    expect(hunk(at("c.ts"), -1)).toEqual(at("big.ts"));
    expect(hunk(at("c.ts"), -1, ["big.ts"])).toEqual(at("big.ts", 3));
    expect(hunk(at("bin.png"), -1)).toEqual(at("a.ts", 2));
  });

  it("is null at either end, for an unknown file, and before the diff is here", () => {
    expect(hunk(at("a.ts"), -1)).toBeNull();
    expect(hunk(at("c.ts", 1), 1)).toBeNull();
    expect(hunk(at("gone.ts"), 1)).toBeNull();
    expect(
      neighbourOf({ ...shown(), diff: null }, at("a.ts"), { unit: "hunk", step: 1 }),
    ).toBeNull();
  });

  it("moves by file from any hunk, to the file's start, without the diff", () => {
    expect(fileStep(at("a.ts", 2), 1)).toEqual(at("bin.png"));
    expect(fileStep(at("c.ts", 1), -1)).toEqual(at("big.ts"));
    expect(fileStep(at("c.ts"), 1)).toBeNull();
    expect(fileStep(at("a.ts"), -1)).toBeNull();
  });

  it("treats a file missing from the diff as one stop", () => {
    const partial = { ...shown(), diff: { ...diff, files: [] } };
    expect(neighbourOf(partial, at("a.ts"), { unit: "hunk", step: 1 })).toEqual(at("bin.png"));
  });
});

const range = (additionStart: number, deletionStart: number) => ({
  additionStart,
  additionCount: 5,
  deletionStart,
  deletionCount: 5,
});

describe("hunkAt", () => {
  const ranges = [range(1, 1), range(20, 30), range(50, 60)];

  it.each([
    [undefined, 2],
    [{ lineNumber: 1 }, 0],
    [{ lineNumber: 25, side: "additions" }, 1],
    [{ lineNumber: 25, side: "deletions" }, 0],
    [{ lineNumber: 61, side: "deletions" }, 2],
    [{ lineNumber: 999 }, 2],
  ] as const)("puts %o in hunk %i", (line, index) => {
    expect(hunkAt(ranges, line)).toBe(index);
  });

  it("is 0 for a file without hunks", () => {
    expect(hunkAt([], { lineNumber: 3 })).toBe(0);
  });
});

const change = (additions: number, deletions: number) =>
  ({ type: "change", additions, deletions }) as const;
const context = { type: "context" } as const;

describe("endsOf", () => {
  it("starts on the added side after context, and ends on it", () => {
    expect(endsOf({ ...range(10, 20), hunkContent: [context, change(1, 1), context] })).toEqual({
      side: "additions",
      start: 10,
      endSide: "additions",
      end: 14,
    });
  });

  it("starts on a deleted line, and ends on one when nothing was added last", () => {
    expect(endsOf({ ...range(10, 20), hunkContent: [change(0, 2)] })).toEqual({
      side: "deletions",
      start: 20,
      endSide: "deletions",
      end: 24,
    });
  });
});
