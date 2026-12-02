import { describe, expect, it } from "vitest";

import { parseHunks } from "./hunks.ts";

describe("parseHunks", () => {
  it("numbers context, added and deleted lines on their own sides", () => {
    const [hunk] = parseHunks("@@ -10,3 +10,3 @@ function f() {\n a\n-b\n+c\n+d\n e\n");
    expect(hunk?.header).toBe("@@ -10,3 +10,3 @@ function f() {");
    expect(hunk?.lines).toEqual([
      { kind: "context", text: "a", oldLine: 10, newLine: 10 },
      { kind: "deleted", text: "b", oldLine: 11, newLine: null },
      { kind: "added", text: "c", oldLine: null, newLine: 11 },
      { kind: "added", text: "d", oldLine: null, newLine: 12 },
      { kind: "context", text: "e", oldLine: 12, newLine: 13 },
    ]);
  });

  it("restarts numbering at each hunk and skips the no-newline marker", () => {
    const hunks = parseHunks(
      "@@ -1 +1 @@\n-x\n+y\n\\ No newline at end of file\n@@ -40,0 +41,1 @@\n+z",
    );
    expect(hunks).toHaveLength(2);
    expect(hunks[0]?.lines.map((line) => line.text)).toEqual(["x", "y"]);
    expect(hunks[1]?.lines).toEqual([{ kind: "added", text: "z", oldLine: null, newLine: 41 }]);
  });

  it("ignores anything before the first hunk", () => {
    expect(parseHunks("not a hunk\n+stray")).toEqual([]);
  });
});
