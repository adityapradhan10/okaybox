// The compare view's tabs: the drafts list, filtered by who raised each draft. Pure, so it's tested.
import type { DraftComment, ReviewerId, ReviewRun } from "@okaybox/contracts";

/** All, Agreed (more than one reviewer raised it), or what one reviewer alone raised. */
export type Tab = "all" | "agreed" | `only:${ReviewerId}`;

interface TabInfo {
  tab: Tab;
  label: string;
  count: number;
}

/** The viewer's own comment doesn't count as a reviewer: with no reviewer behind it, it's only in All. */
export function isIn(tab: Tab, { sources }: DraftComment): boolean {
  if (tab === "all") return true;
  if (tab === "agreed") return sources.length > 1;
  return sources.length === 1 && `only:${sources[0]?.reviewer}` === tab;
}

/** The tab to be on to see `draft`: the open one if it has it, else All. Null stays null. */
export const tabWith = (tab: Tab | null, draft: DraftComment): Tab | null =>
  tab === null || isIn(tab, draft) ? tab : "all";

interface Ran {
  drafts: readonly DraftComment[] | null;
  runs: readonly ReviewRun[];
}

/**
 * The reviewers that ran: those with a draft, kept or hidden, and those that finished this session.
 * In name order, so a reviewer's tab keeps its place and key.
 */
function reviewersIn({ drafts, runs }: Ran) {
  const names = new Map<ReviewerId, string>();
  for (const { sources } of drafts ?? []) {
    for (const { reviewer, label } of sources) names.set(reviewer, label);
  }
  for (const run of runs) if (run.status === "done") names.set(run.reviewer, run.label);
  return [...names].toSorted(([, a], [, b]) => a.localeCompare(b));
}

/** All, Agreed, then one per reviewer that ran, with how many of the `listed` drafts each holds. */
export function tabsOf(listed: readonly DraftComment[], ran: Ran): TabInfo[] {
  const info = (tab: Tab, label: string) => ({
    tab,
    label,
    count: listed.filter((draft) => isIn(tab, draft)).length,
  });
  return [
    info("all", "All"),
    info("agreed", "Agreed"),
    ...reviewersIn(ran).map(([reviewer, label]) => info(`only:${reviewer}`, `${label} only`)),
  ];
}
