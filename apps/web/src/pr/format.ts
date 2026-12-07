// How the PR screen words its data. Pure, so it's tested.
import type {
  ChangedFile,
  InboxItem,
  PullRequest,
  PullRequestState,
  ReviewThread,
} from "@okaybox/contracts";
import { textParts } from "@okaybox/shared";

/** `retry.ts:58`, or the file alone for a thread without a line. */
export function threadPlace(thread: ReviewThread): string {
  const file = thread.path.slice(thread.path.lastIndexOf("/") + 1);
  if (thread.line !== null) return `${file}:${thread.line}`;
  return thread.outdated ? `${file} (outdated)` : file;
}

export const threadStatus = (thread: ReviewThread): string =>
  thread.resolved ? "Resolved" : "Unresolved";

/**
 * A thread comment as text and suggestion blocks. Text loses its HTML comments and the blank lines
 * around it; a stretch left empty is dropped.
 */
export const commentParts = (body: string): ReturnType<typeof textParts> =>
  textParts(body)
    .map((part) => (part.kind === "text" ? { ...part, text: visibleBody(part.text) } : part))
    .filter((part) => part.kind === "suggestion" || part.text !== "");

/** The description as GitHub shows it: without HTML comments, such as a PR template's hints. */
export const visibleBody = (body: string): string => body.replace(/<!--[\s\S]*?-->/g, "").trim();

const count = (n: number, one: string) => (n === 1 ? `1 ${one}` : `${n} ${one}s`);

/** `2 drafts · 1 thread`; "" without either. */
export function fileNotes({ threads }: ChangedFile, drafts: number): string {
  const notes = [
    drafts > 0 ? count(drafts, "draft") : "",
    threads > 0 ? count(threads, "thread") : "",
  ];
  return notes.filter(Boolean).join(" · ");
}

export const viewedCount = (files: ChangedFile[]): number =>
  files.filter((file) => file.viewed).length;

/** True when GitHub has a head commit the screen doesn't show yet. */
export const hasNewCommits = (pr: PullRequest | null, latestHead: string | null): boolean =>
  pr !== null && latestHead !== null && latestHead !== pr.headSha;

export interface Heading {
  title: string;
  number: number;
  state: PullRequestState;
  author: string;
  /** "" until the detail arrives. */
  authorAvatar: string;
  url: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  isDraft: boolean;
  /** The branches, once the detail has arrived. */
  branches: { head: string; base: string } | null;
}

/** The header, from the detail when it's here, else from the inbox so it paints at once. */
export function heading(item: InboxItem | null, pr: PullRequest | null): Heading | null {
  const from = pr ?? item;
  if (!from) return null;
  return {
    title: from.title,
    number: from.ref.number,
    state: pr?.state ?? (from.isDraft ? "draft" : "open"),
    author: from.author,
    authorAvatar: pr?.authorAvatar ?? "",
    url: from.url,
    additions: from.additions,
    deletions: from.deletions,
    changedFiles: from.changedFiles,
    isDraft: from.isDraft,
    branches: pr ? { head: pr.headRef, base: pr.baseRef } : null,
  };
}
