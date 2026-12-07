// Where the viewer is in the diff, as a file and one of its hunks, and which
// file or hunk comes next. Pure, so it's tested.
import type { ChangedFile, FilePatch, PullRequestDiff } from "@okaybox/contracts";

import { rowOf, type HunkRange } from "./rows.ts";

export interface DiffPosition {
  path: string;
  /** Counted from 0. Also 0 in a file whose lines don't show. */
  hunk: number;
}

/** What `j`/`k` and `n`/`p` move by. */
export type Unit = "hunk" | "file";
export type Step = 1 | -1;

export interface Shown {
  files: ChangedFile[];
  diff: PullRequestDiff | null;
  expanded: ReadonlySet<string>;
}

/** Each patch's hunks, counted once: some patches are megabytes long. */
const counted = new WeakMap<FilePatch, number>();

function hunksOf(patch: FilePatch): number {
  const known = counted.get(patch);
  if (known !== undefined) return known;
  // Every other line of a patch starts with a space, "+", "-" or "\".
  const count = patch.patch?.match(/(?:^|\n)@@ /g)?.length ?? 0;
  counted.set(patch, count);
  return count;
}

/** A file's last stop. One whose lines don't show has one stop, its header, so it isn't skipped. */
function lastHunk(file: ChangedFile, diff: PullRequestDiff, expanded: ReadonlySet<string>): number {
  const { kind, patch } = rowOf(file, diff);
  const shows = kind === "lines" || (kind === "large" && expanded.has(file.path));
  return shows && patch ? Math.max(hunksOf(patch) - 1, 0) : 0;
}

function nextFile({ files }: Shown, from: DiffPosition, step: Step): ChangedFile | undefined {
  const at = files.findIndex(({ path }) => path === from.path);
  return at === -1 ? undefined : files[at + step];
}

function nextHunk(shown: Shown, from: DiffPosition, step: Step): DiffPosition | null {
  const { files, diff, expanded } = shown;
  const file = files.find(({ path }) => path === from.path);
  if (!file || !diff) return null;
  const hunk = from.hunk + step;
  if (hunk >= 0 && hunk <= lastHunk(file, diff, expanded)) return { path: file.path, hunk };
  const next = nextFile(shown, from, step);
  if (!next) return null;
  return { path: next.path, hunk: step === 1 ? 0 : lastHunk(next, diff, expanded) };
}

/** The next or previous hunk, across files, or the start of the next or previous file. Null at either end. */
export function neighbourOf(
  shown: Shown,
  from: DiffPosition,
  { unit, step }: { unit: Unit; step: Step },
): DiffPosition | null {
  if (unit === "hunk") return nextHunk(shown, from, step);
  const next = nextFile(shown, from, step);
  return next ? { path: next.path, hunk: 0 } : null;
}

interface Line {
  side?: "additions" | "deletions";
  lineNumber: number;
}

/** The hunk a line is in. Without a line, the view is past every line, so the last hunk. */
export function hunkAt(hunks: readonly HunkRange[], line: Line | undefined): number {
  const startsByLine = (hunk: HunkRange) =>
    line === undefined ||
    (line.side === "deletions" ? hunk.deletionStart : hunk.additionStart) <= line.lineNumber;
  return Math.max(hunks.findLastIndex(startsByLine), 0);
}

type Content = { type: "context" } | { type: "change"; additions: number; deletions: number };

/** A hunk's first and last line in the unified diff, where a change's deleted lines come first. */
export function endsOf(hunk: HunkRange & { hunkContent: readonly Content[] }) {
  const first = hunk.hunkContent[0];
  const last = hunk.hunkContent.at(-1);
  const side = first?.type === "change" && first.deletions > 0 ? "deletions" : "additions";
  const endSide = last?.type === "change" && last.additions === 0 ? "deletions" : "additions";
  return {
    side,
    start: side === "deletions" ? hunk.deletionStart : hunk.additionStart,
    endSide,
    end:
      endSide === "deletions"
        ? hunk.deletionStart + hunk.deletionCount - 1
        : hunk.additionStart + hunk.additionCount - 1,
  } as const;
}
