import type { ChangedFile } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { areaDiagram } from "./areaDiagram.ts";

const file = (path: string, additions: number, deletions = 0): ChangedFile => ({
  path,
  additions,
  deletions,
  viewed: false,
  threads: 0,
});

describe("areaDiagram", () => {
  it("draws each area with its folders and their line counts", () => {
    const source = areaDiagram([
      file("apps/web/src/pr/a.ts", 10, 2),
      file("apps/web/src/pr/b.ts", 5),
      file("apps/web/index.html", 1),
      file("docs/x.md", 3, 1),
    ]);
    expect(source).toBe(
      [
        "flowchart LR",
        '  pr["4 files<br>+19 −3"]',
        '  pr --> a0["apps/web<br>+16 −2"]',
        '  a0 --> a0f0["src/pr<br>+15 −2"]',
        '  a0 --> a0f1["files<br>+1 −0"]',
        '  pr --> a1["docs<br>+3 −1"]',
      ].join("\n"),
    );
  });

  it("caps the areas and folders it draws", () => {
    const many = Array.from({ length: 7 }, (_, i) => file(`area${i}/f${i}/a.ts`, 10 - i));
    const folders = Array.from({ length: 6 }, (_, i) => file(`big/f${i}/a.ts`, 100));
    const source = areaDiagram([...many, ...folders]) ?? "";
    expect(source).toContain('a0more["3 more"]');
    expect(source).toContain('pr --> more["3 more areas"]');
    expect(areaDiagram(many.slice(0, 6))).toContain('more["1 more area"]');
  });

  it("keeps a quote from ending a label, and draws nothing without files", () => {
    expect(areaDiagram([file('a"b.ts', 1)])).toContain('a0["Top level<br>+1 −0"]');
    expect(areaDiagram([file("a.ts", 1)])).toContain('pr["1 file<br>+1 −0"]');
    expect(areaDiagram([file('x/a"b/c.ts', 1)])).toContain("a#quot;b");
    expect(areaDiagram([])).toBeNull();
  });
});
