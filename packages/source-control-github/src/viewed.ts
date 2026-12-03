// GitHub's per-viewer "viewed" flag on a PR's file. Private to the viewer, so it
// is set without a confirmation. See docs/internals/04_github.md#traps.
import { graphql, type GraphqlResult } from "./graphql.ts";

const MARK = `mutation Mark($id: ID!, $path: String!) {
  markFileAsViewed(input: { pullRequestId: $id, path: $path }) { clientMutationId }
}`;

const UNMARK = `mutation Unmark($id: ID!, $path: String!) {
  unmarkFileAsViewed(input: { pullRequestId: $id, path: $path }) { clientMutationId }
}`;

export interface ViewedChange {
  /** The PR's GraphQL node id. */
  pullRequestId: string;
  path: string;
  viewed: boolean;
}

/** Marks a file viewed or unviewed. A mutation's error, such as a path not in the PR, fails it. */
export async function setFileViewed(
  token: string,
  change: ViewedChange,
  fetchFn: typeof fetch = fetch,
): Promise<GraphqlResult<void>> {
  const result = await graphql<unknown>(
    token,
    {
      query: change.viewed ? MARK : UNMARK,
      variables: { id: change.pullRequestId, path: change.path },
    },
    fetchFn,
  );
  if (!result.ok) return result;
  const error = result.errors?.[0];
  if (error) return { ok: false, kind: "failed", message: `GitHub refused: ${error.message}` };
  return { ok: true, data: undefined };
}
