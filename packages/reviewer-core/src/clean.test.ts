import type { FilePatch } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { cleanFindings } from "./clean.ts";
import type { Finding } from "./schema.ts";

// Head lines 10–13 in the first hunk (11 and 12 added), base line 11 deleted; head 40–41 in the second.
const files: FilePatch[] = [
  {
    path: "src/a.ts",
    patch:
      "@@ -10,3 +10,4 @@\n  if (x) {\n-    go(x);\n+    go(x + 1);\n+    log(x);\n  }\n@@ -38,1 +40,2 @@\n end();\n+done();",
    tooLarge: false,
  },
  { path: "logo.png", patch: null, tooLarge: false },
];

const finding = (fields: Partial<Finding>): Finding => ({
  file: "src/a.ts",
  line: 11,
  side: "RIGHT",
  severity: "high",
  category: "correctness",
  title: "Wrong offset",
  body: "Passes x + 1.",
  ...fields,
});

const clean = (fields: Partial<Finding>) => cleanFindings([finding(fields)], files);

describe("cleanFindings", () => {
  it("keeps a finding on changed or context lines, either side", () => {
    expect(clean({ line: 10 }).kept).toHaveLength(1);
    expect(clean({ line: 11, side: "LEFT" }).kept).toHaveLength(1);
    expect(clean({ line: 41, endLine: 41 }).kept).toHaveLength(1);
  });

  it.each([
    ["a line outside the diff", { line: 30 }],
    ["a base line outside the diff", { line: 39, side: "LEFT" as const }],
    ["a file not in the PR", { file: "src/b.ts" }],
    ["a file without a patch", { file: "logo.png", line: 1 }],
    ["a backwards range", { line: 12, endLine: 11 }],
  ])("drops a finding on %s", (_name, fields) => {
    const result = clean(fields);
    expect(result.kept).toEqual([]);
    expect(result.dropped).toEqual([finding(fields)]);
  });

  it("keeps a range and a suggestion that fixes it", () => {
    const fields = { line: 11, endLine: 12, suggestion: "    go(x);\n    log(x);\n" };
    expect(clean(fields).kept).toEqual([finding(fields)]);
  });

  it("cuts a range that leaves its hunk to its first line, without the suggestion", () => {
    expect(clean({ line: 12, endLine: 40, suggestion: "x" }).kept).toEqual([finding({ line: 12 })]);
    expect(clean({ line: 13, endLine: 20 }).kept).toEqual([finding({ line: 13 })]);
  });

  it.each<[string, Partial<Finding>]>([
    ["empty", { suggestion: " \n" }],
    ["unchanged", { suggestion: "    go(x + 1);\n" }],
    ["on deleted lines", { side: "LEFT" as const, suggestion: "    go(x);" }],
  ])("removes a suggestion that's %s and keeps the comment", (_name, fields) => {
    expect(clean(fields).kept).toEqual([finding({ side: fields.side ?? "RIGHT" })]);
  });
});
