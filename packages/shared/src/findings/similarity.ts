// How alike two findings are, by their words and where they point.

import { tokensOf, type Wording } from "./tokens.ts";

export type Side = "LEFT" | "RIGHT";

/** A finding, draft or GitHub comment, reduced to what matching reads. */
export interface Finding extends Wording {
  path: string;
  side: Side;
  line: number;
  endLine?: number;
  /** Free text from the reviewer ("bug", "correctness"); equal categories add a small bonus. */
  category?: string;
}

/** Findings further apart than this many lines are never the same. */
const LINE_WINDOW = 6;
/** The score two findings need to count as the same problem. Set from real runs: the same
 * problem scored 0.58 or more, different problems on the same lines 0.39 or less. */
const SAME_SCORE = 0.45;
const CATEGORY_BONUS = 0.05;

export function dice(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size + b.size === 0) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return (2 * shared) / (a.size + b.size);
}

function disjoint(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  for (const word of a) if (b.has(word)) return false;
  return true;
}

/**
 * Word overlap from 0 to 1: the better of the titles alone and title plus body. Two titles that
 * name different code in backticks ("`limit`" and "`offset`") are about different things: 0.
 */
export function textSim(a: Wording, b: Wording): number {
  const ta = tokensOf(a);
  const tb = tokensOf(b);
  if (ta.subjects.size > 0 && tb.subjects.size > 0 && disjoint(ta.subjects, tb.subjects)) return 0;
  return Math.max(dice(ta.title, tb.title), dice(ta.all, tb.all));
}

/** Lines between two line ranges; 0 when they overlap. */
export function lineGap(a: Finding, b: Finding): number {
  const start = Math.max(a.line, b.line);
  const end = Math.min(a.endLine ?? a.line, b.endLine ?? b.line);
  return Math.max(0, start - end);
}

export function score(a: Finding, b: Finding): number {
  const sameCategory =
    a.category !== undefined &&
    a.category.trim().toLowerCase() === b.category?.trim().toLowerCase();
  return textSim(a, b) + (sameCategory ? CATEGORY_BONUS : 0);
}

/** A pair of findings that may be the same problem. */
export interface Candidate {
  score: number;
  gap: number;
}

/** The pair's score and gap when they are close enough to be the same problem, else null. */
export function candidate(a: Finding, b: Finding): Candidate | null {
  if (a.path !== b.path || a.side !== b.side) return null;
  const gap = lineGap(a, b);
  if (gap > LINE_WINDOW) return null;
  const s = score(a, b);
  return s >= SAME_SCORE ? { score: s, gap } : null;
}

/** Higher score first, then the smaller gap. */
export function byStrength(a: Candidate, b: Candidate): number {
  return b.score - a.score || a.gap - b.gap;
}
