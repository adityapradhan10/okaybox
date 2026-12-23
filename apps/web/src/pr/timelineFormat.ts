// How the Timeline tab words each entry of a PR's history. Pure, so it's tested.
import type { ReviewThread, TimelineItem } from "@okaybox/contracts";

import type { IconName } from "../ui/Icon.tsx";
import { shortSha } from "./merge.ts";

type TimelineTone = "neutral" | "success" | "danger" | "info";

export interface TimelineLine {
  icon: IconName;
  tone: TimelineTone;
  /** What the actor did, after their name: "approved", "pushed 3 commits". */
  did: string;
}

const REVIEWS = {
  approved: { icon: "checkCircle", tone: "success", did: "approved" },
  changes_requested: { icon: "circleX", tone: "danger", did: "requested changes" },
  commented: { icon: "message", tone: "neutral", did: "reviewed" },
  dismissed: { icon: "circleSlash", tone: "neutral", did: "reviewed, since dismissed" },
} as const satisfies Record<string, TimelineLine>;

const plural = (n: number, one: string) => (n === 1 ? `1 ${one}` : `${n} ${one}s`);

const forcePushed = (before: string | null, after: string | null) =>
  before && after ? `force-pushed from ${shortSha(before)} to ${shortSha(after)}` : "force-pushed";

type Of<K extends TimelineItem["kind"]> = Extract<TimelineItem, { kind: K }>;

const LINES: { [K in TimelineItem["kind"]]: (item: Of<K>) => TimelineLine } = {
  opened: () => ({ icon: "pullRequest", tone: "success", did: "opened this pull request" }),
  commits: ({ commits }) => ({
    icon: "commit",
    tone: "neutral",
    did: `pushed ${plural(commits.length, "commit")}`,
  }),
  force_pushed: ({ before, after }) => ({
    icon: "forcePush",
    tone: "neutral",
    did: forcePushed(before, after),
  }),
  review_requested: ({ reviewer }) => ({
    icon: "userPlus",
    tone: "neutral",
    did: `asked ${reviewer} for a review`,
  }),
  review_request_removed: ({ reviewer }) => ({
    icon: "userMinus",
    tone: "neutral",
    did: `removed the review request for ${reviewer}`,
  }),
  reviewed: ({ state }) => REVIEWS[state],
  commented: () => ({ icon: "message", tone: "neutral", did: "commented" }),
  labeled: () => ({ icon: "tag", tone: "neutral", did: "added" }),
  unlabeled: () => ({ icon: "tag", tone: "neutral", did: "removed" }),
  renamed: ({ from, to }) => ({
    icon: "pencil",
    tone: "neutral",
    did: `changed the title from “${from}” to “${to}”`,
  }),
  base_changed: ({ from, to }) => ({
    icon: "branch",
    tone: "neutral",
    did: `changed the base branch from ${from} to ${to}`,
  }),
  ready_for_review: () => ({ icon: "eye", tone: "neutral", did: "marked this ready for review" }),
  converted_to_draft: () => ({
    icon: "pullRequestDraft",
    tone: "neutral",
    did: "converted this to a draft",
  }),
  merged: ({ sha, into }) => ({
    icon: "merge",
    tone: "info",
    did: sha ? `merged ${shortSha(sha)} into ${into}` : `merged this into ${into}`,
  }),
  closed: () => ({ icon: "pullRequestClosed", tone: "danger", did: "closed this" }),
  reopened: () => ({ icon: "pullRequest", tone: "success", did: "reopened this" }),
};

export const timelineLine = <K extends TimelineItem["kind"]>(item: Of<K>): TimelineLine =>
  (LINES[item.kind] as (entry: Of<K>) => TimelineLine)(item);

/** The words under the line: a review's or comment's first line. */
export const timelineQuote = (item: TimelineItem): string =>
  item.kind === "reviewed" || item.kind === "commented" ? item.text : "";

/** Where the entry opens on GitHub, for a review or a comment. */
export const timelineUrl = (item: TimelineItem): string | null =>
  (item.kind === "reviewed" || item.kind === "commented") && item.url ? item.url : null;

/** One row of the Timeline after the description: an event, or a review thread on the code. */
export type TimelineRow =
  | { kind: "event"; at: string; item: TimelineItem }
  | { kind: "thread"; at: string; thread: ReviewThread };

/**
 * The events but "opened", whose time the description takes, and the review threads, oldest first.
 * At the same moment an event comes before a thread: a review before the threads it started.
 */
export function timelineRows(
  items: readonly TimelineItem[],
  threads: readonly ReviewThread[],
): TimelineRow[] {
  const events = items
    .filter((item) => item.kind !== "opened")
    .map((item): TimelineRow => ({ kind: "event", at: item.at, item }));
  const started = threads.map((thread): TimelineRow => ({
    kind: "thread",
    at: thread.createdAt,
    thread,
  }));
  return [...events, ...started].toSorted((a, b) => a.at.localeCompare(b.at));
}

/** `apps/web/a.ts:12`, or the file alone when the thread has no line now. */
export function threadLocation(thread: ReviewThread): string {
  if (thread.line !== null) return `${thread.path}:${thread.line}`;
  return thread.path;
}
