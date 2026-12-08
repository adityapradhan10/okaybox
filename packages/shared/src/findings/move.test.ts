import { describe, expect, it } from "vitest";

import { lineHashes, moveDraft, sideLines } from "./move.ts";

const PATCH = [
  "@@ -1,4 +1,5 @@",
  " import { db } from './db';",
  "-const limit = 10;",
  "+const limit = 20;",
  "+const offset = 0;",
  " ",
  " export function list() {",
  "@@ -20,2 +21,3 @@ export function list() {",
  "   return db.all();",
  "+  // done",
  " }",
  "\\ No newline at end of file",
].join("\n");

describe("sideLines", () => {
  it("numbers context and added lines on RIGHT", () => {
    expect([...sideLines(PATCH, "RIGHT").entries()]).toEqual([
      [1, "import { db } from './db';"],
      [2, "const limit = 20;"],
      [3, "const offset = 0;"],
      [4, ""],
      [5, "export function list() {"],
      [21, "  return db.all();"],
      [22, "  // done"],
      [23, "}"],
    ]);
  });

  it("numbers context and deleted lines on LEFT", () => {
    expect([...sideLines(PATCH, "LEFT").keys()]).toEqual([1, 2, 3, 4, 20, 21]);
    expect(sideLines(PATCH, "LEFT").get(2)).toBe("const limit = 10;");
  });
});

describe("moveDraft", () => {
  const before = new Map([
    [10, "if (!user) {"],
    [11, "  return null;"],
    [12, "}"],
  ]);
  const draft = {
    line: 10,
    endLine: 11,
    hashes: lineHashes({ line: 10, endLine: 11 }, before) ?? [],
  };

  it("moves to the same lines, ignoring indentation", () => {
    const after = new Map([
      [30, "    if (!user) {"],
      [31, "      return null;"],
    ]);
    expect(moveDraft(draft, after)).toEqual({ line: 30, endLine: 31 });
    expect(moveDraft({ line: 11, hashes: draft.hashes.slice(1) }, after)).toEqual({ line: 31 });
  });

  it("picks the copy nearest the old position", () => {
    const after = new Map([
      [2, "if (!user) {"],
      [3, "return null;"],
      [14, "if (!user) {"],
      [15, "return null;"],
    ]);
    expect(moveDraft(draft, after)).toEqual({ line: 14, endLine: 15 });
  });

  it("is outdated when the code changed or left the diff", () => {
    expect(
      moveDraft(
        draft,
        new Map([
          [10, "if (!user) {"],
          [11, "  return undefined;"],
        ]),
      ),
    ).toBeNull();
    expect(moveDraft(draft, new Map())).toBeNull();
    expect(moveDraft({ line: 1, hashes: [] }, before)).toBeNull();
  });

  it("has no hashes for lines outside the diff", () => {
    expect(lineHashes({ line: 12, endLine: 13 }, before)).toBeNull();
  });
});
