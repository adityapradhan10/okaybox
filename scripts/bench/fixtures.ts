// Seeded, synthetic inputs for both benchmarks: the same bytes on every run and machine, and no
// code recorded from real repositories (size, licences, private names).

/** A seeded PRNG (mulberry32), so every run builds the same fixtures. */
export function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Random = () => number;

const WORDS = [
  "const",
  "value",
  "items",
  "await",
  "result",
  "config",
  "request",
  "options",
  "index",
  "count",
  "filter",
  "length",
  "error",
  "path",
  "line",
  "user",
  "token",
  "cache",
];

const pick = <T>(rand: Random, list: readonly T[]): T =>
  list[Math.floor(rand() * list.length)] as T;

const between = (rand: Random, low: number, high: number) =>
  low + Math.floor(rand() * (high - low + 1));

/** One line of plausible code, about `width` characters long. */
export function codeLine(rand: Random, width = 48): string {
  const parts = ["  ".repeat(between(rand, 0, 3))];
  let length = parts[0]?.length ?? 0;
  while (length < width) {
    const word = pick(rand, WORDS);
    parts.push(word);
    length += word.length + 1;
  }
  return `${parts.join(" ")};`;
}

/** The line with one word changed, as an edit usually leaves it. */
function edited(rand: Random, line: string): string {
  const words = line.split(" ");
  const at = between(rand, 0, words.length - 1);
  words[at] = `${words[at] ?? ""}${pick(rand, WORDS)}`;
  return words.join(" ");
}

export interface PatchShape {
  /** Diff lines in the file's patch, context included. */
  lines: number;
  /** Characters per line; minified files have thousands. */
  width?: number;
}

/**
 * A file's patch in GitHub's form, from its first `@@` line: hunks of three context lines, a few
 * deleted lines and their edited replacements, then three more context lines.
 */
export function filePatch(rand: Random, { lines, width = 48 }: PatchShape): string {
  const out: string[] = [];
  // Each hunk replaces as many lines as it removes, so a line keeps its number on both sides.
  let [at, written] = [1, 0];
  while (written < lines) {
    at += between(rand, 5, 30);
    const room = Math.max(1, Math.floor((lines - written - 6) / 2));
    const changed = Math.min(between(rand, 1, 6), room);
    const lineOf = () => codeLine(rand, width);
    const before = Array.from({ length: 3 }, lineOf);
    const deleted = Array.from({ length: changed }, lineOf);
    const after = Array.from({ length: 3 }, lineOf);
    const size = 6 + changed;
    out.push(`@@ -${at},${size} +${at},${size} @@`);
    out.push(...before.map((l) => ` ${l}`), ...deleted.map((l) => `-${l}`));
    out.push(...deleted.map((l) => `+${edited(rand, l)}`), ...after.map((l) => ` ${l}`));
    at += size;
    written += size + changed;
  }
  return out.join("\n");
}

export interface DiffShape extends PatchShape {
  files: number;
  seed: number;
}

/** A diff as path and patch per file, `lines` diff lines in all. */
export function diffFiles({
  files,
  lines,
  width,
  seed,
}: DiffShape): { path: string; patch: string }[] {
  const rand = random(seed);
  const perFile = Math.max(1, Math.round(lines / files));
  return Array.from({ length: files }, (_, i) => ({
    path: `src/module${Math.floor(i / 10)}/file${i}.ts`,
    patch: filePatch(rand, { lines: perFile, ...(width === undefined ? {} : { width }) }),
  }));
}

/** A new file of `blocks` blocks of `size` lines, as an all-added patch. */
export function addedFile(blocks: readonly string[][]): string {
  const lines = blocks.flat();
  return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)].join("\n");
}

/** `count` blocks of `size` distinct lines each. */
export function codeBlocks(rand: Random, count: number, size: number): string[][] {
  return Array.from({ length: count }, () => Array.from({ length: size }, () => codeLine(rand)));
}

const PROBLEMS = [
  "Off-by-one in the `index` loop drops the last item",
  "Unhandled rejection when the request fails",
  "The cache is never invalidated after a write",
  "Token is logged in the error message",
  "Race between the two refreshes overwrites newer data",
  "`length` is read before the null check",
  "Missing await means errors are swallowed",
  "The filter keeps entries it should drop",
];

export interface BenchFinding {
  reviewer: string;
  path: string;
  side: "RIGHT";
  line: number;
  title: string;
  body: string;
}

/** `count` findings from each of two reviewers, over 20 files, worded differently. */
export function findings(count: number, seed: number): BenchFinding[] {
  const rand = random(seed);
  return ["first", "second"].flatMap((reviewer) =>
    Array.from({ length: count }, () => {
      const title = pick(rand, PROBLEMS);
      return {
        reviewer,
        path: `src/file${between(rand, 0, 19)}.ts`,
        side: "RIGHT" as const,
        line: between(rand, 1, 400),
        title: reviewer === "first" ? title : `${pick(rand, WORDS)}: ${title.toLowerCase()}`,
        body: Array.from({ length: 3 }, () => codeLine(rand)).join(" "),
      };
    }),
  );
}
