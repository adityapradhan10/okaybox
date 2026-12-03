// A PR's history for the Timeline tab: when it was opened, then its newest 100 events in GitHub's
// order. Fetched when the tab first opens, never with the PR, so opening a PR stays one query.
// Bodies become their first line as plain text here, so no markup reaches the renderer.
// See docs/internals/04_github.md.
import type {
  PrLabel,
  PullRequestRef,
  PullRequestTimeline,
  TimelineActor,
  TimelineItem,
} from "@okaybox/contracts";

import { graphql, type GraphqlResult } from "./graphql.ts";
import { notFound } from "./pullRequest.ts";
import { PERSON } from "./reviewers.ts";
import { present, type Login } from "./threads.ts";

/** GitHub's page limit. */
const EVENTS = 100;

const REVIEWER = `requestedReviewer { typename: __typename
  ... on User { login } ... on Bot { login } ... on Mannequin { login }
  ... on Team { slug organization { login } } }`;

const QUERY = `query Timeline($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) { pullRequest(number: $number) {
    createdAt author { ${PERSON} }
    timelineItems(last: ${EVENTS}, itemTypes: [PULL_REQUEST_COMMIT, HEAD_REF_FORCE_PUSHED_EVENT,
      REVIEW_REQUESTED_EVENT, REVIEW_REQUEST_REMOVED_EVENT, PULL_REQUEST_REVIEW, ISSUE_COMMENT,
      LABELED_EVENT, UNLABELED_EVENT, RENAMED_TITLE_EVENT, BASE_REF_CHANGED_EVENT,
      READY_FOR_REVIEW_EVENT, CONVERT_TO_DRAFT_EVENT, MERGED_EVENT, CLOSED_EVENT, REOPENED_EVENT]) {
      totalCount
      nodes { typename: __typename
        ... on PullRequestCommit { commit { oid messageHeadline committedDate
          author { name avatarUrl(size: 64) user { login } } } }
        ... on HeadRefForcePushedEvent { createdAt actor { ${PERSON} }
          beforeCommit { oid } afterCommit { oid } }
        ... on ReviewRequestedEvent { createdAt actor { ${PERSON} } ${REVIEWER} }
        ... on ReviewRequestRemovedEvent { createdAt actor { ${PERSON} } ${REVIEWER} }
        ... on PullRequestReview { submittedAt author { ${PERSON} } state body url }
        ... on IssueComment { createdAt author { ${PERSON} } body url }
        ... on LabeledEvent { createdAt actor { ${PERSON} } label { name color } }
        ... on UnlabeledEvent { createdAt actor { ${PERSON} } label { name color } }
        ... on RenamedTitleEvent { createdAt actor { ${PERSON} } previousTitle currentTitle }
        ... on BaseRefChangedEvent { createdAt actor { ${PERSON} } previousRefName currentRefName }
        ... on ReadyForReviewEvent { createdAt actor { ${PERSON} } }
        ... on ConvertToDraftEvent { createdAt actor { ${PERSON} } }
        ... on MergedEvent { createdAt actor { ${PERSON} } commit { oid } mergeRefName }
        ... on ClosedEvent { createdAt actor { ${PERSON} } }
        ... on ReopenedEvent { createdAt actor { ${PERSON} } }
      }
    }
  } }
}`;

interface Requested {
  typename?: string;
  login?: string;
  slug?: string;
  organization?: { login: string } | null;
}

/** Every field any of the event types has; each node has only its own. */
export interface EventNode {
  typename: string;
  createdAt?: string;
  submittedAt?: string | null;
  actor?: Login | null;
  author?: Login | null;
  commit?: {
    oid: string;
    messageHeadline?: string;
    committedDate?: string;
    author?: { name: string | null; avatarUrl: string | null; user: Login | null } | null;
  } | null;
  beforeCommit?: { oid: string } | null;
  afterCommit?: { oid: string } | null;
  requestedReviewer?: Requested | null;
  state?: string;
  body?: string;
  url?: string;
  label?: PrLabel | null;
  previousTitle?: string;
  currentTitle?: string;
  previousRefName?: string;
  currentRefName?: string;
  mergeRefName?: string;
}

export interface HistoryNode {
  createdAt: string;
  author: Login | null;
  timelineItems: { totalCount: number; nodes: Array<EventNode | null> };
}

interface Data {
  repository: { pullRequest: HistoryNode | null } | null;
}

const actorOf = (login: Login | null | undefined): TimelineActor => ({
  login: login?.login ?? "ghost",
  avatarUrl: login?.avatarUrl ?? "",
});

/** The first line with words in it, as plain text: no HTML, markdown marks or link targets. */
export function firstLine(body: string): string {
  const lines = body
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/<[^>]+>/g, "")
        .replace(/^\s*(#+|>+|[-*+]|\d+\.)\s+/, "")
        .replace(/[*_`~]+/g, "")
        .trim(),
    );
  const line = lines.find((text) => text !== "" && !/^-{3,}$/.test(text)) ?? "";
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}

const reviewerOf = (node: Requested | null | undefined): string => {
  if (node?.typename === "Team" && node.slug && node.organization) {
    return `${node.organization.login}/${node.slug}`;
  }
  return node?.login ?? "someone";
};

const REVIEW_STATES: Record<string, "approved" | "changes_requested" | "commented" | "dismissed"> =
  {
    APPROVED: "approved",
    CHANGES_REQUESTED: "changes_requested",
    COMMENTED: "commented",
    DISMISSED: "dismissed",
  };

type Detail = TimelineItem extends infer Item
  ? Item extends TimelineItem
    ? Omit<Item, "at" | "actor">
    : never
  : never;

const labelEvent =
  (kind: "labeled" | "unlabeled") =>
  ({ label }: EventNode): Detail | null =>
    label ? { kind, label } : null;

/** Each event other than a commit or a review, by its type. Others aren't shown. */
const DETAILS: Record<string, (node: EventNode) => Detail | null> = {
  ReadyForReviewEvent: () => ({ kind: "ready_for_review" }),
  ConvertToDraftEvent: () => ({ kind: "converted_to_draft" }),
  ClosedEvent: () => ({ kind: "closed" }),
  ReopenedEvent: () => ({ kind: "reopened" }),
  HeadRefForcePushedEvent: (node) => ({
    kind: "force_pushed",
    before: node.beforeCommit?.oid ?? null,
    after: node.afterCommit?.oid ?? null,
  }),
  ReviewRequestedEvent: (node) => ({
    kind: "review_requested",
    reviewer: reviewerOf(node.requestedReviewer),
  }),
  ReviewRequestRemovedEvent: (node) => ({
    kind: "review_request_removed",
    reviewer: reviewerOf(node.requestedReviewer),
  }),
  IssueComment: (node) => ({
    kind: "commented",
    text: firstLine(node.body ?? ""),
    url: node.url ?? "",
  }),
  LabeledEvent: labelEvent("labeled"),
  UnlabeledEvent: labelEvent("unlabeled"),
  RenamedTitleEvent: (node) => ({
    kind: "renamed",
    from: node.previousTitle ?? "",
    to: node.currentTitle ?? "",
  }),
  BaseRefChangedEvent: (node) => ({
    kind: "base_changed",
    from: node.previousRefName ?? "",
    to: node.currentRefName ?? "",
  }),
  MergedEvent: (node) => ({
    kind: "merged",
    sha: node.commit?.oid ?? "",
    into: node.mergeRefName ?? "",
  }),
};

/** An event other than a commit or a review, or null for one okaybox doesn't show. */
function eventOf(node: EventNode): TimelineItem | null {
  const detail = DETAILS[node.typename]?.(node);
  if (!detail) return null;
  const item: TimelineItem = {
    ...detail,
    at: node.createdAt ?? "",
    actor: actorOf(node.actor ?? node.author),
  };
  return item;
}

function reviewOf(node: EventNode): TimelineItem | null {
  const state = REVIEW_STATES[node.state ?? ""];
  // A pending review is the viewer's own unsent one: not part of the PR's history yet.
  if (!state || !node.submittedAt) return null;
  const text = firstLine(node.body ?? "");
  return {
    kind: "reviewed",
    at: node.submittedAt,
    actor: actorOf(node.author),
    state,
    text,
    url: node.url ?? "",
  };
}

type CommitAuthor = NonNullable<EventNode["commit"]>["author"];

/** The commit's GitHub account, or the name in the commit when it's no account. */
const committer = (author: CommitAuthor): TimelineActor => ({
  login: author?.user?.login ?? author?.name ?? "unknown",
  avatarUrl: author?.avatarUrl ?? "",
});

/** Adds a commit to the push before it when that's the entry just before, else starts one. */
function addCommit(items: TimelineItem[], commit: NonNullable<EventNode["commit"]>): void {
  const entry = { sha: commit.oid, headline: commit.messageHeadline ?? "" };
  const last = items.at(-1);
  if (last?.kind === "commits") last.commits.push(entry);
  else {
    items.push({
      kind: "commits",
      at: commit.committedDate ?? "",
      actor: committer(commit.author),
      commits: [entry],
    });
  }
}

/** The PR's history from the query, oldest first, starting with when it was opened. */
export function toTimeline(node: HistoryNode): PullRequestTimeline {
  const nodes = present(node.timelineItems.nodes);
  const items: TimelineItem[] = [
    { kind: "opened", at: node.createdAt, actor: actorOf(node.author) },
  ];
  for (const event of nodes) {
    if (event.typename === "PullRequestCommit") {
      if (event.commit) addCommit(items, event.commit);
      continue;
    }
    if (event.typename === "PullRequestReview") {
      const review = reviewOf(event);
      if (review) items.push(review);
      continue;
    }
    const item = eventOf(event);
    if (item) items.push(item);
  }
  return {
    items,
    earlier: Math.max(0, node.timelineItems.totalCount - node.timelineItems.nodes.length),
  };
}

/** The PR's newest 100 events. Costs 1 point. */
export async function fetchTimeline(
  token: string,
  ref: PullRequestRef,
  fetchFn: typeof fetch = fetch,
): Promise<GraphqlResult<PullRequestTimeline>> {
  const result = await graphql<Data>(token, { query: QUERY, variables: { ...ref } }, fetchFn);
  if (!result.ok) return result;
  const pr = result.data.repository?.pullRequest;
  if (!pr) return notFound(ref);
  return { ok: true, data: toTimeline(pr) };
}
