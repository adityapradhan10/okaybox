import type {
  DesktopBridge,
  PullRequest,
  PullRequestCheck,
  PullRequestRef,
  Result,
} from "@okaybox/contracts";
import { describe, expect, it, vi } from "vitest";

import { createPullRequestModel } from "./prModel.ts";

const ref: PullRequestRef = { owner: "acme", repo: "web", number: 7 };
const other: PullRequestRef = { owner: "acme", repo: "web", number: 8 };
const sample: PullRequest = {
  ref: { owner: "acme", repo: "web", number: 7 },
  id: "PR_1",
  title: "t",
  body: "",
  author: "dev",
  authorAvatar: "",
  state: "open",
  commits: [],
  commitCount: 0,
  url: "u",
  baseRef: "main",
  headRef: "feature",
  baseSha: "b1",
  headSha: "h1",
  isDraft: false,
  additions: 0,
  deletions: 0,
  changedFiles: 0,
  merge: {
    checks: { passed: 0, failed: 0, pending: 0 },
    unresolvedThreads: [],
    checkRuns: [],
    approvedBy: [],
    changesRequested: [],
    conflicts: false,
    approvals: 0,
    required: { reviewRequired: false },
  },
  linkedIssues: [],
  files: [],
  threads: [],
  reviewers: [],
  labels: [],
};
const pr = (headSha: string, title = "t"): PullRequest => ({ ...sample, headSha, title });

interface Fake {
  get?: Result<PullRequest>;
  refresh?: Result<PullRequest>;
  check?: Result<PullRequestCheck>;
  /** Answers each viewed mark in turn; ok once they run out. */
  marks?: Array<Promise<Result<void>>>;
}

function setup(fake: Fake = {}) {
  const calls: string[] = [];
  const bridge: DesktopBridge["pullRequest"] = {
    get: async (r) => {
      calls.push(`get ${r.number}`);
      return fake.get ?? { ok: true, value: pr("h1") };
    },
    refresh: async (r) => {
      calls.push(`refresh ${r.number}`);
      return fake.refresh ?? { ok: true, value: pr("h2", "fresh") };
    },
    check: async (r) => {
      calls.push(`check ${r.number}`);
      return fake.check ?? { ok: true, value: { headSha: "h1", changed: false } };
    },
    diff: async () => ({ ok: false, error: { code: "not_implemented", message: "" } }),
    timeline: async () => ({ ok: false, error: { code: "not_implemented", message: "" } }),
    setViewed: async (r, path, viewed) => {
      calls.push(`${viewed ? "mark" : "unmark"} ${r.number} ${path}`);
      return (await fake.marks?.shift()) ?? { ok: true, value: undefined };
    },
  };
  return { calls, model: createPullRequestModel(bridge) };
}

describe("createPullRequestModel", () => {
  it("opens a PR, then checks it", async () => {
    const { calls, model } = setup();
    const opening = model.open(ref);
    expect(model.store.get()).toMatchObject({ open: ref, pr: null, loading: true });
    await opening;
    expect(model.store.get()).toMatchObject({ pr: pr("h1"), loading: false, latestHead: "h1" });
    expect(calls).toEqual(["get 7", "check 7"]);
  });

  it("opens a PR it has seen from its cache at once", async () => {
    const { calls, model } = setup();
    await model.open(ref);
    model.close();
    const opening = model.open(ref);
    expect(model.store.get()).toMatchObject({ pr: pr("h1"), loading: false });
    await opening;
    expect(calls).toEqual(["get 7", "check 7", "check 7"]);
  });

  it("shows new commits behind the reload bar, and reloads on request", async () => {
    const { model } = setup({ check: { ok: true, value: { headSha: "h2", changed: true } } });
    await model.open(ref);
    expect(model.store.get()).toMatchObject({ pr: pr("h1"), latestHead: "h2" });
    await model.reload();
    expect(model.store.get()).toMatchObject({ pr: pr("h2", "fresh"), latestHead: "h2" });
  });

  it("takes in other changes quietly", async () => {
    const { calls, model } = setup({
      check: { ok: true, value: { headSha: "h1", changed: true } },
      refresh: { ok: true, value: pr("h1", "edited") },
    });
    await model.open(ref);
    expect(model.store.get().pr?.title).toBe("edited");
    expect(calls).toEqual(["get 7", "check 7", "refresh 7"]);
  });

  it("shows why a PR couldn't open, and doesn't check it", async () => {
    const { calls, model } = setup({
      get: { ok: false, error: { code: "github_error", message: "Gone" } },
    });
    await model.open(ref);
    expect(model.store.get()).toMatchObject({ pr: null, loading: false, error: "Gone" });
    expect(calls).toEqual(["get 7"]);
  });

  it("ignores answers for a PR no longer open", async () => {
    const { model } = setup();
    const first = model.open(ref);
    const second = model.open(other);
    await Promise.all([first, second]);
    expect(model.store.get().open).toBe(other);
    model.close();
    await model.reload();
    expect(model.store.get().open).toBeNull();
  });

  it("doesn't let a reload finishing late touch the next PR", async () => {
    const { model } = setup({ check: { ok: true, value: { headSha: "h9", changed: true } } });
    await model.open(ref);
    const reloading = model.reload();
    await model.open(other);
    await reloading;
    expect(model.store.get()).toMatchObject({ open: other, latestHead: "h9" });
  });

  it("ignores a failed check", async () => {
    const { model } = setup({ check: { ok: false, error: { code: "rate_limited", message: "" } } });
    await model.open(ref);
    expect(model.store.get()).toMatchObject({ latestHead: null, error: null });
  });

  it("forgets everything for a new viewer", async () => {
    const { calls, model } = setup();
    await model.open(ref);
    model.reset();
    expect(model.store.get().open).toBeNull();
    await model.open(ref);
    expect(calls.filter((call) => call === "get 7")).toHaveLength(2);
  });
});

const withFiles: PullRequest = {
  ...sample,
  files: ["a.ts", "b.ts"].map((path) => ({
    path,
    additions: 1,
    deletions: 0,
    viewed: false,
    threads: 0,
  })),
};

const viewedOf = (model: ReturnType<typeof setup>["model"]) =>
  model.store.get().pr?.files.map((file) => `${file.path} ${file.viewed}`);

const later = () => {
  const { promise, resolve } = Promise.withResolvers<Result<void>>();
  return { promise, answer: resolve };
};

const FAILED: Result<void> = { ok: false, error: { code: "github_error", message: "Nope." } };

describe("viewed marks", () => {
  it("show at once, reach GitHub, and stay when the PR reopens from cache", async () => {
    const pending = later();
    const { calls, model } = setup({
      get: { ok: true, value: withFiles },
      marks: [pending.promise],
    });
    await model.open(ref);
    const marking = model.toggleViewed("a.ts");
    expect(viewedOf(model)).toEqual(["a.ts true", "b.ts false"]);
    pending.answer({ ok: true, value: undefined });
    await marking;
    expect(calls).toContain("mark 7 a.ts");
    model.close();
    await model.open(ref);
    expect(viewedOf(model)).toEqual(["a.ts true", "b.ts false"]);
    await model.toggleViewed("a.ts");
    expect(calls.at(-1)).toBe("unmark 7 a.ts");
    expect(viewedOf(model)).toEqual(["a.ts false", "b.ts false"]);
  });

  it("go back and say why when GitHub refuses", async () => {
    const { model } = setup({
      get: { ok: true, value: withFiles },
      marks: [Promise.resolve(FAILED)],
    });
    await model.open(ref);
    await model.toggleViewed("b.ts");
    expect(viewedOf(model)).toEqual(["a.ts false", "b.ts false"]);
    expect(model.store.get().viewedError).toBe("Couldn't mark b.ts viewed: Nope.");
    await model.toggleViewed("b.ts");
    expect(model.store.get().viewedError).toBeNull();
    expect(viewedOf(model)).toEqual(["a.ts false", "b.ts true"]);
  });

  it("pressed twice, are sent in order and end where the viewer left them", async () => {
    const first = later();
    const { calls, model } = setup({
      get: { ok: true, value: withFiles },
      marks: [first.promise, Promise.resolve(FAILED)],
    });
    await model.open(ref);
    void model.toggleViewed("a.ts");
    const second = model.toggleViewed("a.ts");
    expect(viewedOf(model)).toEqual(["a.ts false", "b.ts false"]);
    await vi.waitFor(() =>
      expect(calls.filter((call) => call.includes("a.ts"))).toEqual(["mark 7 a.ts"]),
    );
    first.answer({ ok: true, value: undefined });
    await second;
    expect(calls.filter((call) => call.includes("a.ts"))).toEqual(["mark 7 a.ts", "unmark 7 a.ts"]);
    // The unmark failed, so the file shows what GitHub has: viewed.
    expect(viewedOf(model)).toEqual(["a.ts true", "b.ts false"]);
  });

  it("ignore a file that isn't in the PR, and drop unsent marks for a new viewer", async () => {
    const first = later();
    const { calls, model } = setup({ get: { ok: true, value: withFiles }, marks: [first.promise] });
    await model.toggleViewed("a.ts");
    await model.open(ref);
    await model.toggleViewed("gone.ts");
    void model.toggleViewed("a.ts");
    const queued = model.toggleViewed("b.ts");
    await vi.waitFor(() => expect(calls).toContain("mark 7 a.ts"));
    model.reset();
    first.answer({ ok: true, value: undefined });
    await queued;
    expect(calls.filter((call) => call.includes("mark"))).toEqual(["mark 7 a.ts"]);
  });
});
