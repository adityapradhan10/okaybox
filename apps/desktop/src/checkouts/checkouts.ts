// Read-only copies of PR heads for reviewers to read, never the viewer's working copy: one
// blobless repo per repository and one worktree per head commit, under userData/checkouts.
// Git work on one repository runs one step at a time; two runs on the same head share its
// worktree; each PR keeps only its latest checked-out head, and nothing once it leaves the
// inbox. See docs/internals/03_reviewers.md#checkouts.
import type { PullRequestRef } from "@okaybox/contracts";
import { isPullRequestRef } from "@okaybox/source-control-github";
import { readdir, rmdir } from "node:fs/promises";
import path from "node:path";

import { removeTree } from "../data/fileModes.ts";
import { createWriteQueue, type WriteQueue } from "../data/writeQueue.ts";
import { gitVersion, MIN_GIT, type GitAuth, type RunGit } from "./git.ts";
import {
  addWorktree,
  ensureRepo,
  exists,
  fetchPull,
  forgetPull,
  GitFailed,
  isSha,
  listPulls,
  setCheckout,
  sweep,
  type Git,
  type RepoPaths,
} from "./repo.ts";

interface CheckoutRequest {
  ref: PullRequestRef;
  baseRef: string;
  /** The head the viewer is looking at; the checkout is of exactly this commit. */
  headSha: string;
}

interface Checkout {
  /** The read-only worktree: the reviewer's working directory. */
  dir: string;
  /** Call once when the run ends, so a superseded head can be removed. */
  release(): void;
}

type CheckoutResult =
  | { ok: true; checkout: Checkout }
  | {
      ok: false;
      /**
       * no-git: missing or older than 2.31. moved: the PR's head is now `latestHead`.
       * failed: git failed (network, access, a deleted branch). stopped: cancelled or cleared.
       */
      reason: "no-git" | "moved" | "failed" | "stopped";
      message: string;
      latestHead?: string;
    };

export interface CheckoutService {
  /** Never rejects. */
  prepare(request: CheckoutRequest, signal?: AbortSignal): Promise<CheckoutResult>;
  /** Deletes the checkouts of PRs not in `refs`, the viewer's inbox. */
  keepOnly(refs: PullRequestRef[]): Promise<void>;
  /** Stops all git work and runs `remove` before any new git work starts. */
  clear(remove: () => Promise<void>): Promise<void>;
}

export interface CheckoutDeps {
  /** userData/checkouts */
  dir: string;
  git: RunGit;
  /** The viewer's GitHub token, given only to git children that fetch. */
  auth(): GitAuth | null;
  remoteUrl(ref: PullRequestRef): string;
}

const BRANCH = /^(?!-|\/)(?!.*\.\.)[^\s:?*[\\^~]+$/;

const lastLine = (text: string) => text.trim().split("\n").at(-1) ?? "";

const pathsOf = (root: string): RepoPaths => ({ root, gitDir: path.join(root, "repo.git") });

function gitProblem(versionOutput: string): string | null {
  const version = gitVersion(versionOutput);
  if (!version)
    return "Reviewers need git 2.31 or newer to read the PR. Install git and try again.";
  const [major, minor] = version;
  if (major > MIN_GIT[0] || (major === MIN_GIT[0] && minor >= MIN_GIT[1])) return null;
  return `Reviewers need git 2.31 or newer to read the PR. This machine has git ${major}.${minor}.`;
}

export function createCheckouts(deps: CheckoutDeps): CheckoutService {
  const queues = new Map<string, WriteQueue>();
  const pending = new Set<Promise<unknown>>();
  // Active runs per worktree. Cleared, with a new epoch, by clear().
  const leases = new Map<string, number>();
  let epoch = 0;
  let stopAll = new AbortController();
  let gate: Promise<void> = Promise.resolve();
  let gitOk = false;

  const rootOf = (ref: PullRequestRef) =>
    path.join(deps.dir, "github.com", ref.owner.toLowerCase(), ref.repo.toLowerCase());
  const inUse = (dir: string) => leases.has(dir);

  const gitWith =
    (signal: AbortSignal): Git =>
    async (args, options) => {
      signal.throwIfAborted();
      const auth = options?.network ? deps.auth() : null;
      const out = await deps.git({ args, auth, signal });
      if (out.code !== 0) throw new GitFailed(lastLine(out.stderr));
      return out.stdout;
    };

  async function inRepo<T>(root: string, work: (stop: AbortSignal) => Promise<T>): Promise<T> {
    // Work asked for before a clear() is stopped by it, even if it hasn't started yet.
    const stop = stopAll.signal;
    // Wait out every clear() in progress, including one started while waiting.
    for (let open = gate; ; open = gate) {
      await open;
      if (open === gate) break;
    }
    let queue = queues.get(root);
    if (!queue) queues.set(root, (queue = createWriteQueue()));
    const done = queue(() => work(stop));
    const settle = () => pending.delete(done);
    pending.add(done);
    done.then(settle, settle);
    return done;
  }

  async function tidy(paths: RepoPaths, signal: AbortSignal): Promise<void> {
    if (!(await sweep(gitWith(signal), paths, inUse))) return;
    await removeTree(paths.root);
    await rmdir(path.dirname(paths.root)).catch(() => undefined);
  }

  function lease(paths: RepoPaths, dir: string): Checkout {
    const leasedIn = epoch;
    leases.set(dir, (leases.get(dir) ?? 0) + 1);
    let released = false;
    return {
      dir,
      release() {
        if (released || leasedIn !== epoch) return;
        released = true;
        const left = (leases.get(dir) ?? 1) - 1;
        if (left > 0) leases.set(dir, left);
        else leases.delete(dir);
        inRepo(paths.root, (stop) => tidy(paths, stop)).catch(() => undefined);
      },
    };
  }

  async function reusable(git: Git, paths: RepoPaths, headSha: string) {
    const dir = path.join(paths.root, headSha);
    if (inUse(dir)) return true;
    const pulls = await listPulls(git, paths).catch(() => new Map());
    const marked = [...pulls.values()].some((refs) => refs.checkout === headSha);
    // The worktree's .git file goes last when a folder is deleted by hand.
    return marked && (await exists(path.join(dir, ".git")));
  }

  async function checkOut(
    paths: RepoPaths,
    request: CheckoutRequest,
    signal: AbortSignal,
  ): Promise<CheckoutResult> {
    const git = gitWith(signal);
    const { ref, headSha } = request;
    if (!gitOk) {
      const version = await deps.git({ args: ["--version"], signal });
      signal.throwIfAborted();
      const problem = gitProblem(version.stdout);
      if (problem) return { ok: false, reason: "no-git", message: problem };
      gitOk = true;
    }
    const dir = path.join(paths.root, headSha);
    if (!(await reusable(git, paths, headSha))) {
      await ensureRepo(git, paths, deps.remoteUrl(ref));
      const latestHead = await fetchPull(git, paths, {
        number: ref.number,
        baseRef: request.baseRef,
      });
      if (latestHead !== headSha) {
        const message = "The PR has new commits. Reload it to review the latest head.";
        return { ok: false, reason: "moved", message, latestHead };
      }
      await addWorktree(git, paths, request);
    }
    await setCheckout(git, paths, { number: ref.number, headSha });
    const checkout = lease(paths, dir);
    // The PR's previous head goes now, unless a run still reads it.
    await tidy(paths, signal).catch(() => undefined);
    return { ok: true, checkout };
  }

  async function forgetOthers(paths: RepoPaths, wanted: Set<number>, stop: AbortSignal) {
    const git = gitWith(stop);
    const pulls = await listPulls(git, paths).catch(() => new Map<number, unknown>());
    for (const number of pulls.keys())
      if (!wanted.has(number)) await forgetPull(git, paths, number);
    await tidy(paths, stop);
  }

  async function repoRoots(): Promise<string[]> {
    const host = path.join(deps.dir, "github.com");
    const owners = await readdir(host).catch(() => []);
    const repos = await Promise.all(
      owners.map(async (owner) =>
        (await readdir(path.join(host, owner)).catch(() => [])).map((repo) =>
          path.join(host, owner, repo),
        ),
      ),
    );
    return repos.flat();
  }

  return {
    async prepare(request, signal) {
      const { ref, baseRef, headSha } = request;
      if (!isPullRequestRef(ref) || !isSha(headSha) || !BRANCH.test(baseRef)) {
        return {
          ok: false,
          reason: "failed",
          message: "That isn't a pull request okaybox can copy.",
        };
      }
      const paths = pathsOf(rootOf(ref));
      return inRepo(paths.root, async (stop) => {
        const both = signal ? AbortSignal.any([signal, stop]) : stop;
        try {
          return await checkOut(paths, request, both);
        } catch (error) {
          if (both.aborted) return { ok: false, reason: "stopped", message: "Stopped." };
          const why = error instanceof Error ? error.message : String(error);
          const message = `Couldn't copy ${ref.owner}/${ref.repo}#${ref.number} for reviewers: ${why}`;
          return { ok: false, reason: "failed", message };
        }
      });
    },

    async keepOnly(refs) {
      const wanted = new Map<string, Set<number>>();
      for (const ref of refs.filter(isPullRequestRef)) {
        const root = rootOf(ref);
        wanted.set(root, (wanted.get(root) ?? new Set()).add(ref.number));
      }
      const roots = await repoRoots();
      await Promise.all(
        roots.map((root) =>
          inRepo(root, (stop) =>
            forgetOthers(pathsOf(root), wanted.get(root) ?? new Set(), stop),
          ).catch(() => undefined),
        ),
      );
    },

    async clear(remove) {
      const { promise, resolve: open } = Promise.withResolvers<void>();
      gate = promise;
      stopAll.abort();
      stopAll = new AbortController();
      await Promise.allSettled(pending);
      leases.clear();
      epoch += 1;
      try {
        await remove();
      } finally {
        open();
      }
    },
  };
}
