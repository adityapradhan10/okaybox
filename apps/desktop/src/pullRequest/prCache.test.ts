import type { PullRequest, PullRequestRef } from "@okaybox/contracts";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createWriteQueue } from "../data/writeQueue.ts";
import { prCache, type StoredPullRequest } from "./prCache.ts";

const ref = (number = 7): PullRequestRef => ({ owner: "acme", repo: "web", number });

const stored = (number = 7, etag: string | null = "e1"): StoredPullRequest => ({
  pr: {
    ref: ref(number),
    id: "PR_1",
    title: "t",
    headSha: "h1",
    baseSha: "b1",
    merge: {},
    files: [],
    threads: [],
    linkedIssues: [],
    reviewers: [],
    labels: [],
  } as unknown as PullRequest,
  etag,
  latestHead: "h2",
});

let root: string;
let dir: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "okaybox-prs-"));
  dir = path.join(root, "prs");
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("prCache", () => {
  it("round-trips a PR for its viewer only, readable only by the user", async () => {
    const cache = prCache(dir, createWriteQueue());
    await cache.write("octo", stored());
    await cache.write("octo", stored(8, null));
    expect(await cache.read("octo", ref())).toEqual(stored());
    expect(await cache.read("octo", ref(8))).toEqual(stored(8, null));
    expect(await cache.read("bob", ref())).toBeNull();
    expect(await cache.read("octo", ref(9))).toBeNull();
    const [name] = await readdir(path.join(dir, "octo"));
    expect((await stat(path.join(dir, "octo", name ?? ""))).mode & 0o777).toBe(0o600);
  });

  it("keeps a PR's timeline with it, and drops one it can't read", async () => {
    const cache = prCache(dir, createWriteQueue());
    const timeline = { items: [], earlier: 3 };
    await cache.write("octo", { ...stored(), timeline });
    expect(await cache.read("octo", ref())).toEqual({ ...stored(), timeline });
    const [name] = await readdir(path.join(dir, "octo"));
    const file = path.join(dir, "octo", name ?? "");
    await writeFile(file, JSON.stringify({ version: 4, ...stored(), timeline: { items: 1 } }));
    expect(await cache.read("octo", ref())).toEqual(stored());
  });

  it("never uses a login as a path", async () => {
    const cache = prCache(dir, createWriteQueue());
    await cache.write("../escape", stored());
    await cache.keepOnly("../escape", []);
    expect(await readdir(root)).toEqual([]);
    expect(await cache.read("../escape", ref())).toBeNull();
  });

  it.each([
    ["broken JSON", "{"],
    ["null", "null"],
    ["an older version", JSON.stringify({ version: 1, ...stored() })],
    ["another PR", JSON.stringify({ version: 2, ...stored(8) })],
    ["a PR missing its files", JSON.stringify({ version: 2, ...stored(), pr: { ref: ref() } })],
    [
      "a PR without its node id",
      JSON.stringify({ version: 2, ...stored(), pr: { ...stored().pr, id: undefined } }),
    ],
    ["no head", JSON.stringify({ version: 2, ...stored(), latestHead: 1 })],
    ["a bad ETag", JSON.stringify({ version: 2, ...stored(), etag: 1 })],
  ])("ignores %s", async (_case, text) => {
    const cache = prCache(dir, createWriteQueue());
    await cache.write("octo", stored());
    const [name] = await readdir(path.join(dir, "octo"));
    await writeFile(path.join(dir, "octo", name ?? ""), text);
    expect(await cache.read("octo", ref())).toBeNull();
  });

  it("keeps only the PRs still in the viewer's inbox", async () => {
    const cache = prCache(dir, createWriteQueue());
    await cache.keepOnly("octo", []);
    for (const number of [1, 2, 3]) await cache.write("octo", stored(number));
    await cache.write("bob", stored(1));
    await cache.keepOnly("octo", [ref(2)]);
    expect(await cache.read("octo", ref(1))).toBeNull();
    expect(await cache.read("octo", ref(2))).not.toBeNull();
    expect(await cache.read("octo", ref(3))).toBeNull();
    expect(await cache.read("bob", ref(1))).not.toBeNull();
  });

  it("is gone when local data is cleared right after a write", async () => {
    const inOrder = createWriteQueue();
    const cache = prCache(dir, inOrder);
    const writing = cache.write("octo", stored());
    await inOrder(() => rm(dir, { recursive: true, force: true }));
    await writing;
    expect(await cache.read("octo", ref())).toBeNull();
  });
});
