import type { ChangedFile } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { foldersOf, parentIndex, rowKey, treeRows, type TreeRow } from "./fileTree.ts";

const file = (path: string, additions = 1, viewed = false): ChangedFile => ({
  path,
  additions,
  deletions: 0,
  viewed,
  threads: 0,
});

const FILES = [
  file("apps/web/src/b.ts", 2, true),
  file("apps/web/src/a.ts", 3),
  file("apps/web/src/pr/c.ts", 4),
  file("README.md"),
  file("docs/x.md"),
];

const shape = (rows: TreeRow[]) =>
  rows.map(
    (row) => `${"  ".repeat(row.depth)}${row.kind === "folder" ? `${row.name}/` : row.name}`,
  );

describe("treeRows", () => {
  it("puts folders first, squashes single-folder chains and sorts by name", () => {
    expect(shape(treeRows(FILES, new Set()))).toEqual([
      "apps/web/src/",
      "  pr/",
      "    c.ts",
      "  a.ts",
      "  b.ts",
      "docs/",
      "  x.md",
      "README.md",
    ]);
  });

  it("adds up each folder's lines and viewed files", () => {
    const [top] = treeRows(FILES, new Set());
    expect(top).toMatchObject({ additions: 9, deletions: 0, files: 3, viewed: 1, open: true });
  });

  it("leaves out what's in a collapsed folder", () => {
    const rows = treeRows(FILES, new Set(["apps/web/src"]));
    expect(shape(rows)).toEqual(["apps/web/src/", "docs/", "  x.md", "README.md"]);
    expect(rows[0]).toMatchObject({ open: false });
  });
});

describe("tree helpers", () => {
  it("lists the folders a path is in", () => {
    expect(foldersOf("a/b/c.ts")).toEqual(["a", "a/b"]);
    expect(foldersOf("c.ts")).toEqual([]);
  });

  it("finds a row's folder and key", () => {
    const rows = treeRows(FILES, new Set());
    expect(parentIndex(rows, 2)).toBe(1);
    expect(parentIndex(rows, 3)).toBe(0);
    expect(parentIndex(rows, 0)).toBeNull();
    expect(rows.map(rowKey).slice(0, 2)).toEqual(["apps/web/src", "apps/web/src/pr"]);
  });
});
