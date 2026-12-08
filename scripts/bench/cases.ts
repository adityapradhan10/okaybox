// What the packages/shared benchmark times. Each case runs against base's and head's copy of the
// package, so it may only call exports that both have; one that throws on base is reported as new.
import type * as SharedModule from "../../packages/shared/src/index.ts";
import { addedFile, codeBlocks, diffFiles, findings, random, type DiffShape } from "./fixtures.ts";
import { median } from "./stats.ts";

export type Shared = typeof SharedModule;

export interface BenchCase {
  name: string;
  /** Builds the fixture, untimed. Returns a function that readies one timed run, also untimed. */
  prepare(shared: Shared): () => () => unknown;
}

/** Parses every file's patch, `repeat` times per timed run so short cases aren't all noise. */
const parse = (name: string, shape: DiffShape, repeat = 1): BenchCase => ({
  name,
  prepare(shared) {
    const files = diffFiles(shape);
    const once = () => files.map((file) => shared.parseHunks(file.patch));
    return () => () => Array.from({ length: repeat }, once);
  },
});

/** 10 drafts of three lines each, in a 5,000-line file whose 20-line blocks were reordered. */
const moveDrafts: BenchCase = {
  name: "Move 10 drafts: 5,000 lines, every block moved",
  prepare(shared) {
    const rand = random(6);
    const blocks = codeBlocks(rand, 250, 20);
    const before = shared.sideLines(addedFile(blocks), "RIGHT");
    const after = addedFile(blocks.toSorted(() => rand() - 0.5));
    const drafts = Array.from({ length: 10 }, (_, i) => {
      const at = { line: i * 500 + 1, endLine: i * 500 + 3 };
      return { ...at, hashes: shared.lineHashes(at, before) ?? [] };
    });
    return () => () => {
      const lines = shared.sideLines(after, "RIGHT");
      return drafts.map((draft) => shared.moveDraft(draft, lines));
    };
  },
};

/** Two reviewers' findings grouped into problems. Fresh objects per run: wording is cached per object. */
const groupFindings: BenchCase = {
  name: "Group 400 findings from two reviewers",
  prepare(shared) {
    const list = findings(200, 7);
    return () => {
      const fresh = list.map((finding) => ({ ...finding }));
      return () => shared.groupRun(fresh);
    };
  },
};

export const CASES: readonly BenchCase[] = [
  parse("Parse hunks: 4 files, 200 lines (×200)", { files: 4, lines: 200, seed: 1 }, 200),
  parse("Parse hunks: one 5,000-line file (×10)", { files: 1, lines: 5000, seed: 2 }, 10),
  parse("Parse hunks: 50 files, 5,000 lines (×10)", { files: 50, lines: 5000, seed: 3 }, 10),
  parse("Parse hunks: 500 files, 50,000 lines", { files: 500, lines: 50_000, seed: 4 }),
  parse(
    "Parse hunks: minified, 200 lines of 2,000 characters (×100)",
    { files: 2, lines: 200, width: 2000, seed: 5 },
    100,
  ),
  moveDrafts,
  groupFindings,
];

const RUNS = { warmUp: 20, timed: 30 };
// Results go here so the engine can't skip work whose result is unused.
export let sink: unknown;

/** One case's median time in ms, after warming up; null when this copy of the package can't run it. */
export function timeCase(bench: BenchCase, shared: Shared, runs = RUNS): number | null {
  let next: () => () => unknown;
  try {
    next = bench.prepare(shared);
    sink = next()();
  } catch {
    return null;
  }
  const times: number[] = [];
  for (let i = 0; i < runs.warmUp + runs.timed; i++) {
    const run = next();
    const start = performance.now();
    sink = run();
    times.push(performance.now() - start);
  }
  return median(times.slice(runs.warmUp));
}
