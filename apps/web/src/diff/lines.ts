// Lines of one file in the diff, as a comment points at them: where `c` comments, which hunk a
// line is in, and the library's line selection both ways. Pure, so it's tested.
import type { FilePatch } from "@okaybox/contracts";
import { parseHunks, sideLines } from "@okaybox/shared";

export type Side = "LEFT" | "RIGHT";

/** One line, or a range on one side of one hunk. */
export interface LineRange {
  path: string;
  side: Side;
  line: number;
  /** The last line of a range; absent for a single line. */
  endLine?: number;
}

/** The library's name for a side. */
type Column = "additions" | "deletions";

export const columnOf = (side: Side): Column => (side === "LEFT" ? "deletions" : "additions");
const sideOf = (column: Column | undefined): Side => (column === "deletions" ? "LEFT" : "RIGHT");

/** Lines as the library selects them: a start and an end, each on a side. */
export interface Selection {
  start: number;
  side?: Column;
  end: number;
  endSide?: Column;
}

/**
 * The lines the viewer picked. A comment sits on one side, so a pick that crosses from deleted to
 * added lines keeps only the line it ended on.
 */
export function rangeOf(path: string, picked: Selection): LineRange {
  const endSide = picked.endSide ?? picked.side;
  if (endSide !== picked.side) return { path, side: sideOf(endSide), line: picked.end };
  const line = Math.min(picked.start, picked.end);
  const endLine = Math.max(picked.start, picked.end);
  const side = sideOf(picked.side);
  return endLine === line ? { path, side, line } : { path, side, line, endLine };
}

/** A range as the library selects it. */
export function selectionOf({ side, line, endLine = line }: LineRange): Selection {
  const column = columnOf(side);
  return { start: line, side: column, end: endLine, endSide: column };
}

/** Each patch's line numbers per side, read once: every draft row asks. */
const read = new WeakMap<FilePatch, Record<Side, ReadonlyMap<number, string>>>();

function linesOf(patch: FilePatch, text: string, side: Side) {
  let known = read.get(patch);
  if (!known) {
    known = { LEFT: sideLines(text, "LEFT"), RIGHT: sideLines(text, "RIGHT") };
    read.set(patch, known);
  }
  return known[side];
}

/** Every line of the range is in the patch on its side, so it's in one hunk. Hunks never touch. */
export function inPatch(patch: FilePatch | undefined, at: LineRange): boolean {
  if (!patch?.patch) return false;
  const lines = linesOf(patch, patch.patch, at.side);
  for (let n = at.line; n <= (at.endLine ?? at.line); n++) if (!lines.has(n)) return false;
  return true;
}

/** Where `c` comments without picked lines: the hunk's first added line, or else its first deleted one. */
export function firstChange(patch: FilePatch | undefined, hunk: number): LineRange | null {
  const found = patch?.patch ? parseHunks(patch.patch)[hunk] : undefined;
  if (!patch || !found) return null;
  const added = found.lines.find((line) => line.kind === "added");
  if (added?.newLine != null) return { path: patch.path, side: "RIGHT", line: added.newLine };
  const deleted = found.lines.find((line) => line.kind === "deleted");
  if (deleted?.oldLine != null) return { path: patch.path, side: "LEFT", line: deleted.oldLine };
  return null;
}

const HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/gm;

/** The hunk a line is in: the last one starting at or above it on its side. Counted from 0. */
export function hunkOfLine(patch: FilePatch | undefined, side: Side, line: number): number {
  let at = 0;
  for (const [i, [, oldStart, newStart]] of [...(patch?.patch ?? "").matchAll(HEADER)].entries()) {
    if (Number(side === "LEFT" ? oldStart : newStart) <= line) at = i;
  }
  return at;
}
