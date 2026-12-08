// Moving a draft to a new diff: the same lines on the same side, nearest the old position.

import { parseHunks } from "../diff/hunks.ts";
import { lineHash } from "./discard.ts";
import type { Side } from "./similarity.ts";

/**
 * Line number to text for one side of a file's patch (`parseHunks`): the lines a comment can go on.
 * Context lines are on both sides, deleted lines on LEFT and added lines on RIGHT.
 */
export function sideLines(patch: string, side: Side): Map<number, string> {
  const out = new Map<number, string>();
  for (const { lines } of parseHunks(patch)) {
    for (const line of lines) {
      const n = side === "LEFT" ? line.oldLine : line.newLine;
      if (n !== null) out.set(n, line.text);
    }
  }
  return out;
}

/** Where a draft points, with the hashes of its lines from `lineHashes`. */
export interface Anchored {
  line: number;
  endLine?: number;
  hashes: readonly string[];
}

/** Hashes of every line a draft points at, or null when one isn't in `lines`. */
export function lineHashes(
  at: { line: number; endLine?: number },
  lines: ReadonlyMap<number, string>,
): string[] | null {
  const out: string[] = [];
  for (let n = at.line; n <= (at.endLine ?? at.line); n++) {
    const text = lines.get(n);
    if (text === undefined) return null;
    out.push(lineHash(text));
  }
  return out;
}

function matchesAt(
  hashes: readonly string[],
  start: number,
  lines: ReadonlyMap<number, string>,
): boolean {
  return hashes.every((h, k) => {
    const text = lines.get(start + k);
    return text !== undefined && lineHash(text) === h;
  });
}

/**
 * The draft's position in a new diff, given that side's `sideLines`: the same lines, unchanged,
 * nearest the old position (the earlier on a tie). Null when the code changed: the draft is outdated.
 */
export function moveDraft(
  draft: Anchored,
  lines: ReadonlyMap<number, string>,
): { line: number; endLine?: number } | null {
  if (draft.hashes.length === 0) return null;
  let best: number | null = null;
  for (const start of [...lines.keys()].toSorted((a, b) => a - b)) {
    if (!matchesAt(draft.hashes, start, lines)) continue;
    if (best === null || Math.abs(start - draft.line) < Math.abs(best - draft.line)) best = start;
  }
  if (best === null) return null;
  return draft.endLine === undefined
    ? { line: best }
    : { line: best, endLine: best + draft.hashes.length - 1 };
}
