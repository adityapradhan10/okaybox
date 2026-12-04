import type { InboxItem } from "@okaybox/contracts";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { inboxCache } from "./inboxCache.ts";

let root = "";
let dir = "";
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "okaybox-cache-"));
  dir = path.join(root, "cache");
});
afterEach(() => rm(root, { recursive: true, force: true }));

const item: InboxItem = {
  ref: { owner: "acme", repo: "web", number: 1 },
  title: "t",
  author: "dev",
  authorIsBot: false,
  url: "u",
  isDraft: false,
  headSha: "s",
  additions: 0,
  deletions: 0,
  changedFiles: 0,
  checks: "none",
  own: false,
  requestedAt: "2026-11-01T00:00:00Z",
  requestedAtApproximate: false,
  updatedAt: "2026-11-02T00:00:00Z",
  reviewDecision: null,
  reviewers: [],
  assignees: [],
};
const inbox = {
  items: [item],
  orgs: [{ login: "acme", access: "needs-sso" as const }],
  refreshedAt: 42,
};

describe("inboxCache", () => {
  it("round-trips each viewer's inbox, readable only by the user", async () => {
    const cache = inboxCache(dir);
    await cache.write("octo", inbox);
    await cache.write("other", { items: [], orgs: [], refreshedAt: 7 });
    expect(await cache.read("octo")).toEqual(inbox);
    expect(await cache.read("other")).toEqual({ items: [], orgs: [], refreshedAt: 7 });
    expect((await stat(path.join(dir, "inbox-octo.json"))).mode & 0o777).toBe(0o600);
    expect((await readdir(dir)).toSorted()).toEqual(["inbox-octo.json", "inbox-other.json"]);
  });

  it("reads nothing before the first write", async () => {
    expect(await inboxCache(dir).read("octo")).toBeNull();
  });

  it("never uses a login as a path", async () => {
    const cache = inboxCache(dir);
    await cache.write("../escape", inbox);
    expect(await readdir(root)).toEqual([]);
    expect(await cache.read("../escape")).toBeNull();
  });

  it.each([
    ["broken JSON", "{"],
    ["null", "null"],
    ["an older version", JSON.stringify({ version: 0, login: "octo", ...inbox })],
    ["another viewer's inbox", JSON.stringify({ version: 3, login: "other", ...inbox })],
    ["bad items", JSON.stringify({ version: 3, login: "octo", ...inbox, items: [{}] })],
    ["bad orgs", JSON.stringify({ version: 3, login: "octo", ...inbox, orgs: [{}] })],
    ["no time", JSON.stringify({ version: 3, login: "octo", items: [], orgs: [] })],
  ])("ignores %s", async (_case, text) => {
    await inboxCache(dir).write("octo", inbox);
    await writeFile(path.join(dir, "inbox-octo.json"), text);
    expect(await inboxCache(dir).read("octo")).toBeNull();
  });
});
