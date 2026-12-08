// Posting a review: the only call that shows other people something. One request carries the event,
// the summary and every comment, so GitHub takes all of it or none. GitHub has no idempotency key,
// so after a lost answer main looks through the viewer's own reviews before it sends again.
// See docs/internals/04_github.md#posting-a-review.
import type { PullRequestRef, ReviewEvent } from "@okaybox/contracts";

import { API_BASE, headers } from "./api.ts";
import { graphql, httpFailure, type GithubFailure, type GraphqlResult } from "./graphql.ts";
import { notFound } from "./pullRequest.ts";
import { present } from "./threads.ts";

/** Without it, a dropped connection leaves the viewer waiting for minutes. */
const TIMEOUT = 30_000;

const timed =
  (fetchFn: typeof fetch): typeof fetch =>
  (url, init) =>
    fetchFn(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });

/** An inline comment. A range runs from `line` to `endLine`, on one side of one hunk. */
export interface ReviewComment {
  path: string;
  side: "LEFT" | "RIGHT";
  line: number;
  endLine?: number;
  body: string;
}

export interface ReviewRequest {
  ref: PullRequestRef;
  event: ReviewEvent;
  /** "" for none. */
  summary: string;
  /** The commit the comments' lines are on. */
  headSha: string;
  comments: ReviewComment[];
}

function toApi({ path, side, line, endLine, body }: ReviewComment) {
  return endLine === undefined
    ? { path, side, line, body }
    : { path, side, start_side: side, start_line: line, line: endLine, body };
}

interface Refusal {
  message?: string;
  errors?: Array<string | { message?: string }>;
}

/** GitHub's own words for refusing: its errors, or else its message. */
function reasonIn({ message, errors }: Refusal): string {
  const said = (Array.isArray(errors) ? errors : []).map((error) =>
    typeof error === "string" ? error : (error.message ?? ""),
  );
  return said.filter(Boolean).join(". ") || message || "";
}

const isLimit = (res: Response, reason: string) =>
  res.status === 429 || (res.status === 403 && /rate limit|abuse/i.test(reason));

async function refused(res: Response): Promise<GithubFailure> {
  const body = (await res.json().catch(() => null)) as Refusal | null;
  const reason = reasonIn(body ?? {}) || `it answered ${res.status}`;
  if (isLimit(res, reason)) {
    return {
      ok: false,
      kind: "rate_limited",
      message: "GitHub is limiting new reviews. Try again in a minute.",
      retryAt: null,
    };
  }
  if (res.status === 401) return httpFailure(res);
  return { ok: false, kind: "failed", message: `GitHub refused the review: ${reason}` };
}

const lost = (why: string): GithubFailure => ({ ok: false, kind: "offline", message: why });

/**
 * Posts one review and returns its page. Any failure but `offline` means nothing was posted.
 * `offline` means GitHub's answer never came, or was a server error: the review may have landed.
 * Never throws.
 */
export async function postReview(
  token: string,
  { ref, event, summary, headSha, comments }: ReviewRequest,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: true; url: string } | GithubFailure> {
  const { owner, repo, number } = ref;
  try {
    const res = await timed(fetchFn)(`${API_BASE}/repos/${owner}/${repo}/pulls/${number}/reviews`, {
      method: "POST",
      headers: { ...headers(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        commit_id: headSha,
        event,
        body: summary,
        comments: comments.map(toApi),
      }),
    });
    if (res.status >= 500) return lost(`GitHub answered ${res.status}.`);
    if (!res.ok) return await refused(res);
    const { html_url: url } = (await res.json()) as { html_url?: unknown };
    return typeof url === "string" ? { ok: true, url } : lost("GitHub sent an unexpected answer.");
  } catch (error) {
    return lost(error instanceof Error ? error.message : String(error));
  }
}

/** One of the viewer's reviews on a PR. */
export interface OwnReview {
  id: string;
  url: string;
  /** `PENDING` is one they started on github.com and haven't submitted. Only they see it. */
  state: "PENDING" | "COMMENTED" | "APPROVED" | "CHANGES_REQUESTED" | "DISMISSED";
  /** Null when the commit is gone, after a force push. */
  headSha: string | null;
  /** Null while it's pending. */
  submittedAt: string | null;
  /** The summary, as GitHub has it. */
  body: string;
  /** Its inline comments' text, as GitHub has it: the first 100. */
  comments: string[];
  /** How many inline comments it has, all of them. */
  commentCount: number;
}

interface ReviewNode extends Pick<OwnReview, "id" | "url" | "state" | "submittedAt" | "body"> {
  commit: { oid: string } | null;
  comments: { totalCount: number; nodes: Array<{ body: string } | null> };
}

interface Data {
  repository: { pullRequest: { reviews: { nodes: Array<ReviewNode | null> } } | null } | null;
}

const QUERY = `query OwnReviews($owner: String!, $repo: String!, $number: Int!, $login: String!) {
  repository(owner: $owner, name: $repo) { pullRequest(number: $number) {
    reviews(last: 100, author: $login) {
      nodes { id url state submittedAt body commit { oid } comments(first: 100) { totalCount nodes { body } } }
    }
  } }
}`;

/**
 * The viewer's own last 100 reviews on a PR, an unfinished one included, with their text so a lost
 * review can be told from a similar one. Costs 1 point.
 */
export async function fetchOwnReviews(
  token: string,
  { ref, login }: { ref: PullRequestRef; login: string },
  fetchFn: typeof fetch = fetch,
): Promise<GraphqlResult<OwnReview[]>> {
  const request = { query: QUERY, variables: { ...ref, login } };
  const result = await graphql<Data>(token, request, timed(fetchFn));
  if (!result.ok) return result;
  // A review missing from a partial answer could be the one main is looking for.
  const error = result.errors?.[0];
  if (error) return { ok: false, kind: "failed", message: `GitHub refused: ${error.message}` };
  const pr = result.data.repository?.pullRequest;
  if (!pr) return notFound(ref);
  const reviews = present(pr.reviews.nodes).map(({ commit, comments, ...review }): OwnReview => ({
    ...review,
    headSha: commit?.oid ?? null,
    comments: present(comments.nodes).map(({ body }) => body),
    commentCount: comments.totalCount,
  }));
  return { ok: true, data: reviews };
}
