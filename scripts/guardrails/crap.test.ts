// Tests for the CRAP checker: complexity must match the lint rule's, nested callbacks must not
// distort their parent, and the threshold must be exact at the boundary.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { type FileCoverage, overThreshold, type Scored, scoreFunctions } from "./crap.ts";

const SCRIPT = resolve(import.meta.dirname, "crap.ts");

/**
 * Builds Istanbul statement coverage: `ran(line)` returns true (ran), false (missed), or null (not a
 * statement). Each statement sits at the first non-space column of its line.
 */
function coverageFor(text: string, ran: (line: string, n: number) => boolean | null): FileCoverage {
  const coverage: FileCoverage = { statementMap: {}, s: {} };
  text.split("\n").forEach((line, i) => {
    const result = ran(line, i + 1);
    if (result === null) return;
    const id = String(Object.keys(coverage.statementMap).length);
    coverage.statementMap[id] = { start: { line: i + 1, column: Math.max(0, line.search(/\S/)) } };
    coverage.s[id] = result ? 1 : 0;
  });
  return coverage;
}

/** Coverage that marks every line ending in `;` as a statement that ran. */
function fullyCovered(text: string): FileCoverage {
  return coverageFor(text, (line) => (/;\s*$/.test(line) ? true : null));
}

/** The scored entry for the function called `name`. */
function named(scored: Scored[], name: string): Scored {
  const found = scored.find((f) => f.name === name);
  if (!found) throw new Error(`no function named ${name}`);
  return found;
}

/** A function with `branches` if-statements, so its complexity is branches + 1. */
function branchy(name: string, branches: number): string {
  const body = Array.from({ length: branches }, (_, i) => `  if (x === ${i}) return ${i};`);
  return `export function ${name}(x: number) {\n${body.join("\n")}\n  return -1;\n}`;
}

describe("complexity", () => {
  // Each snippet uses branch kinds the lint `complexity` rule counts; the expected numbers are
  // what `oxlint -A all -D complexity` reports for them.
  it.each([
    [
      "branches",
      "function f(a) {\n  if (a) return 1;\n  for (;;) break;\n  while (a) break;\n  return a ? 1 : 2;\n}",
      5,
    ],
    ["logical", "function f(a, b) {\n  return (a && b) || (a ?? b);\n}", 4],
    ["defaults", "function f(a = 1, { b = 2 } = {}) {\n  return a + b;\n}", 4],
    ["optional", "function f(a) {\n  return a?.b?.(1) ?? a?.c;\n}", 5],
    ["logical assignment", "function f(a) {\n  a ||= 1;\n  a ??= 2;\n  return a;\n}", 3],
    [
      "switch",
      "function f(a) {\n  switch (a) {\n    case 1: return 1;\n    default: return 0;\n  }\n}",
      2,
    ],
    ["catch", "function f() {\n  try { return 1; } catch { return 0; }\n}", 2],
  ])("counts %s like the lint rule", (_label, code, expected) => {
    expect(named(scoreFunctions("snippet.ts", code, undefined), "f").cc).toBe(expected);
  });

  it("does not count a nested function's branches against its parent", () => {
    const code =
      "function f(a) {\n  const g = () => { if (a) return 1; return 0; };\n  return g;\n}";
    expect(named(scoreFunctions("nested.ts", code, undefined), "f").cc).toBe(1);
  });
});

describe("coverage", () => {
  it("counts only a function's own statements, so an uncalled handler can't lower its parent", () => {
    const code = [
      "function Card(props) {",
      "  const onClick = () => {",
      "    props.save();",
      "  };",
      "  return props.title;",
      "}",
    ].join("\n");
    // Line 3 is the handler's body and never runs. Line 5 is the parent's own statement and runs.
    const coverage = coverageFor(code, (_line, n) => (n === 3 ? false : n === 5 ? true : null));
    expect(named(scoreFunctions("card.tsx", code, coverage), "Card").cov).toBe(1);
    expect(named(scoreFunctions("card.tsx", code, coverage), "onClick").cov).toBe(0);
  });

  it("names methods and reads functions whose parameters span several lines", () => {
    const code = [
      "export class Sum {",
      "  add(",
      "    a: number,",
      "    b: number,",
      "  ): number {",
      "    return a + b;",
      "  }",
      "}",
    ].join("\n");
    const found = named(scoreFunctions("sum.ts", code, fullyCovered(code)), "add");
    expect(found.line).toBe(2);
    expect(found.cov).toBe(1);
  });

  it("places statements correctly after characters outside the basic plane", () => {
    const code = 'const face = "😀😀";\nexport function f(a: number) {\n  return a;\n}';
    expect(named(scoreFunctions("emoji.ts", code, fullyCovered(code)), "f").cov).toBe(1);
  });

  it("scores inline callbacks on their own", () => {
    const code = "export const list = items.map((x) => {\n  if (x) return 1;\n  return 0;\n});";
    const callback = scoreFunctions("list.ts", code, fullyCovered(code)).find(
      (f) => f.name === "(anonymous)",
    );
    expect(callback?.cc).toBe(2);
  });
});

describe("threshold", () => {
  it("passes a function exactly at its threshold and fails one above it", () => {
    // Fully covered: CRAP equals complexity, so complexity 15 sits on the .ts threshold.
    const atLimit = branchy("atLimit", 14);
    const over = branchy("over", 15);
    const failing = overThreshold([
      ...scoreFunctions("limit.ts", atLimit, fullyCovered(atLimit)),
      ...scoreFunctions("over.ts", over, fullyCovered(over)),
    ]);
    expect(failing.map((f) => f.name)).toEqual(["over"]);
  });

  it("gives views the .tsx threshold of 30", () => {
    const atLimit = branchy("View", 29);
    expect(overThreshold(scoreFunctions("view.tsx", atLimit, fullyCovered(atLimit)))).toEqual([]);
    const over = branchy("View", 30);
    expect(overThreshold(scoreFunctions("view.tsx", over, fullyCovered(over)))).toHaveLength(1);
  });

  it("treats a file missing from the coverage report as untested", () => {
    // Complexity 4 with no coverage scores 20, over the .ts threshold of 15.
    const code = branchy("unmeasured", 3);
    const scored = scoreFunctions("unmeasured.ts", code, undefined);
    expect(scored[0]?.cov).toBe(0);
    expect(overThreshold(scored)).toHaveLength(1);
  });

  it("fails an uncovered function that is complex enough", () => {
    const code = branchy("untested", 4);
    const coverage = coverageFor(code, () => false);
    expect(overThreshold(scoreFunctions("untested.ts", code, coverage))).toHaveLength(1);
  });
});

/** Runs the script in a temp dir holding `src/<name>` with `text`. */
function runOn(name: string, text: string) {
  const dir = mkdtempSync(join(tmpdir(), "crap-"));
  try {
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src", name), text);
    return spawnSync(process.execPath, [SCRIPT, "src"], { cwd: dir, encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("command line", () => {
  it("fails the run for an over-threshold function", () => {
    const result = runOn("bad.ts", branchy("bad", 15));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("bad");
  });

  it("reports a clean tree as passing", () => {
    const result = runOn("ok.ts", "export const ok = (a: number) => a;\n");
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/0 over threshold/);
  });
});
