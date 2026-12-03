// The PR screen's data: one GraphQL query for the header, the merge box, the description, the
// commits, the first 100 checks and the first 100 files, then one query per further 100 files or
// checks. See docs/internals/04_github.md.
import type {
  ChangedFile,
  CheckRun,
  CommitSummary,
  LinkedIssue,
  PullRequest,
  PullRequestRef,
  PullRequestState,
  ReviewThread,
} from "@okaybox/contracts";

import { CONTEXT_FIELDS, restOfChecks } from "./checks.ts";
import { graphql, type GraphqlResult } from "./graphql.ts";
import { toMerge, toPerson, type MergeNode } from "./mergeState.ts";
import {
  PERSON,
  REVIEWERS_FIELDS,
  toLabels,
  toReviewers,
  type ReviewersNode,
} from "./reviewers.ts";
import { present, toThread, type Login, type ThreadNode } from "./threads.ts";

const FILES = `pageInfo { hasNextPage endCursor } nodes { path additions deletions viewerViewedState }`;

const DETAIL_QUERY = `query PullRequest($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) { pullRequest(number: $number) {
    id title body url state isDraft additions deletions changedFiles
    headRefName baseRefName headRefOid baseRefOid mergeable reviewDecision
    author { ${PERSON} }
    baseRef { branchProtectionRule { requiredApprovingReviewCount } }
    closingIssuesReferences(first: 5) { nodes { number title url repository { name owner { login } } } }
    latestOpinionatedReviews(first: 100) { nodes { state author { ${PERSON} } } }
    ${REVIEWERS_FIELDS}
    statusCheckRollup { contexts(first: 100) {
      pageInfo { hasNextPage endCursor }
      checkRunCountsByState { state count } statusContextCountsByState { state count }
      nodes { ${CONTEXT_FIELDS} }
    } }
    commits(last: 100) { totalCount nodes { commit {
      oid messageHeadline committedDate url author { name avatarUrl(size: 64) user { login } }
    } } }
    reviewThreads(first: 100) { nodes { isResolved isOutdated path line diffSide
      comments(first: 20) { totalCount nodes { author { ${PERSON} } body createdAt url } }
    } }
    files(first: 100) { ${FILES} }
  } }
}`;

const FILES_QUERY = `query Files($owner: String!, $repo: String!, $number: Int!, $cursor: String) {
  repository(owner: $owner, name: $repo) { pullRequest(number: $number) {
    files(first: 100, after: $cursor) { ${FILES} }
  } }
}`;

/** GitHub lists at most 3,000 files of a PR. */
const MAX_FILE_PAGES = 30;

interface FileNode {
  path: string;
  additions: number;
  deletions: number;
  viewerViewedState: string;
}

interface FilesPage {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: Array<FileNode | null>;
}

interface CommitNode {
  oid: string;
  messageHeadline: string;
  committedDate: string;
  url: string;
  author: { name: string | null; avatarUrl: string | null; user: Login | null } | null;
}

export interface PullRequestNode extends MergeNode, ReviewersNode {
  id: string;
  title: string;
  body: string;
  url: string;
  state: string;
  isDraft: boolean;
  additions: number;
  deletions: number;
  changedFiles: number;
  headRefName: string;
  baseRefName: string;
  headRefOid: string;
  baseRefOid: string;
  author: Login | null;
  closingIssuesReferences: {
    nodes: Array<{
      number: number;
      title: string;
      url: string;
      repository: { name: string; owner: Login };
    } | null>;
  };
  commits: { totalCount: number; nodes: Array<{ commit: CommitNode } | null> };
  reviewThreads: { nodes: Array<ThreadNode | null> };
  files: FilesPage;
}

interface Data<T> {
  repository: { pullRequest: T | null } | null;
}

function toLinkedIssue(
  issue: PullRequestNode["closingIssuesReferences"]["nodes"][number] & object,
  ref: PullRequestRef,
): LinkedIssue {
  const { name, owner } = issue.repository;
  const sameRepo = name === ref.repo && owner.login === ref.owner;
  return {
    label: sameRepo ? `#${issue.number}` : `${owner.login}/${name}#${issue.number}`,
    title: issue.title,
    url: issue.url,
  };
}

function toFiles(nodes: FileNode[], threads: ReviewThread[]): ChangedFile[] {
  const perPath = new Map<string, number>();
  for (const thread of threads) perPath.set(thread.path, (perPath.get(thread.path) ?? 0) + 1);
  return nodes.map((file) => ({
    path: file.path,
    additions: file.additions,
    deletions: file.deletions,
    viewed: file.viewerViewedState === "VIEWED",
    threads: perPath.get(file.path) ?? 0,
  }));
}

const toCommit = (commit: CommitNode): CommitSummary => ({
  sha: commit.oid,
  headline: commit.messageHeadline,
  author: commit.author?.user?.login ?? commit.author?.name ?? "unknown",
  avatarUrl: commit.author?.avatarUrl ?? "",
  committedAt: commit.committedDate,
  url: commit.url,
});

function stateOf({ state, isDraft }: PullRequestNode): PullRequestState {
  if (state === "MERGED") return "merged";
  if (state === "CLOSED") return "closed";
  return isDraft ? "draft" : "open";
}

/**
 * Maps the query's pull request to the PR screen's data, with every file already fetched, and the
 * checks past its first 100.
 */
export function toPullRequest(
  node: PullRequestNode,
  ref: PullRequestRef,
  { files, moreChecks = [] }: { files: FileNode[]; moreChecks?: CheckRun[] },
): PullRequest {
  const threads = present(node.reviewThreads.nodes).flatMap((thread) => toThread(thread) ?? []);
  const unresolved = threads.filter((thread) => !thread.resolved);
  const author = toPerson(node.author);
  return {
    ref,
    id: node.id,
    title: node.title,
    body: node.body,
    author: author.login,
    authorAvatar: author.avatarUrl,
    url: node.url,
    state: stateOf(node),
    baseRef: node.baseRefName,
    headRef: node.headRefName,
    baseSha: node.baseRefOid,
    headSha: node.headRefOid,
    isDraft: node.isDraft,
    additions: node.additions,
    deletions: node.deletions,
    changedFiles: node.changedFiles,
    merge: toMerge(node, unresolved, moreChecks),
    linkedIssues: present(node.closingIssuesReferences.nodes).map((issue) =>
      toLinkedIssue(issue, ref),
    ),
    commits: present(node.commits.nodes).map(({ commit }) => toCommit(commit)),
    commitCount: node.commits.totalCount,
    files: toFiles(files, unresolved),
    threads,
    reviewers: toReviewers(node),
    labels: toLabels(node),
  };
}

export const notFound = (ref: PullRequestRef): GraphqlResult<never> => ({
  ok: false,
  kind: "failed",
  message: `${ref.owner}/${ref.repo}#${ref.number} wasn't found, or you can't read it.`,
});

/** The files after the first page, one query per 100. */
async function restOfFiles(
  token: string,
  request: { ref: PullRequestRef; cursor: string | null },
  fetchFn: typeof fetch,
): Promise<GraphqlResult<FileNode[]>> {
  const files: FileNode[] = [];
  let cursor = request.cursor;
  for (let page = 1; cursor && page < MAX_FILE_PAGES; page += 1) {
    const result = await graphql<Data<{ files: FilesPage }>>(
      token,
      { query: FILES_QUERY, variables: { ...request.ref, cursor } },
      fetchFn,
    );
    if (!result.ok) return result;
    const pr = result.data.repository?.pullRequest;
    if (!pr) return notFound(request.ref);
    files.push(...present(pr.files.nodes));
    cursor = pr.files.pageInfo.hasNextPage ? pr.files.pageInfo.endCursor : null;
  }
  return { ok: true, data: files };
}

const nextCursor = ({ pageInfo }: { pageInfo: FilesPage["pageInfo"] }) =>
  pageInfo.hasNextPage ? pageInfo.endCursor : null;

/** Everything the PR screen shows. Costs 1 point, plus 1 per further 100 files or checks. */
export async function fetchPullRequest(
  token: string,
  ref: PullRequestRef,
  fetchFn: typeof fetch = fetch,
): Promise<GraphqlResult<PullRequest>> {
  const result = await graphql<Data<PullRequestNode>>(
    token,
    { query: DETAIL_QUERY, variables: { ...ref } },
    fetchFn,
  );
  if (!result.ok) return result;
  const node = result.data.repository?.pullRequest;
  if (!node) return notFound(ref);
  const contexts = node.statusCheckRollup?.contexts;
  const checks = await restOfChecks(
    token,
    { ref, cursor: contexts ? nextCursor(contexts) : null },
    fetchFn,
  );
  if (!checks.ok) return checks;
  const more = await restOfFiles(token, { ref, cursor: nextCursor(node.files) }, fetchFn);
  if (!more.ok) return more;
  const files = [...present(node.files.nodes), ...more.data];
  return { ok: true, data: toPullRequest(node, ref, { files, moreChecks: checks.data }) };
}
