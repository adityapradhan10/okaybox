import type { PullRequestRef } from "@okaybox/contracts";
import { execFile } from "node:child_process";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { removeTree } from "../data/fileModes.ts";
import { createCheckouts, type CheckoutService } from "./checkouts.ts";
import { gitEnv, runGit, type GitRun, type RunGit } from "./git.ts";

// A local "GitHub": a repo with a base branch and refs/pull/<n>/head, fetched over file://.
const fixture = (cwd: string, ...args: string[]) =>
  new Promise<string>((resolve, reject) => {
    const identity = ["-c", "user.name=okaybox", "-c", "user.email=test@example.invalid"];
    execFile(
      "git",
      [...identity, ...args],
      { cwd, env: gitEnv(process.env, null) },
      (e, out, err) => (e ? reject(new Error(err)) : resolve(out.trim())),
    );
  });

const TOKEN = "okaybox-sentinel-token";
const auth = { login: "octo", token: TOKEN };
const ref = (number: number): PullRequestRef => ({ owner: "Acme", repo: "App", number });

let root = "";
let remote = "";
let dir = "";
let base = "";
let headA = "";
let headB = "";
let calls: GitRun[] = [];

async function commit(file: string, text: string): Promise<string> {
  await writeFile(path.join(remote, file), text);
  await fixture(remote, "add", "-A");
  await fixture(remote, "commit", "-qm", file);
  return fixture(remote, "rev-parse", "HEAD");
}

const recording: RunGit = (run) => {
  calls.push(run);
  return runGit(run);
};

const service = (git: RunGit = recording): CheckoutService =>
  createCheckouts({
    dir,
    git,
    auth: () => auth,
    remoteUrl: () => pathToFileURL(remote).href,
  });

const request = (number: number, headSha: string) => ({
  ref: ref(number),
  baseRef: "main",
  headSha,
});
const repoRoot = () => path.join(dir, "github.com", "acme", "app");

async function prepared(checkouts: CheckoutService, number: number, headSha: string) {
  const result = await checkouts.prepare(request(number, headSha));
  if (!result.ok) throw new Error(result.message);
  return result.checkout;
}

const listed = async (folder: string) => (await readdir(folder)).toSorted();

async function filesUnder(top: string): Promise<string[]> {
  const entries = await readdir(top, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "okaybox-checkouts-"));
  remote = path.join(root, "remote");
  dir = path.join(root, "checkouts");
  calls = [];
  await mkdir(remote);
  await fixture(remote, "init", "-q", "-b", "main");
  await fixture(remote, "config", "uploadpack.allowFilter", "true");
  base = await commit("a.txt", "base\n");
  await fixture(remote, "switch", "-qc", "feature");
  await fixture(remote, "symbolic-ref", "HEAD", "refs/heads/feature");
  await symlink("/etc/passwd", path.join(remote, "link"));
  headA = await commit("a.txt", "head A\n");
  headB = await commit("a.txt", "head B\n");
  await fixture(remote, "update-ref", "refs/pull/1/head", headA);
  await fixture(remote, "update-ref", "refs/pull/2/head", headB);
});
afterEach(() => removeTree(root));

describe("checkouts", () => {
  it("checks out exactly the PR head, read-only, with symlinks as plain files", async () => {
    const checkout = await prepared(service(), 1, headA);
    expect(checkout.dir).toBe(path.join(repoRoot(), headA));
    expect(await readFile(path.join(checkout.dir, "a.txt"), "utf8")).toBe("head A\n");
    expect((await stat(path.join(checkout.dir, "a.txt"))).mode & 0o222).toBe(0);
    expect((await stat(checkout.dir)).mode & 0o222).toBe(0);
    await expect(writeFile(path.join(checkout.dir, "new.txt"), "x")).rejects.toThrow();
    const link = path.join(checkout.dir, "link");
    expect((await lstat(link)).isSymbolicLink()).toBe(false);
    expect(await readFile(link, "utf8")).toBe("/etc/passwd");
    // The base side is there too, for a reviewer's git diff.
    expect(
      await fixture(checkout.dir, "diff", "--stat", `refs/remotes/origin/main...HEAD`),
    ).toMatch(/a\.txt/);
    expect(await fixture(checkout.dir, "merge-base", "HEAD", "refs/remotes/origin/main")).toBe(
      base,
    );
  });

  it("never puts the token in argv or on disk, and gives it only to git that fetches", async () => {
    await prepared(service(), 1, headA);
    const encoded = Buffer.from(`octo:${TOKEN}`).toString("base64");
    for (const call of calls) expect(call.args.join(" ")).not.toContain(TOKEN);
    const withToken = calls
      .filter((call) => call.auth)
      .map((call) => call.args.find((a) => !a.startsWith("-") && !a.includes("/")));
    expect(new Set(withToken)).toEqual(new Set(["fetch", "worktree", "diff"]));
    for (const file of await filesUnder(dir)) {
      const text = await readFile(file, "latin1");
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain(encoded);
    }
    const config = await readFile(path.join(repoRoot(), "repo.git", "config"), "utf8");
    expect(config).toContain(`url = ${pathToFileURL(remote).href}`);
  });

  it("runs none of the repo's hooks, even from a tampered config", async () => {
    const checkouts = service();
    (await prepared(checkouts, 1, headA)).release();
    const hooks = path.join(root, "hooks");
    const marker = path.join(root, "hook-ran");
    await mkdir(hooks);
    for (const name of ["post-checkout", "reference-transaction"]) {
      const hook = path.join(hooks, name);
      await writeFile(hook, `#!/bin/sh\ntouch '${marker}'\n`);
      await chmod(hook, 0o755);
    }
    const gitDir = path.join(repoRoot(), "repo.git");
    await fixture(root, "--git-dir", gitDir, "config", "core.hooksPath", hooks);
    await prepared(checkouts, 2, headB);
    await expect(stat(marker)).rejects.toThrow();
  });

  it("says the PR moved rather than checking out a different commit", async () => {
    const result = await service().prepare(request(1, headB));
    expect(result).toMatchObject({ ok: false, reason: "moved", latestHead: headA });
    expect(await readdir(repoRoot())).toEqual(["repo.git"]);
  });

  it("shares one worktree between runs on the same head, fetching once", async () => {
    const checkouts = service();
    const [one, two] = await Promise.all([
      prepared(checkouts, 1, headA),
      prepared(checkouts, 1, headA),
    ]);
    expect(one.dir).toBe(two.dir);
    expect(calls.filter((call) => call.args.includes("fetch"))).toHaveLength(1);
  });

  it("keeps a PR's previous head until its last run ends", async () => {
    const checkouts = service();
    const old = await prepared(checkouts, 1, headA);
    await fixture(remote, "update-ref", "refs/pull/1/head", headB);
    const latest = await prepared(checkouts, 1, headB);
    expect(await listed(repoRoot())).toEqual([headA, headB, "repo.git"].toSorted());
    old.release();
    old.release();
    latest.release();
    await checkouts.keepOnly([ref(1)]);
    expect(await listed(repoRoot())).toEqual([headB, "repo.git"].toSorted());
    // A restart forgets runs; the PR's latest head is still reused without a fetch.
    calls = [];
    expect((await prepared(service(), 1, headB)).dir).toBe(latest.dir);
    expect(calls.filter((call) => call.args.includes("fetch"))).toHaveLength(0);
  });

  it("removes a PR's checkout when it leaves the inbox, and the repo with its last PR", async () => {
    const checkouts = service();
    (await prepared(checkouts, 1, headA)).release();
    (await prepared(checkouts, 2, headB)).release();
    await checkouts.keepOnly([ref(2), { owner: "acme", repo: "other", number: 1 }]);
    expect(await listed(repoRoot())).toEqual([headB, "repo.git"].toSorted());
    await checkouts.keepOnly([]);
    expect(await readdir(dir)).toEqual(["github.com"]);
    expect(await readdir(path.join(dir, "github.com"))).toEqual([]);
  });

  it("waits for a run to end before removing a checkout that left the inbox", async () => {
    const checkouts = service();
    const running = await prepared(checkouts, 1, headA);
    await checkouts.keepOnly([]);
    expect(await readdir(repoRoot())).toContain(headA);
    running.release();
    await checkouts.keepOnly([]);
    await expect(stat(repoRoot())).rejects.toThrow();
  });

  it("makes the checkout again when its folder was deleted by hand", async () => {
    const checkouts = service();
    const first = await prepared(checkouts, 1, headA);
    first.release();
    await checkouts.keepOnly([ref(1)]);
    await removeTree(first.dir);
    const again = await prepared(checkouts, 1, headA);
    expect(await readFile(path.join(again.dir, "a.txt"), "utf8")).toBe("head A\n");
  });

  it("replaces a worktree left half-made by a crash", async () => {
    await mkdir(path.join(repoRoot(), headA), { recursive: true });
    await writeFile(path.join(repoRoot(), headA, "junk"), "");
    const checkout = await prepared(service(), 1, headA);
    expect(await listed(checkout.dir)).toEqual([".git", "a.txt", "link"]);
  });

  it("reports a failed fetch with git's message", async () => {
    const result = await service().prepare({ ...request(1, headA), baseRef: "gone" });
    expect(result).toMatchObject({ ok: false, reason: "failed" });
    expect(!result.ok && result.message).toMatch(
      /^Couldn't copy Acme\/App#1 for reviewers: .*gone/,
    );
  });

  it("refuses input that isn't a PR", async () => {
    const bad = [
      { ...request(1, headA), ref: { owner: "acme", repo: "..", number: 1 } },
      { ...request(1, headA), headSha: "HEAD" },
      { ...request(1, headA), baseRef: "main:refs/heads/x" },
      { ...request(1, headA), baseRef: "--upload-pack=x" },
    ];
    for (const input of bad) {
      expect(await service().prepare(input)).toMatchObject({ ok: false, reason: "failed" });
    }
    expect(calls).toEqual([]);
  });
});

const fake =
  (version: string): RunGit =>
  async () => ({ code: version ? 0 : null, stdout: version, stderr: "" });

// A git that runs until it is stopped.
let hung = 0;
const hanging: RunGit = ({ args, signal }) =>
  args[0] === "--version"
    ? Promise.resolve({ code: 0, stdout: "git version 2.43.0", stderr: "" })
    : new Promise((resolve) => {
        hung += 1;
        const stopped = () => resolve({ code: null, stdout: "", stderr: "" });
        if (signal?.aborted) stopped();
        signal?.addEventListener("abort", stopped);
      });

describe("checkouts without a usable git", () => {
  it("asks for git 2.31 or newer", async () => {
    const missing = await service(fake("")).prepare(request(1, headA));
    expect(missing).toMatchObject({ ok: false, reason: "no-git" });
    const old = await service(fake("git version 2.30.9\n")).prepare(request(1, headA));
    expect(!old.ok && old.message).toMatch(/This machine has git 2\.30\./);
  });
});

describe("stopping", () => {
  it("says stopped, not missing git, when cancelled during the version check", async () => {
    const result = await service(runGit).prepare(request(1, headA), AbortSignal.abort());
    expect(result).toMatchObject({ ok: false, reason: "stopped" });
  });

  it("stops a run that is cancelled", async () => {
    const controller = new AbortController();
    const result = service(hanging).prepare(request(1, headA), controller.signal);
    controller.abort();
    expect(await result).toMatchObject({ ok: false, reason: "stopped" });
  });

  it("stops git work before clearing, and starts nothing until the clear is done", async () => {
    const checkouts = service(hanging);
    hung = 0;
    const running = checkouts.prepare(request(1, headA));
    await vi.waitFor(() => expect(hung).toBe(1));
    const steps: string[] = [];
    const cleared = checkouts.clear(async () => {
      steps.push("remove");
    });
    // Already cancelled, so it stops as soon as it gets past the clear.
    const later = checkouts.prepare(request(1, headA), AbortSignal.abort()).then((r) => {
      steps.push("later");
      return r;
    });
    expect(await running).toMatchObject({ ok: false, reason: "stopped" });
    await cleared;
    await later;
    expect(steps).toEqual(["remove", "later"]);
  });
});
