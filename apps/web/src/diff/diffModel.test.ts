import type { ChangedFile, PullRequest, PullRequestDiff, Result } from "@okaybox/contracts";
import { describe, expect, it, vi } from "vitest";

import { createDiffModel } from "./diffModel.ts";

const pr = (number = 7, headSha = "h1", extra: Partial<PullRequest> = {}): PullRequest => {
  const files = [{ path: "a.ts" }, { path: "b.ts" }] as ChangedFile[];
  const ref = { owner: "acme", repo: "web", number };
  const size = { changedFiles: 2, additions: 1, deletions: 1 };
  const shown = { ref, baseSha: "b1", headSha, files, ...size, ...extra };
  return shown as PullRequest;
};
const diffOf = ({ ref, baseSha, headSha }: PullRequest): PullRequestDiff => ({
  ref,
  baseSha,
  headSha,
  files: [],
});
const failed: Result<never> = { ok: false, error: { code: "github_error", message: "offline" } };

function setup(...answers: Array<Result<PullRequestDiff>>) {
  const load = vi.fn(async () => answers.shift() ?? { ok: true as const, value: diffOf(pr()) });
  const model = createDiffModel({ diff: load });
  return { load, model, view: model.store.get };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createDiffModel", () => {
  it("opens at a file, loads once, and opens from the cache after that", async () => {
    const { load, model, view } = setup();
    model.open();
    expect(view().open).toBe(false);
    model.follow(pr());
    model.open("b.ts");
    expect(view()).toMatchObject({ open: true, path: "b.ts", loading: true });
    await settle();
    expect(view()).toMatchObject({ diff: diffOf(pr()), loading: false });
    model.close();
    expect(view()).toMatchObject({ open: false, path: null });
    model.open();
    expect(view()).toMatchObject({ path: "a.ts", diff: diffOf(pr()) });
    expect(load).toHaveBeenCalledOnce();
  });

  it("marks the file scrolled to without scrolling there", () => {
    const { model, view } = setup();
    model.follow(pr());
    model.open("a.ts");
    const { target } = view();
    model.scrolledTo({ path: "b.ts", hunk: 0 });
    expect(view()).toMatchObject({ path: "b.ts" });
    expect(view().target).toBe(target);
    model.open("a.ts");
    expect(view().target).not.toBe(target);
  });

  it("moves by hunk and file, and remembers the hunk scrolled to", async () => {
    const { model, view } = setup();
    model.follow(pr());
    expect(model.canMove("file", 1)).toBe(false);
    model.open("a.ts");
    expect(model.canMove("file", 1)).toBe(true);
    expect(model.canMove("file", -1)).toBe(false);
    model.move("file", 1);
    expect(view()).toMatchObject({ path: "b.ts", hunk: 0, target: { path: "b.ts", hunk: 0 } });
    model.move("file", 1);
    expect(view().path).toBe("b.ts");
    await settle();
    // The diff has no hunks for b.ts, so the previous hunk is a.ts's only stop.
    model.move("hunk", -1);
    expect(view()).toMatchObject({ path: "a.ts", hunk: 0 });
    const { target } = view();
    model.scrolledTo({ path: "a.ts", hunk: 0 });
    model.scrolledTo({ path: "b.ts", hunk: 2 });
    expect(view()).toMatchObject({ path: "b.ts", hunk: 2 });
    expect(view().target).toBe(target);
  });

  it("closes for another PR, and keeps expanded files until then", () => {
    const { model, view } = setup();
    model.follow(pr());
    model.open();
    model.toggle("a.ts");
    model.close();
    expect(view().expanded.has("a.ts")).toBe(true);
    model.open();
    model.follow(pr(8));
    expect(view()).toMatchObject({ open: false, expanded: new Set() });
  });

  it("drops the old commits' diff at once, so a failed reload can be retried", async () => {
    const next = pr(7, "h2", { files: [{ path: "b.ts" }] as ChangedFile[] });
    const first = { ok: true as const, value: diffOf(pr()) };
    const { model, view } = setup(first, failed, { ok: true, value: diffOf(next) });
    model.follow(pr());
    model.open("a.ts");
    await settle();
    model.follow(next);
    // a.ts is gone, so the panel moves to a file that's there.
    expect(view()).toMatchObject({ diff: null, loading: true, path: "b.ts" });
    await settle();
    expect(view()).toMatchObject({ diff: null, error: "offline" });
    model.retry();
    await settle();
    expect(view()).toMatchObject({ diff: diffOf(next), error: null, target: { path: "b.ts" } });
  });

  it("shows a failure, and retries on request", async () => {
    const { load, model, view } = setup(failed);
    model.retry();
    model.follow(pr());
    model.open();
    await settle();
    expect(view()).toMatchObject({ error: "offline", loading: false, diff: null });
    model.retry();
    await settle();
    model.retry();
    expect(view()).toMatchObject({ error: null, diff: diffOf(pr()) });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("refuses a diff of other commits than the ones on screen", async () => {
    const { model, view } = setup({ ok: true, value: diffOf(pr(7, "h2")) });
    model.follow(pr());
    model.open();
    await settle();
    expect(view()).toMatchObject({ diff: null, error: expect.stringContaining("changed") });
  });

  it("prefetches small diffs only, and shares the request with open", async () => {
    const { load, model, view } = setup();
    model.prefetch(pr(7, "h1", { changedFiles: 301 }));
    model.prefetch(pr(7, "h1", { additions: 20_000 }));
    expect(load).not.toHaveBeenCalled();
    model.follow(pr());
    model.prefetch(pr());
    model.open();
    await settle();
    model.prefetch(pr());
    expect(view().diff).not.toBeNull();
    expect(load).toHaveBeenCalledOnce();
  });

  it("drops the previous viewer's diffs, even one still loading", async () => {
    const { load, model } = setup();
    model.prefetch(pr());
    model.reset();
    await settle();
    model.prefetch(pr());
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps the last 10 diffs", async () => {
    const prs = Array.from({ length: 11 }, (_, i) => pr(i + 1));
    const { load, model } = setup(...prs.map((of) => ({ ok: true as const, value: diffOf(of) })));
    for (const of of prs) model.prefetch(of);
    await settle();
    model.prefetch(pr(2));
    expect(load).toHaveBeenCalledTimes(11);
    model.prefetch(pr(1));
    expect(load).toHaveBeenCalledTimes(12);
  });
});

const line = (n: number, side: "LEFT" | "RIGHT" = "RIGHT") => ({ path: "a.ts", side, line: n });

describe("lines in the diff", () => {
  const twoHunks = "@@ -1,1 +1,2 @@\n one\n+two\n@@ -9,2 +10,2 @@\n nine\n-ten\n+TEN";
  const withLines = (of: PullRequest): PullRequestDiff => ({
    ...diffOf(of),
    files: [{ path: "a.ts", patch: twoHunks, tooLarge: false }],
  });
  const opened = async () => {
    const all = setup({ ok: true, value: withLines(pr()) });
    all.model.follow(pr());
    return all;
  };

  it("opens at a line, in its hunk, before and after the diff is here", async () => {
    const { model, view } = await opened();
    model.openAt(line(11));
    expect(view()).toMatchObject({ open: true, path: "a.ts", target: { line: line(11) } });
    await settle();
    expect(view()).toMatchObject({ hunk: 1, diff: { files: [{ path: "a.ts" }] } });
    model.openAt(line(2));
    expect(view()).toMatchObject({ hunk: 0, target: { path: "a.ts", hunk: 0, line: line(2) } });
  });

  it("comments on the picked lines, else the hunk's first change, until it moves", async () => {
    const { model } = await opened();
    expect(model.commentTarget()).toBeNull();
    model.open("a.ts");
    await settle();
    expect(model.commentTarget()).toEqual(line(2));
    model.move("hunk", 1);
    expect(model.commentTarget()).toEqual(line(11));
    model.pick(line(10, "LEFT"));
    expect(model.commentTarget()).toEqual(line(10, "LEFT"));
    model.move("hunk", -1);
    expect(model.commentTarget()).toEqual(line(2));
  });

  it("has no line to comment on in a file whose lines don't show", async () => {
    const { model } = await opened();
    model.open("b.ts");
    await settle();
    expect(model.commentTarget()).toBeNull();
  });

  it("shows a draft on its head and lines, and takes one at its word until the diff is here", async () => {
    const { model } = await opened();
    expect(model.shows({ ...line(2), headSha: "h1" })).toBe(true);
    model.open("a.ts");
    await settle();
    expect(model.shows({ ...line(2), headSha: "h1" })).toBe(true);
    expect(model.shows({ ...line(5), headSha: "h1" })).toBe(false);
    expect(model.shows({ ...line(2), headSha: "old" })).toBe(false);
    model.close();
    expect(model.shows({ ...line(5), headSha: "h1" })).toBe(false);
  });
});
