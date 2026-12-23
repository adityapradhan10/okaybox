import type { Gist, PullRequestRef, Result } from "@okaybox/contracts";
import { describe, expect, it, vi } from "vitest";

import { createGistModel, shownGist } from "./gistModel.ts";

const ref = (number: number): PullRequestRef => ({ owner: "a", repo: "r", number });

const gist = (reviewer: string, createdAt: number): Gist => ({
  reviewer,
  label: reviewer,
  runId: `run-${reviewer}`,
  headSha: "h1",
  createdAt,
  points: [{ text: `${reviewer} says`, files: [] }],
  diagram: null,
});

function setup(lists: Record<number, Gist[]>) {
  let changed: ((ref: PullRequestRef) => void) | null = null;
  const gists = vi.fn(async (at: PullRequestRef): Promise<Result<Gist[]>> => ({
    ok: true,
    value: lists[at.number] ?? [],
  }));
  const model = createGistModel({
    reviewers: { gists },
    drafts: {
      onChange: (listener) => {
        changed = listener;
        return () => undefined;
      },
    },
  });
  return { model, gists, change: (at: PullRequestRef) => changed?.(at) };
}

describe("gists", () => {
  it("loads the open PR's gists, and shows the newest", async () => {
    const { model } = setup({ 1: [gist("codex", 2), gist("claude", 1)] });
    model.follow(ref(1));
    await vi.waitFor(() => expect(model.store.get().gists).toHaveLength(2));
    expect(shownGist(model.store.get())?.reviewer).toBe("codex");
  });

  it("switches between reviewers, and back", async () => {
    const { model } = setup({ 1: [gist("codex", 2), gist("claude", 1)] });
    model.follow(ref(1));
    await vi.waitFor(() => expect(model.store.get().gists).toHaveLength(2));
    model.switch();
    expect(shownGist(model.store.get())?.reviewer).toBe("claude");
    model.switch();
    expect(shownGist(model.store.get())?.reviewer).toBe("codex");
    model.choose("claude");
    expect(shownGist(model.store.get())?.reviewer).toBe("claude");
  });

  it("reloads when a run on the open PR adds drafts, and ignores other PRs", async () => {
    const lists: Record<number, Gist[]> = { 1: [] };
    const { model, gists, change } = setup(lists);
    model.follow(ref(1));
    await vi.waitFor(() => expect(gists).toHaveBeenCalledOnce());
    lists[1] = [gist("claude", 3)];
    change(ref(2));
    expect(gists).toHaveBeenCalledOnce();
    change(ref(1));
    await vi.waitFor(() => expect(model.store.get().gists).toHaveLength(1));
  });

  it("drops an answer for a PR that's no longer open", async () => {
    const { model } = setup({ 1: [gist("claude", 1)], 2: [] });
    model.follow(ref(1));
    model.follow(ref(2));
    await vi.waitFor(() => expect(model.store.get().open).toEqual(ref(2)));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(model.store.get().gists).toEqual([]);
  });

  it("shows nothing when there's no gist, or after the PR closes", () => {
    const { model } = setup({});
    expect(shownGist(model.store.get())).toBeNull();
    model.switch();
    model.follow(null);
    expect(model.store.get()).toEqual({ open: null, gists: [], chosen: null });
  });
});
