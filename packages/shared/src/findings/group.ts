// Grouping one run's findings across reviewers, and folding them into earlier drafts.

import { byStrength, candidate, type Candidate, type Finding } from "./similarity.ts";

/** A finding with the reviewer that raised it. */
export interface ReviewerFinding extends Finding {
  reviewer: string;
}

interface Pair extends Candidate {
  i: number;
  j: number;
}

function strongestFirst(a: Pair, b: Pair): number {
  return byStrength(a, b) || a.i - b.i || a.j - b.j;
}

/** Candidate pairs between two lists, strongest first. */
function pairs<A extends Finding, B extends Finding>(
  a: readonly A[],
  b: readonly B[],
  allow: (x: A, y: B) => boolean,
): Pair[] {
  const out: Pair[] = [];
  a.forEach((x, i) => {
    b.forEach((y, j) => {
      const c = allow(x, y) ? candidate(x, y) : null;
      if (c) out.push({ ...c, i, j });
    });
  });
  return out.toSorted(strongestFirst);
}

/**
 * Groups one run's findings: each group is one problem, raised by every reviewer in it. Pairs are
 * taken strongest first, and two groups merge only when no reviewer is in both, so a reviewer's own
 * findings never merge with each other. Groups come in the order of their first finding.
 */
export function groupRun<T extends ReviewerFinding>(findings: readonly T[]): T[][] {
  const groupOf = findings.map((_, i) => i);
  const members = findings.map((_, i) => [i]);
  const reviewers = (group: number[]) => new Set(group.map((k) => findings[k]?.reviewer));
  const candidates = pairs(findings, findings, (x, y) => x.reviewer !== y.reviewer);
  for (const { i, j } of candidates.filter((p) => p.i < p.j)) {
    // The group keeps the smaller root, so groups stay in the order of their first finding.
    const [gi, gj] = [groupOf[i] ?? i, groupOf[j] ?? j].toSorted((x, y) => x - y) as [
      number,
      number,
    ];
    const a = members[gi] ?? [];
    const b = members[gj] ?? [];
    const inA = reviewers(a);
    if (b.some((k) => inA.has(findings[k]?.reviewer))) continue;
    for (const k of b) groupOf[k] = gi;
    members[gi] = [...a, ...b].toSorted((x, y) => x - y);
    members[gj] = [];
  }
  return members.filter((m) => m.length > 0).map((m) => m.map((k) => findings[k] as T));
}

/** The strongest candidate between any wording of `a` and any wording of `b`. */
function strongest(a: readonly Finding[], b: readonly Finding[]): Candidate | null {
  let best: Candidate | null = null;
  for (const x of a) {
    for (const y of b) {
      const c = candidate(x, y);
      if (c && (best === null || byStrength(c, best) < 0)) best = c;
    }
  }
  return best;
}

/**
 * Matches a run's groups to existing drafts, each given by its wordings (one per source finding,
 * or the viewer's text). One-to-one, strongest first: a draft takes at most one group per run.
 * Returns, per group, the index of the draft it folds into, or null for a new draft.
 */
export function foldIntoDrafts(
  groups: readonly (readonly Finding[])[],
  drafts: readonly (readonly Finding[])[],
): (number | null)[] {
  const found: Pair[] = [];
  groups.forEach((g, i) => {
    drafts.forEach((d, j) => {
      const c = strongest(g, d);
      if (c) found.push({ ...c, i, j });
    });
  });
  const result: (number | null)[] = groups.map(() => null);
  const taken = new Set<number>();
  for (const { i, j } of found.toSorted(strongestFirst)) {
    if (result[i] !== null || taken.has(j)) continue;
    result[i] = j;
    taken.add(j);
  }
  return result;
}

/** The index of the comment `finding` repeats, strongest match first, or -1. */
export function matchIn(finding: Finding, comments: readonly Finding[]): number {
  return pairs([finding], comments, () => true)[0]?.j ?? -1;
}
