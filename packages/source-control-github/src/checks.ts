// A PR's checks: the counts by state for the merge box, and every check run and commit status on
// the head commit for the list. The first 100 come with the PR's query; further pages of 100 cost
// 1 point each. See docs/internals/04_github.md#calls.
import type { CheckCounts, CheckRun, CheckState, PullRequestRef } from "@okaybox/contracts";

import { graphql, type GraphqlResult } from "./graphql.ts";
import { present, type Login } from "./threads.ts";

/** The fields of one check run or status, inside `contexts(…) { nodes { … } }`. */
export const CONTEXT_FIELDS = `typename: __typename
  ... on CheckRun { name status conclusion startedAt completedAt detailsUrl url
    checkSuite { app { name } workflowRun { workflow { name } } } }
  ... on StatusContext { context state description targetUrl creator { login } }`;

const PAGE_QUERY = `query Checks($owner: String!, $repo: String!, $number: Int!, $cursor: String) {
  repository(owner: $owner, name: $repo) { pullRequest(number: $number) {
    statusCheckRollup { contexts(first: 100, after: $cursor) {
      pageInfo { hasNextPage endCursor } nodes { ${CONTEXT_FIELDS} }
    } }
  } }
}`;

/** At most 1,000 checks, in 10 queries. */
const MAX_PAGES = 10;

interface CheckRunNode {
  typename: "CheckRun";
  name: string;
  status: string;
  conclusion: string | null;
  startedAt: string | null;
  completedAt: string | null;
  detailsUrl: string | null;
  url: string | null;
  checkSuite: {
    app: { name: string } | null;
    workflowRun: { workflow: { name: string } } | null;
  } | null;
}

interface StatusNode {
  typename: "StatusContext";
  context: string;
  state: string;
  description: string | null;
  targetUrl: string | null;
  creator: Login | null;
}

export type ContextNode = CheckRunNode | StatusNode;

interface StateCount {
  state: string;
  count: number;
}

export interface ContextsPage {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  checkRunCountsByState: StateCount[];
  statusContextCountsByState: StateCount[];
  nodes: Array<ContextNode | null>;
}

export interface CheckRollup {
  contexts: ContextsPage;
}

const COUNTED: Record<string, keyof CheckCounts> = {
  SUCCESS: "passed",
  NEUTRAL: "passed",
  FAILURE: "failed",
  ERROR: "failed",
  TIMED_OUT: "failed",
  CANCELLED: "failed",
  STARTUP_FAILURE: "failed",
  ACTION_REQUIRED: "failed",
  PENDING: "pending",
  EXPECTED: "pending",
  QUEUED: "pending",
  IN_PROGRESS: "pending",
  WAITING: "pending",
  REQUESTED: "pending",
};

/** Counts check runs and commit statuses together. Skipped and stale ones aren't counted. */
export function countChecks(
  rollup: {
    contexts: Pick<ContextsPage, "checkRunCountsByState" | "statusContextCountsByState">;
  } | null,
): CheckCounts {
  const counts: CheckCounts = { passed: 0, failed: 0, pending: 0 };
  const states = rollup
    ? [...rollup.contexts.checkRunCountsByState, ...rollup.contexts.statusContextCountsByState]
    : [];
  for (const { state, count } of states) {
    const bucket = COUNTED[state];
    if (bucket) counts[bucket] += count;
  }
  return counts;
}

/** A finished check run's conclusion, or a status's state, as one of ours. */
function stateOf(word: string | null): CheckState {
  const bucket = word ? COUNTED[word] : undefined;
  return bucket === "passed" || bucket === "failed" || bucket === "pending" ? bucket : "skipped";
}

const toStatus = (node: StatusNode): CheckRun => ({
  name: node.context,
  source: node.creator?.login ?? null,
  state: stateOf(node.state),
  description: node.description || null,
  startedAt: null,
  completedAt: null,
  url: node.targetUrl || null,
});

/** The workflow that ran it, or else its app. */
const sourceOf = ({ checkSuite: suite }: CheckRunNode) =>
  suite?.workflowRun?.workflow.name ?? suite?.app?.name ?? null;

const toCheck = (node: ContextNode): CheckRun =>
  node.typename === "StatusContext"
    ? toStatus(node)
    : {
        name: node.name,
        source: sourceOf(node),
        state: node.status === "COMPLETED" ? stateOf(node.conclusion) : "pending",
        description: null,
        startedAt: node.startedAt,
        completedAt: node.completedAt,
        url: node.detailsUrl || node.url || null,
      };

const RANK: Record<CheckState, number> = { failed: 0, pending: 1, passed: 2, skipped: 3 };

/** Failing first, then running, passed and skipped; by name within each. */
export function orderChecks(checks: CheckRun[]): CheckRun[] {
  return checks.toSorted(
    (a, b) =>
      RANK[a.state] - RANK[b.state] ||
      a.name.localeCompare(b.name) ||
      (a.source ?? "").localeCompare(b.source ?? ""),
  );
}

export const toChecks = (nodes: Array<ContextNode | null>): CheckRun[] =>
  present(nodes).map(toCheck);

interface Data {
  repository: {
    pullRequest: { statusCheckRollup: { contexts: ContextsPage } | null } | null;
  } | null;
}

/** The checks after the first page, one query per 100. */
export async function restOfChecks(
  token: string,
  request: { ref: PullRequestRef; cursor: string | null },
  fetchFn: typeof fetch,
): Promise<GraphqlResult<CheckRun[]>> {
  const checks: CheckRun[] = [];
  let cursor = request.cursor;
  for (let page = 1; cursor && page < MAX_PAGES; page += 1) {
    const result = await graphql<Data>(
      token,
      { query: PAGE_QUERY, variables: { ...request.ref, cursor } },
      fetchFn,
    );
    if (!result.ok) return result;
    const contexts = result.data.repository?.pullRequest?.statusCheckRollup?.contexts;
    // The head moved and its checks went with it: keep what was read.
    if (!contexts) break;
    checks.push(...toChecks(contexts.nodes));
    cursor = contexts.pageInfo.hasNextPage ? contexts.pageInfo.endCursor : null;
  }
  return { ok: true, data: checks };
}
