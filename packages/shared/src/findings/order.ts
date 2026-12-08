// The order drafts are listed in, and which severity a merged draft keeps.

export type Severity = "critical" | "high" | "medium" | "low";

/** Severity rank, smaller first. The viewer's own comments (`null`) sort just after High. */
const RANK: Record<Severity | "own", number> = { critical: 0, high: 1, own: 2, medium: 3, low: 4 };

/** When reviewers disagree, the higher severity wins. */
export function higherSeverity(a: Severity, b: Severity): Severity {
  return RANK[b] < RANK[a] ? b : a;
}

export interface Ordered {
  /** How many reviewers raised it; more means they agree. */
  reviewers: number;
  /** Null for the viewer's own comment. */
  severity: Severity | null;
  path: string;
  line: number;
}

function byPath(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Agreement first, then severity, then file and line. */
export function compareDrafts(a: Ordered, b: Ordered): number {
  return (
    b.reviewers - a.reviewers ||
    RANK[a.severity ?? "own"] - RANK[b.severity ?? "own"] ||
    byPath(a.path, b.path) ||
    a.line - b.line
  );
}
