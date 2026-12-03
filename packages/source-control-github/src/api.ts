// GitHub REST calls. Main process only: these take the token.
import type { PullRequestRef } from "@okaybox/contracts";

import { httpFailure, type GithubFailure } from "./graphql.ts";

export const API_BASE = "https://api.github.com";

export interface Viewer {
  login: string;
  avatarUrl: string;
}

export type ViewerResult =
  | { ok: true; viewer: Viewer }
  /** `unauthorized` means GitHub rejected the token (401): it was revoked or expired. */
  | { ok: false; unauthorized: boolean; message: string };

export const headers = (token: string): Record<string, string> => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${token}`,
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "okaybox",
});

const toViewer = (body: unknown): Viewer | null => {
  const { login, avatar_url } = (body ?? {}) as { login?: unknown; avatar_url?: unknown };
  return typeof login === "string" && typeof avatar_url === "string"
    ? { login, avatarUrl: avatar_url }
    : null;
};

/** `GET /user`: who the token belongs to. Never throws. */
export async function fetchViewer(
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<ViewerResult> {
  try {
    const res = await fetchFn(`${API_BASE}/user`, { headers: headers(token) });
    if (res.status === 401) {
      return { ok: false, unauthorized: true, message: "GitHub rejected the token." };
    }
    if (!res.ok) {
      return { ok: false, unauthorized: false, message: `GitHub answered ${res.status}.` };
    }
    const viewer = toViewer(await res.json());
    return viewer
      ? { ok: true, viewer }
      : { ok: false, unauthorized: false, message: "GitHub sent an unexpected answer." };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, unauthorized: false, message: `Couldn't reach GitHub: ${reason}` };
  }
}

const OWNER = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;

/** True for a well-formed `owner/repo#number`, safe to put in a request. */
export function isPullRequestRef(value: unknown): value is PullRequestRef {
  const { owner, repo, number } = (value ?? {}) as Partial<Record<keyof PullRequestRef, unknown>>;
  return (
    typeof owner === "string" &&
    OWNER.test(owner) &&
    typeof repo === "string" &&
    REPO.test(repo) &&
    repo !== "." &&
    repo !== ".." &&
    Number.isSafeInteger(number) &&
    (number as number) > 0
  );
}

export type PullRequestCheckResult =
  | { ok: true; status: "unchanged" }
  | { ok: true; status: "changed"; headSha: string; etag: string | null }
  | GithubFailure;

/**
 * `GET pulls/{n}` with the ETag from the last check. A 304 means nothing changed and doesn't
 * count against the rate limit. Never throws.
 */
export async function checkPullRequest(
  token: string,
  request: { ref: PullRequestRef; etag: string | null },
  fetchFn: typeof fetch = fetch,
): Promise<PullRequestCheckResult> {
  const { owner, repo, number } = request.ref;
  const conditional: Record<string, string> = request.etag ? { "If-None-Match": request.etag } : {};
  try {
    const res = await fetchFn(`${API_BASE}/repos/${owner}/${repo}/pulls/${number}`, {
      headers: { ...headers(token), ...conditional },
    });
    if (res.status === 304) return { ok: true, status: "unchanged" };
    if (!res.ok) return httpFailure(res);
    const { head } = (await res.json()) as { head?: { sha?: unknown } };
    if (typeof head?.sha !== "string") {
      return { ok: false, kind: "failed", message: "GitHub sent an unexpected answer." };
    }
    return { ok: true, status: "changed", headSha: head.sha, etag: res.headers.get("etag") };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, kind: "failed", message: `Couldn't reach GitHub: ${reason}` };
  }
}
