import type { ChangedFile } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { areaOf, changedAreas } from "./areas.ts";

const file = (path: string, additions: number, deletions = 0): ChangedFile => ({
  path,
  additions,
  deletions,
  viewed: false,
  threads: 0,
});

describe("areaOf", () => {
  it.each([
    ["apps/web/src/pr/a.ts", "apps/web"],
    ["packages/shared/index.ts", "packages/shared"],
    ["packages/README.md", "packages"],
    ["docs/internals/x.md", "docs"],
    ["src/a.ts", "src"],
    ["src/module0/a.ts", "src/module0"],
    ["README.md", ""],
  ])("puts %s in %s", (path, area) => {
    expect(areaOf(path)).toBe(area);
  });
});

describe("changedAreas", () => {
  it("groups files by area, the most changed first", () => {
    const areas = changedAreas([
      file("docs/a.md", 2),
      file("apps/web/a.ts", 10, 5),
      file("apps/web/b.ts", 1),
      file("README.md", 1, 1),
      file("apps/desktop/c.ts", 2),
    ]);
    expect(areas).toEqual([
      { name: "apps/web", files: 2, additions: 11, deletions: 5 },
      { name: "", files: 1, additions: 1, deletions: 1 },
      { name: "apps/desktop", files: 1, additions: 2, deletions: 0 },
      { name: "docs", files: 1, additions: 2, deletions: 0 },
    ]);
  });

  it("is empty without files", () => {
    expect(changedAreas([])).toEqual([]);
  });
});
