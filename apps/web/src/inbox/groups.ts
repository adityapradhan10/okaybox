// The sidebar's folders: one per repository, in the order of each one's first PR in the inbox
// (review requests, longest waiting first, then the viewer's own), so the top row is still the
// request that has waited longest. Inside a folder, PRs keep the inbox's order. Pure, so it's tested.
import type { Inbox, InboxItem, PullRequestRef } from "@okaybox/contracts";

export interface RepoGroup {
  /** `owner/repo`. */
  repo: string;
  items: InboxItem[];
  collapsed: boolean;
}

export const repoOf = (ref: Pick<PullRequestRef, "owner" | "repo">) => `${ref.owner}/${ref.repo}`;

/** Every repository with a PR in the inbox, in the inbox's order, whatever is shown. */
export function allGroups(inbox: Inbox | null): RepoGroup[] {
  const byRepo = new Map<string, InboxItem[]>();
  for (const item of inbox?.items ?? []) {
    const repo = repoOf(item.ref);
    byRepo.set(repo, [...(byRepo.get(repo) ?? []), item]);
  }
  const collapsed = new Set(inbox?.layout.collapsed ?? []);
  return [...byRepo].map(([repo, items]) => ({ repo, items, collapsed: collapsed.has(repo) }));
}

/** The folders the sidebar shows: only the chosen repository, when there is one. */
export function shownGroups(inbox: Inbox | null): RepoGroup[] {
  const only = inbox?.layout.only ?? null;
  const groups = allGroups(inbox);
  return only === null ? groups : groups.filter((group) => group.repo === only);
}

/**
 * The PRs `J` and `K` move through: those in shown, open folders. The open PR keeps its place
 * even when its folder is collapsed, so moving from it goes to its neighbours.
 */
export function navigable(inbox: Inbox | null, open: PullRequestRef | null): InboxItem[] {
  const openRepo = open ? repoOf(open) : null;
  return shownGroups(inbox).flatMap((group) =>
    group.collapsed
      ? group.items.filter(
          (item) => repoOf(item.ref) === openRepo && item.ref.number === open?.number,
        )
      : group.items,
  );
}

/** The collapsed list after collapsing or expanding `repo`. */
export function toggled(collapsed: readonly string[], repo: string): string[] {
  return collapsed.includes(repo)
    ? collapsed.filter((name) => name !== repo)
    : [...collapsed, repo];
}
