import type { ChangedFile, FilePatch, PullRequestDiff, ReviewThread } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { drawn, kindAt, placeNotes, placeThreads, rowsOf, sameLayout } from "./rows.ts";

const file = (path: string, additions = 1): ChangedFile => ({
  path,
  additions,
  deletions: 0,
  viewed: false,
  threads: 0,
});
const patch = (path: string, text: string | null = "@@", tooLarge = false): FilePatch => ({
  path,
  patch: text,
  tooLarge,
});

const files = [
  file("a.ts"),
  file("limit.ts", 5000),
  file("large.ts", 5001),
  file("huge.ts", 9000),
  file("logo.png", 0),
  file("missing.ts"),
];
const diff: PullRequestDiff = {
  ref: { owner: "acme", repo: "web", number: 7 },
  baseSha: "b",
  headSha: "h",
  files: [
    patch("logo.png", null),
    patch("a.ts"),
    patch("limit.ts"),
    patch("large.ts"),
    patch("huge.ts", null, true),
  ],
};

describe("rowsOf", () => {
  it("keeps the file list's order and says how each file shows", () => {
    expect(rowsOf(files, diff).map((row) => `${row.file.path} ${row.kind}`)).toEqual([
      "a.ts lines",
      "limit.ts lines",
      "large.ts large",
      "huge.ts too-large",
      "logo.png no-lines",
      "missing.ts too-large",
    ]);
  });

  it("answers for one file once the diff is here", () => {
    expect(kindAt(files, diff, "large.ts")).toBe("large");
    expect(kindAt(files, null, "large.ts")).toBeNull();
    expect(kindAt(files, diff, null)).toBeNull();
  });
});

describe("sameLayout", () => {
  it("ignores the viewed flag and threads, and nothing else the diff shows", () => {
    const marked = files.map((entry, i) =>
      i === 0 ? { ...entry, viewed: true, threads: 2 } : entry,
    );
    expect(sameLayout(files, marked)).toBe(true);
    expect(sameLayout(files, files.slice(1))).toBe(false);
    expect(sameLayout(files, [file("b.ts"), ...files.slice(1)])).toBe(false);
    expect(sameLayout(files, [file("a.ts", 2), ...files.slice(1)])).toBe(false);
    expect(sameLayout(files, [{ ...file("a.ts"), deletions: 1 }, ...files.slice(1)])).toBe(false);
  });
});

const thread = (overrides: Partial<ReviewThread>): ReviewThread => ({
  author: "li",
  path: "a.ts",
  line: 10,
  side: "RIGHT",
  resolved: false,
  outdated: false,
  body: "Why?",
  createdAt: "2026-12-01T00:00:00Z",
  replies: 0,
  firstReplies: [],
  url: "u",
  ...overrides,
});

describe("placeThreads", () => {
  const hunk = { additionStart: 10, additionCount: 5, deletionStart: 20, deletionCount: 2 };
  const place = (overrides: Partial<ReviewThread>) =>
    placeThreads([thread(overrides)], [hunk]).map((at) => `${at.side} ${at.lineNumber}`);

  it.each([
    [{ line: 10 }, ["additions 10"]],
    [{ line: 14, resolved: true }, ["additions 14"]],
    [{ line: 15 }, ["additions 0"]],
    [{ line: 21, side: "LEFT" }, ["deletions 21"]],
    [{ line: 10, side: "LEFT" }, ["additions 0"]],
    [{ line: null }, ["additions 0"]],
    [{ line: null, resolved: true }, []],
  ] as const)("puts %o at %o", (overrides, at) => {
    expect(place(overrides)).toEqual(at);
  });
});

describe("placeNotes", () => {
  const hunk = { additionStart: 10, additionCount: 5, deletionStart: 20, deletionCount: 2 };
  const draft = { kind: "draft", id: "d1" } as const;

  it("puts a draft under the last line it's on, and leaves out one off the diff", () => {
    const placed = placeNotes(
      [
        { side: "RIGHT", line: 10, endLine: 12, note: draft },
        { side: "LEFT", line: 21, note: { kind: "composer" } },
        { side: "RIGHT", line: 30, note: draft },
      ],
      [hunk],
    );
    expect(placed).toEqual([
      { side: "additions", lineNumber: 12, metadata: { note: draft } },
      { side: "deletions", lineNumber: 21, metadata: { note: { kind: "composer" } } },
    ]);
  });
});

const note = (id: string, lineNumber = 1) =>
  ({ side: "additions", lineNumber, metadata: { note: { kind: "draft", id } } }) as const;

const shown = (annotations = [note("d1")], fileDiff = "lines") => ({
  id: "a.ts",
  fileDiff,
  collapsed: false,
  annotations,
});

describe("drawn", () => {
  it("keeps a file's version while its lines and notes stay put", () => {
    const first = drawn(shown(), undefined);
    expect(first.item.version).toBe(1);
    expect(drawn(shown(), first)).toBe(first);
  });

  it("gives a new version when a note comes, goes or moves, or the lines change", () => {
    const first = drawn(shown(), undefined);
    expect(drawn(shown([note("d1"), note("d2")]), first).item.version).toBe(2);
    expect(drawn(shown([]), first).item.version).toBe(2);
    expect(drawn(shown([note("d1", 2)]), first).item.version).toBe(2);
    expect(drawn(shown(undefined, "other"), first).item.version).toBe(2);
    expect(drawn({ ...shown(), collapsed: true }, first).item.version).toBe(2);
  });
});
