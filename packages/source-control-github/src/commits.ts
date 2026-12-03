// A PR's commit messages, fetched when a reviewer runs rather than when the PR opens, so opening a
// PR stays one query. See docs/internals/03_reviewers.md#input.
import type { PullRequestRef } from "@okaybox/contracts";

import { graphql, type GraphqlResult } from "./graphql.ts";
import { notFound } from "./pullRequest.ts";
import { present } from "./threads.ts";

/** GitHub's page limit. A PR with more commits sends its newest 100. */
const MAX_COMMITS = 100;

const QUERY = `query Commits($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) { pullRequest(number: $number) {
    commits(last: ${MAX_COMMITS}) { totalCount nodes { commit { oid message } } }
  } }
}`;

interface CommitsNode {
  commits: {
    totalCount: number;
    nodes: Array<{ commit: { oid: string; message: string } } | null>;
  };
}

interface Data {
  repository: { pullRequest: CommitsNode | null } | null;
}

export interface CommitMessages {
  /** Oldest first, up to and including the head commit asked for. */
  messages: string[];
  /** Commits older than these that weren't fetched. */
  omitted: number;
}

/**
 * Commit messages of the PR up to `headSha`, oldest first. Commits pushed after `headSha` are left
 * out, so the messages match the code the reviewer reads. Costs 1 point.
 */
export async function fetchCommitMessages(
  token: string,
  request: { ref: PullRequestRef; headSha: string },
  fetchFn: typeof fetch = fetch,
): Promise<GraphqlResult<CommitMessages>> {
  const { ref, headSha } = request;
  const result = await graphql<Data>(token, { query: QUERY, variables: { ...ref } }, fetchFn);
  if (!result.ok) return result;
  const pr = result.data.repository?.pullRequest;
  if (!pr) return notFound(ref);
  const commits = present(pr.commits.nodes).map((node) => node.commit);
  const head = commits.findIndex((commit) => commit.oid === headSha);
  const kept = head === -1 ? commits : commits.slice(0, head + 1);
  return {
    ok: true,
    data: {
      messages: kept.map((commit) => commit.message.trim()),
      omitted: Math.max(0, pr.commits.totalCount - pr.commits.nodes.length),
    },
  };
}
