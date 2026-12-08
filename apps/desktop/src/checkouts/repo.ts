// The git steps for one repository: a blobless bare repo at `repo.git`, and beside it one
// read-only worktree per head commit, named by the commit. Refs under refs/okaybox/pull/<n>/
// record each PR's fetched head and the head of its checkout, so cleanup after a restart
// reads them from git. Run every step inside the repository's queue.
import { access, readdir, rename } from "node:fs/promises";
import path from "node:path";

import { removeTree, setWritable } from "../data/fileModes.ts";

/** Runs git with these args and returns stdout; throws GitFailed on a non-zero exit. */
export type Git = (args: string[], options?: { network?: boolean }) => Promise<string>;

export class GitFailed extends Error {}

export interface RepoPaths {
  /** userData/checkouts/github.com/<owner>/<repo> */
  root: string;
  gitDir: string;
}

export interface PullRefs {
  head?: string;
  checkout?: string;
}

const SHA = /^[0-9a-f]{40}$|^[0-9a-f]{64}$/;

export const isSha = (value: unknown): value is string =>
  typeof value === "string" && SHA.test(value);

const headRef = (n: number) => `refs/okaybox/pull/${n}/head`;
const checkoutRef = (n: number) => `refs/okaybox/pull/${n}/checkout`;

export const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

/** Creates the bare repo once, under a temporary name so a crash never leaves half of one. */
export async function ensureRepo(git: Git, paths: RepoPaths, url: string): Promise<void> {
  if (await exists(paths.gitDir)) return;
  const temp = `${paths.gitDir}.tmp`;
  await removeTree(temp);
  // No templates: nothing copied in from the viewer's machine.
  await git(["init", "--bare", "--quiet", "--template=", temp]);
  const config: [string, string][] = [
    ["remote.origin.url", url],
    ["remote.origin.promisor", "true"],
    ["remote.origin.partialclonefilter", "blob:none"],
    // A PR's symlink to ~/.ssh/id_rsa becomes a small text file holding the path.
    ["core.symlinks", "false"],
  ];
  for (const [key, value] of config) await git(["--git-dir", temp, "config", key, value]);
  await rename(temp, paths.gitDir);
}

/** Fetches the base branch and the PR's head, and returns the head GitHub has now. */
export async function fetchPull(
  git: Git,
  paths: RepoPaths,
  pull: { number: number; baseRef: string },
): Promise<string> {
  await git(
    [
      "--git-dir",
      paths.gitDir,
      "fetch",
      "--quiet",
      "--no-tags",
      "--no-write-fetch-head",
      "--filter=blob:none",
      "origin",
      `+refs/heads/${pull.baseRef}:refs/remotes/origin/${pull.baseRef}`,
      `+refs/pull/${pull.number}/head:${headRef(pull.number)}`,
    ],
    { network: true },
  );
  return (await git(["--git-dir", paths.gitDir, "rev-parse", headRef(pull.number)])).trim();
}

/**
 * Checks out `headSha` beside the repo and makes it read-only. Also reads the base side of the
 * diff, so a reviewer's `git diff` needs no network.
 */
export async function addWorktree(
  git: Git,
  paths: RepoPaths,
  pull: { baseRef: string; headSha: string },
): Promise<string> {
  const dir = path.join(paths.root, pull.headSha);
  await removeTree(dir);
  await git(["--git-dir", paths.gitDir, "worktree", "prune"]);
  const base = `refs/remotes/origin/${pull.baseRef}`;
  await git(
    ["--git-dir", paths.gitDir, "worktree", "add", "--quiet", "--detach", dir, pull.headSha],
    {
      network: true,
    },
  );
  await git(["--git-dir", paths.gitDir, "diff", "--shortstat", `${base}...${pull.headSha}`], {
    network: true,
  });
  await setWritable(dir, false);
  return dir;
}

export async function setCheckout(
  git: Git,
  paths: RepoPaths,
  pull: { number: number; headSha: string },
) {
  await git(["--git-dir", paths.gitDir, "update-ref", checkoutRef(pull.number), pull.headSha]);
}

/** Each PR's refs, by PR number. */
export async function listPulls(git: Git, paths: RepoPaths): Promise<Map<number, PullRefs>> {
  const out = await git([
    "--git-dir",
    paths.gitDir,
    "for-each-ref",
    "--format=%(objectname) %(refname)",
    "refs/okaybox/pull/",
  ]);
  const pulls = new Map<number, PullRefs>();
  for (const line of out.split("\n")) {
    const match = /^(\S+) refs\/okaybox\/pull\/(\d+)\/(head|checkout)$/.exec(line);
    if (!match) continue;
    const number = Number(match[2]);
    pulls.set(number, { ...pulls.get(number), [match[3] as keyof PullRefs]: match[1] });
  }
  return pulls;
}

export async function forgetPull(git: Git, paths: RepoPaths, number: number): Promise<void> {
  for (const ref of [headRef(number), checkoutRef(number)]) {
    await git(["--git-dir", paths.gitDir, "update-ref", "-d", ref]);
  }
}

/**
 * Deletes worktrees no PR's checkout points at, unless `inUse`, and anything else that isn't
 * the repo. Returns whether the whole repository is left unused.
 */
export async function sweep(
  git: Git,
  paths: RepoPaths,
  inUse: (dir: string) => boolean,
): Promise<boolean> {
  if (!(await exists(paths.gitDir))) return true;
  const pulls = await listPulls(git, paths);
  const kept = new Set([...pulls.values()].map((refs) => refs.checkout));
  const names = await readdir(paths.root).catch(() => []);
  const stale = names.filter(
    (name) => name !== "repo.git" && !kept.has(name) && !inUse(path.join(paths.root, name)),
  );
  for (const name of stale) await removeTree(path.join(paths.root, name));
  if (stale.length > 0) await git(["--git-dir", paths.gitDir, "worktree", "prune"]);
  return pulls.size === 0 && names.every((name) => name === "repo.git" || stale.includes(name));
}
