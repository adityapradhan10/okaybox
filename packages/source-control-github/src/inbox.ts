// The inbox: every open PR that requests the viewer's review, and every open PR
// they opened, across all their repos, in one GraphQL search per 100 PRs
// (1 point a page). Shape and cost are in
// docs/internals/04_github.md.
import type { ChecksState, InboxItem, ReviewDecision } from "@okaybox/contracts";

import { graphql, type GraphqlResult } from "./graphql.ts";
import { blockedOrgs, namedOrg, type Blocked } from "./orgs.ts";
import { replay, TIMELINE, toEvents, type Timeline } from "./timeline.ts";
import { waitingSince, type Waiting } from "./waiting.ts";

const INBOX_QUERY = `query Inbox($cursor: String) {
  rateLimit { limit remaining resetAt }
  search(type: ISSUE_ADVANCED, query: "is:pr is:open archived:false (review-requested:@me OR author:@me)", first: 100, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest {
      id number title url isDraft createdAt updatedAt reviewDecision additions deletions changedFiles headRefOid viewerDidAuthor
      author { typename: __typename login }
      repository { name owner { login } }
      statusCheckRollup { state }
      ${TIMELINE("last: 30")}
    } }
  }
}`;

/** Earlier review-request events for one PR, when the newest 30 don't name the viewer. */
const EARLIER_QUERY = `query Earlier($id: ID!, $before: String) {
  node(id: $id) { ... on PullRequest { ${TIMELINE("last: 100, before: $before")} } }
}`;

/** At most this many extra pages of earlier events per PR (100 events, 1 point each). */
const EARLIER_PAGES = 3;

interface PullRequestNode {
  id?: string;
  number: number;
  title: string;
  url: string;
  isDraft: boolean;
  createdAt: string;
  /** Absent from fixtures written before it was fetched. */
  updatedAt?: string;
  reviewDecision?: string | null;
  additions: number;
  deletions: number;
  changedFiles: number;
  headRefOid: string;
  viewerDidAuthor?: boolean;
  author: { typename: string; login: string } | null;
  repository: { name: string; owner: { login: string } };
  statusCheckRollup: { state: string } | null;
  timelineItems: Timeline;
}

interface InboxPage {
  rateLimit?: { limit: number; remaining: number; resetAt: string } | null;
  search: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: Array<Partial<PullRequestNode> | null>;
  };
}

export interface InboxViewer {
  login: string;
  /** `org/slug` for each team the viewer is on. */
  teams: string[];
}

/** What's left of the viewer's hourly GraphQL budget after a fetch. */
export interface RateBudget {
  limit: number;
  remaining: number;
  /** When the budget refills, in ms. */
  resetAt: number;
}

export type InboxFetch =
  | {
      ok: true;
      items: InboxItem[];
      /** Orgs the search said it couldn't show PRs from, by login. */
      blocked: Map<string, Blocked>;
      budget: RateBudget | null;
    }
  | Exclude<GraphqlResult<never>, { ok: true }>;

const CHECKS: Record<string, ChecksState> = {
  SUCCESS: "success",
  FAILURE: "failure",
  ERROR: "failure",
  PENDING: "pending",
  EXPECTED: "pending",
};

const DECISIONS: Record<string, ReviewDecision> = {
  APPROVED: "approved",
  CHANGES_REQUESTED: "changes_requested",
  REVIEW_REQUIRED: "review_required",
};

/** Where the PR stands: when it last changed and GitHub's review decision. */
const standing = (node: PullRequestNode): Pick<InboxItem, "updatedAt" | "reviewDecision"> => ({
  updatedAt: node.updatedAt ?? node.createdAt,
  reviewDecision: DECISIONS[node.reviewDecision ?? ""] ?? null,
});

/** The viewer's own PR waits on them from when it was last marked ready for review, or opened. */
const readySince = (node: PullRequestNode): Waiting => {
  const ready = node.timelineItems.nodes
    .flatMap((event) => (event?.typename === "ReadyForReviewEvent" ? [event.createdAt] : []))
    .toSorted()
    .at(-1);
  return { since: ready ?? node.createdAt, approximate: false };
};

const isPullRequest = (node: Partial<PullRequestNode> | null): node is PullRequestNode =>
  typeof node?.number === "number" &&
  node.repository !== undefined &&
  node.timelineItems !== undefined;

/**
 * Maps one search node to an inbox item. Non-PR nodes and hidden ones are dropped.
 * @param earlier events from before the node's own timeline, fetched separately
 */
export function toInboxItem(
  node: Partial<PullRequestNode> | null,
  mine: Set<string>,
  earlier: Timeline["nodes"] = [],
): InboxItem | null {
  if (!isPullRequest(node)) return null;
  const own = node.viewerDidAuthor === true;
  const timeline = [...earlier, ...node.timelineItems.nodes];
  const waiting = own ? readySince(node) : waitingSince(toEvents(timeline), mine, node.createdAt);
  return {
    ref: { owner: node.repository.owner.login, repo: node.repository.name, number: node.number },
    title: node.title,
    author: node.author?.login ?? "ghost",
    authorIsBot: node.author?.typename === "Bot",
    url: node.url,
    isDraft: node.isDraft,
    headSha: node.headRefOid,
    additions: node.additions,
    deletions: node.deletions,
    changedFiles: node.changedFiles,
    checks: CHECKS[node.statusCheckRollup?.state ?? ""] ?? "none",
    own,
    requestedAt: waiting.since,
    requestedAtApproximate: waiting.approximate,
    ...standing(node),
    ...replay(timeline),
  };
}

/** What every call in one inbox fetch shares. */
interface Lookup {
  token: string;
  /** The viewer's reviewer keys. */
  mine: Set<string>;
  fetchFn: typeof fetch;
}

const toBudget = (rate: InboxPage["rateLimit"]): RateBudget | null =>
  rate ? { limit: rate.limit, remaining: rate.remaining, resetAt: Date.parse(rate.resetAt) } : null;

/**
 * Re-maps a PR whose newest 30 events don't name the viewer, with up to EARLIER_PAGES pages of
 * earlier events. If those can't be fetched, the approximate item stands.
 */
async function withEarlierEvents(
  { token, mine, fetchFn }: Lookup,
  node: PullRequestNode,
  item: InboxItem,
): Promise<InboxItem> {
  let best = item;
  let earlier: Timeline["nodes"] = [];
  let info = node.timelineItems.pageInfo;
  for (let page = 0; page < EARLIER_PAGES && best.requestedAtApproximate; page += 1) {
    if (!node.id || !info?.hasPreviousPage) break;
    const result = await graphql<{ node: { timelineItems: Timeline } | null }>(
      token,
      { query: EARLIER_QUERY, variables: { id: node.id, before: info.startCursor } },
      fetchFn,
    );
    if (!result.ok || !result.data.node) break;
    earlier = [...result.data.node.timelineItems.nodes, ...earlier];
    info = result.data.node.timelineItems.pageInfo;
    best = toInboxItem(node, mine, earlier) ?? best;
  }
  return best;
}

/** Maps one page's nodes, looking further back for PRs whose waiting time is approximate. */
async function pageItems(
  lookup: Lookup,
  nodes: InboxPage["search"]["nodes"],
): Promise<InboxItem[]> {
  const items: InboxItem[] = [];
  for (const node of nodes) {
    const item = isPullRequest(node) ? toInboxItem(node, lookup.mine) : null;
    if (!item) continue;
    const approximate = item.requestedAtApproximate && isPullRequest(node);
    items.push(approximate ? await withEarlierEvents(lookup, node, item) : item);
  }
  return items;
}

/**
 * Review requests, longest waiting first, then the viewer's own PRs, most recently updated first.
 * The sidebar's folders and `J`/`K` keep this order.
 */
const inboxOrder = (a: InboxItem, b: InboxItem): number => {
  if (a.own !== b.own) return a.own ? 1 : -1;
  return a.own
    ? b.updatedAt.localeCompare(a.updatedAt)
    : a.requestedAt.localeCompare(b.requestedAt);
};

/** Every PR waiting on the viewer, in `inboxOrder`. Requests are made one at a time. */
export async function fetchInbox(
  token: string,
  viewer: InboxViewer,
  fetchFn: typeof fetch = fetch,
): Promise<InboxFetch> {
  const mine = new Set([`user:${viewer.login}`, ...viewer.teams.map((team) => `team:${team}`)]);
  const lookup: Lookup = { token, mine, fetchFn };
  const items: InboxItem[] = [];
  const blocked = new Map<string, Blocked>();
  let budget: RateBudget | null = null;
  let cursor: string | null = null;
  do {
    const page: GraphqlResult<InboxPage> = await graphql<InboxPage>(
      token,
      { query: INBOX_QUERY, variables: { cursor } },
      fetchFn,
    );
    if (!page.ok) return page;
    for (const [org, access] of blockedOrgs(page.errors, (error) => namedOrg(error.message))) {
      blocked.set(org, access);
    }
    budget = toBudget(page.data.rateLimit) ?? budget;
    items.push(...(await pageItems(lookup, page.data.search.nodes)));
    const info: InboxPage["search"]["pageInfo"] = page.data.search.pageInfo;
    cursor = info.hasNextPage ? info.endCursor : null;
  } while (cursor);
  const sorted = items.toSorted(inboxOrder);
  return { ok: true, items: sorted, blocked, budget };
}
