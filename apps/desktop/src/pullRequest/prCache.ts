// Each opened PR's detail and the ETag of its last check, on disk under
// userData/cached/prs, so a PR opened before opens without a network call after a
// restart. One folder per viewer, one file per PR; a PR's file goes when the PR
// leaves the viewer's inbox. Safe to delete. See docs/internals/05_storage-and-privacy.md.
import type { PullRequest, PullRequestRef, PullRequestTimeline } from "@okaybox/contracts";
import { isGitHubLogin } from "@okaybox/source-control-github";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { WriteQueue } from "../data/writeQueue.ts";

export interface StoredPullRequest {
  pr: PullRequest;
  /** From the last check; null until the first one. */
  etag: string | null;
  /** The head commit GitHub reported at the last check, which may be newer than `pr`'s. */
  latestHead: string;
  /** The PR's history, once the Timeline tab asked for it; dropped when the PR is fetched again. */
  timeline?: PullRequestTimeline;
}

export interface PullRequestCache {
  read(login: string, ref: PullRequestRef): Promise<StoredPullRequest | null>;
  write(login: string, stored: StoredPullRequest): Promise<void>;
  /** Deletes the viewer's PRs other than these. Call inside the write queue. */
  keepOnly(login: string, refs: PullRequestRef[]): Promise<void>;
}

/**
 * Bump when `PullRequest` or the stored shape changes; older files are ignored and replaced, so
 * the renderer never gets a PR missing a field it reads.
 */
const VERSION = 4;

const keyOf = (ref: PullRequestRef) => `${ref.owner}/${ref.repo}#${ref.number}`;

const nameOf = (ref: PullRequestRef) =>
  `${createHash("sha256").update(keyOf(ref)).digest("hex")}.json`;

const isList = (value: unknown) => Array.isArray(value);

const isPullRequest = (value: unknown, key: string): value is PullRequest => {
  const pr = value as Partial<PullRequest> | null;
  return (
    pr?.ref !== undefined &&
    keyOf(pr.ref) === key &&
    typeof pr.id === "string" &&
    typeof pr.title === "string" &&
    typeof pr.headSha === "string" &&
    typeof pr.baseSha === "string" &&
    typeof pr.merge === "object" &&
    pr.merge !== null &&
    [pr.files, pr.threads, pr.linkedIssues, pr.reviewers, pr.labels].every(isList)
  );
};

const isTimeline = (value: unknown): value is PullRequestTimeline =>
  isList((value as Partial<PullRequestTimeline> | null)?.items);

function parse(text: string, key: string): StoredPullRequest | null {
  const value = JSON.parse(text) as Record<string, unknown> | null;
  if (value?.version !== VERSION) return null;
  const { pr, etag, latestHead, timeline } = value;
  if (!isPullRequest(pr, key) || typeof latestHead !== "string") return null;
  if (etag !== null && typeof etag !== "string") return null;
  return isTimeline(timeline) ? { pr, etag, latestHead, timeline } : { pr, etag, latestHead };
}

export function prCache(dir: string, inOrder: WriteQueue): PullRequestCache {
  // Logins are checked and repo names hashed, so no name can point outside the folder.
  const folderOf = (login: string) => (isGitHubLogin(login) ? path.join(dir, login) : null);
  return {
    async read(login, ref) {
      const folder = folderOf(login);
      if (!folder) return null;
      try {
        return parse(await readFile(path.join(folder, nameOf(ref)), "utf8"), keyOf(ref));
      } catch {
        return null;
      }
    },
    write: (login, stored) =>
      inOrder(async () => {
        const folder = folderOf(login);
        if (!folder) return;
        await mkdir(folder, { recursive: true, mode: 0o700 });
        // Write then rename, so a crash mid-write never leaves half a file.
        const file = path.join(folder, nameOf(stored.pr.ref));
        await writeFile(`${file}.tmp`, JSON.stringify({ version: VERSION, ...stored }), {
          mode: 0o600,
        });
        await rename(`${file}.tmp`, file);
      }),
    async keepOnly(login, refs) {
      const folder = folderOf(login);
      if (!folder) return;
      const kept = new Set(refs.map(nameOf));
      const names = await readdir(folder).catch(() => []);
      await Promise.all(
        names
          .filter((name) => !kept.has(name))
          .map((name) => rm(path.join(folder, name), { force: true })),
      );
    },
  };
}
