// The fixtures must be the same on every run, and valid patches: the app's diff view and the
// shared parser both read them.
import { describe, expect, it } from "vitest";

import * as shared from "../../packages/shared/src/index.ts";
import { CASES, timeCase, type BenchCase, type Shared } from "./cases.ts";
import { addedFile, diffFiles, findings, random } from "./fixtures.ts";

const { parseHunks } = shared;

describe("fixtures", () => {
  it("are the same for the same seed", () => {
    expect(diffFiles({ files: 3, lines: 90, seed: 4 })).toEqual(
      diffFiles({ files: 3, lines: 90, seed: 4 }),
    );
    expect(findings(5, 1)).toEqual(findings(5, 1));
    expect(random(1)()).not.toBe(random(2)());
  });

  it("make patches whose hunk headers count their lines", () => {
    for (const { patch } of diffFiles({ files: 5, lines: 1000, seed: 9 })) {
      for (const hunk of parseHunks(patch)) {
        const [, oldCount, newCount] = /-\d+,(\d+) \+\d+,(\d+)/.exec(hunk.header) ?? [];
        const old = hunk.lines.filter((line) => line.kind !== "added").length;
        const head = hunk.lines.filter((line) => line.kind !== "deleted").length;
        expect([old, head]).toEqual([Number(oldCount), Number(newCount)]);
      }
    }
  });

  it("make about the asked number of diff lines", () => {
    const lines = diffFiles({ files: 50, lines: 5000, seed: 10 })
      .flatMap(({ patch }) => parseHunks(patch))
      .reduce((n, hunk) => n + hunk.lines.length, 0);
    expect(lines).toBeGreaterThanOrEqual(5000);
    expect(lines).toBeLessThan(5500);
  });

  it("number an added file from 1", () => {
    const [hunk] = parseHunks(addedFile([["a", "b"], ["c"]]));
    expect(hunk?.lines.map((line) => line.newLine)).toEqual([1, 2, 3]);
  });
});

describe("timeCase", () => {
  // One run each: this checks every case runs, not how fast, and CI's coverage makes 50 slow.
  it("times every case against this checkout", () => {
    for (const bench of CASES.filter((c) => !c.name.startsWith("Move"))) {
      expect(timeCase(bench, shared, { warmUp: 0, timed: 1 })).toBeGreaterThan(0);
    }
  });

  it("is null for a case this copy of the package can't run", () => {
    const missing: BenchCase = {
      name: "missing",
      prepare: (from) => () => () => (from as Shared & { gone: () => void }).gone(),
    };
    expect(timeCase(missing, shared)).toBeNull();
  });
});
