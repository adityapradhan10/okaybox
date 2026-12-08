// How often the viewer discards a reviewer's drafts: the number that says a reviewer is too noisy.
// Worked out from saved drafts, so restoring a draft corrects it.

/** How many of a reviewer's latest decided drafts the rate looks at. */
export const RATE_WINDOW = 50;

/** Fewer decisions than this say nothing yet, so no rate. */
export const RATE_MIN = 10;

/** What the rate reads of a draft. */
export interface Decided {
  status: string;
  /** When the viewer approved, discarded or posted it. */
  decidedAt?: number;
  sources: readonly { reviewer: string }[];
  /** The viewer wrote it. A reviewer that raised it too is among the sources. */
  own?: boolean;
  /** Set when the code under it changed. */
  outdatedOn?: string;
}

export interface DiscardRate {
  discarded: number;
  /** Decided drafts looked at: at most RATE_WINDOW. */
  decided: number;
}

const DECIDED = new Set(["approved", "posted", "discarded"]);

const counts = (draft: Decided) =>
  draft.decidedAt !== undefined &&
  DECIDED.has(draft.status) &&
  draft.own !== true &&
  draft.outdatedOn === undefined;

/**
 * Discarded drafts out of `reviewer`'s latest RATE_WINDOW the viewer approved, posted or discarded.
 * Pending, hidden and outdated drafts don't count, nor do the viewer's own comments, even once a
 * reviewer raised them too. A draft two reviewers raised counts for each.
 * Null below RATE_MIN decisions.
 */
export function discardRate(drafts: readonly Decided[], reviewer: string): DiscardRate | null {
  const latest = drafts
    .filter(
      (draft) => counts(draft) && draft.sources.some((source) => source.reviewer === reviewer),
    )
    .toSorted((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0))
    .slice(0, RATE_WINDOW);
  if (latest.length < RATE_MIN) return null;
  const discarded = latest.filter((draft) => draft.status === "discarded").length;
  return { discarded, decided: latest.length };
}
