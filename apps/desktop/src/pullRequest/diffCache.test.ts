import type { PullRequestDiff } from "@okaybox/contracts";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createWriteQueue } from "../data/writeQueue.ts";
import { diffCache } from "./diffCache.ts";

const diff = (number = 7, patch: string | null = "@@"): PullRequestDiff => ({
  ref: { owner: "acme", repo: "web", number },
  baseSha: "b1",
  headSha: "h1",
  files: [{ path: "a.ts", patch, tooLarge: false }],
});

let root: string;
let dir: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "okaybox-diffs-"));
  dir = path.join(root, "diffs");
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("diffCache", () => {
  it("returns a diff for the same viewer and commits only", async () => {
    const cache = diffCache(dir, createWriteQueue());
    await cache.write("octo", diff());
    expect(await cache.read("octo", diff())).toMatchObject({ files: diff().files, headSha: "h1" });
    expect(await cache.read("bob", diff())).toBeNull();
    expect(await cache.read("octo", { ...diff(), headSha: "h2" })).toBeNull();
    expect(await cache.read("octo", { ...diff(), baseSha: "b2" })).toBeNull();
    expect(await cache.read("octo", diff(8))).toBeNull();
  });

  it("keeps one private file per PR", async () => {
    const cache = diffCache(dir, createWriteQueue());
    await cache.write("octo", diff());
    await cache.write("octo", { ...diff(), headSha: "h2" });
    const names = await readdir(dir);
    expect(names).toHaveLength(1);
    expect((await stat(path.join(dir, names[0] ?? ""))).mode & 0o777).toBe(0o600);
  });

  it("ignores a broken or misshapen file", async () => {
    const cache = diffCache(dir, createWriteQueue());
    await cache.write("octo", diff());
    const file = path.join(dir, (await readdir(dir))[0] ?? "");
    for (const text of ["{", "null", '{"version":0}']) {
      await writeFile(file, text);
      expect(await cache.read("octo", diff())).toBeNull();
    }
    await cache.write("octo", { ...diff(), files: [{ path: "a" }] as never });
    expect(await cache.read("octo", diff())).toBeNull();
  });

  it("skips a huge diff and keeps the newest 50", async () => {
    const cache = diffCache(dir, createWriteQueue());
    await cache.write("octo", diff(1, "x".repeat(2_000_001)));
    expect(await cache.read("octo", diff(1))).toBeNull();
    for (let number = 1; number <= 52; number += 1) await cache.write("octo", diff(number));
    expect(await readdir(dir)).toHaveLength(50);
    expect(await cache.read("octo", diff(52))).not.toBeNull();
  });

  it("is gone when local data is cleared right after a write", async () => {
    const inOrder = createWriteQueue();
    const cache = diffCache(dir, inOrder);
    const writing = cache.write("octo", diff());
    await inOrder(() => rm(dir, { recursive: true, force: true }));
    await writing;
    expect(await cache.read("octo", diff())).toBeNull();
  });
});
