// How the inbox writes times and picks repo colours. Pure, so it's tested.
import type { Inbox, InboxItem, InboxProblem } from "@okaybox/contracts";

import { shownGroups } from "./groups.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long a PR has waited, compactly: 12m, 3h, 2d, 5w. */
export function waited(requestedAt: string, now: number): string {
  const ms = Math.max(0, now - Date.parse(requestedAt));
  if (ms < HOUR) return `${Math.max(1, Math.floor(ms / MINUTE))}m`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h`;
  if (ms < 14 * DAY) return `${Math.floor(ms / DAY)}d`;
  return `${Math.floor(ms / (7 * DAY))}w`;
}

/**
 * A review request that has waited two days or more. Only requests wait on the viewer: their own
 * PRs never count, however old.
 */
export const isLongWait = (item: InboxItem, now: number): boolean =>
  !item.own && now - Date.parse(item.requestedAt) >= 2 * DAY;

/** Where the viewer's own PR stands with its reviewers. */
export function reviewState(item: InboxItem): string {
  if (item.isDraft) return "Draft";
  if (item.reviewDecision === "approved") return "Approved";
  if (item.reviewDecision === "changes_requested") return "Changes requested";
  if (item.reviewers.length > 0) return "Waiting for reviewers";
  return item.reviewDecision === "review_required" ? "Review required" : "No reviewers requested";
}

/** How many PRs wait on the viewer's review, whatever the sidebar shows. */
export const requestCount = (inbox: Inbox | null): number =>
  inbox?.items.filter((item) => !item.own).length ?? 0;

/** "just now", "3 min ago", "2 h ago". */
export function updatedAgo(refreshedAt: number, now: number): string {
  const ms = Math.max(0, now - refreshedAt);
  if (ms < MINUTE) return "just now";
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min ago`;
  return `${Math.floor(ms / HOUR)} h ago`;
}

const clock = (at: number) => new Date(at).toLocaleTimeString([], { timeStyle: "short" });

const LEAD: Record<InboxProblem["kind"], (problem: InboxProblem) => string> = {
  offline: () => "You're offline.",
  rate_limited: () => "GitHub's rate limit was reached.",
  failed: (problem) => problem.message,
};

/**
 * Why the list may be out of date, how old it is, and when okaybox tries again; null when the
 * last refresh worked. Offline needs no retry line: the next tick tries again.
 */
export function staleNotice(inbox: Inbox | null, now: number): string | null {
  const problem = inbox?.problem;
  if (!problem) return null;
  const age =
    inbox.refreshedAt === null
      ? ""
      : ` Showing the list from ${updatedAgo(inbox.refreshedAt, now)}.`;
  const retry = problem.retryAt
    ? ` Trying again at ${clock(problem.retryAt)}.`
    : problem.kind === "offline"
      ? ""
      : " Refresh to try again.";
  return `${LEAD[problem.kind](problem)}${age}${retry}`;
}

/** The sidebar header's count of the PRs shown, and its "Updated …" text. */
export function inboxStatus(inbox: Inbox | null, refreshing: boolean, now: number) {
  const refreshedAt = inbox?.refreshedAt;
  if (!inbox || refreshedAt == null) return { count: "", updated: refreshing ? "Loading…" : "" };
  const updated = refreshing ? "Refreshing…" : `Updated ${updatedAgo(refreshedAt, now)}`;
  const count = shownGroups(inbox).reduce((sum, group) => sum + group.items.length, 0);
  return { count: String(count), updated };
}
