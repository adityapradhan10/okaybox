import type {
  DraftChange,
  DraftComment,
  NewComment,
  PullRequestRef,
  Result,
  ReviewerChoice,
  ReviewRun,
} from "@okaybox/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { draft, ref, run, source } from "./fixtures.test-support.ts";
import { createReviewModel } from "./reviewModel.ts";
import { chosenIn, hiddenIn, inTab, listedIn, neighbourIn, outdatedIn, tabsIn } from "./view.ts";

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const no = (message: string): Result<never> => ({
  ok: false,
  error: { code: "internal", message },
});

const reviewer = (id: string, signedIn = true) => ({
  id,
  label: id.toUpperCase(),
  installed: true,
  signedIn,
});

/** Main's side: drafts change when told to, and the test pushes events. */
function setup(initial: DraftComment[] = []) {
  let drafts = initial;
  let progress: ((run: ReviewRun) => void) | undefined;
  let draftsChanged: ((ref: PullRequestRef) => void) | undefined;
  const choice: ReviewerChoice = { reviewers: [reviewer("one"), reviewer("two")], coverage: null };
  const reviewers = {
    list: vi.fn(async (): Promise<Result<ReviewerChoice>> => ok(choice)),
    run: vi.fn(async (_ref: PullRequestRef, ids: string[]): Promise<Result<ReviewRun[]>> =>
      ok(ids.map((id) => run({ id: `run-${id}`, reviewer: id }))),
    ),
    stop: vi.fn(async () => ok(undefined)),
    stopAll: vi.fn(async () => ok(undefined)),
    runs: vi.fn(async (): Promise<Result<ReviewRun[]>> => ok([])),
    onProgress: (listener: NonNullable<typeof progress>) => {
      progress = listener;
      return () => undefined;
    },
  };
  const update = vi.fn(
    async (
      _ref: PullRequestRef,
      id: string,
      change: DraftChange,
    ): Promise<Result<DraftComment>> => {
      const found = drafts.find((one) => one.id === id);
      if (!found) return no("gone");
      const next = { ...found, ...change };
      drafts = drafts.map((one) => (one.id === id ? next : one));
      return ok(next);
    },
  );
  const list = vi.fn(async (): Promise<Result<DraftComment[]>> => ok(drafts));
  const comment = vi.fn(
    async (_ref: PullRequestRef, at: NewComment): Promise<Result<DraftComment>> => {
      const mine = draft(`own${drafts.length}`, {
        ...at,
        title: "",
        severity: null,
        sources: [],
        own: true,
        edited: true,
      });
      drafts = [...drafts, mine];
      return ok(mine);
    },
  );
  const post = vi.fn(async () => no("never"));
  const model = createReviewModel({
    reviewers,
    drafts: {
      list,
      update,
      comment,
      post,
      markPosted: post,
      onChange: (listener) => {
        draftsChanged = listener;
        return () => undefined;
      },
    },
  });
  model.start();
  return {
    model,
    reviewers,
    update,
    list,
    comment,
    post,
    view: () => model.store.get(),
    say: (news: ReviewRun) => progress?.(news),
    nowHas: (next: DraftComment[]) => {
      drafts = next;
      draftsChanged?.(ref());
    },
  };
}

/** What `f` and `F` do in the list. */
function move(model: ReturnType<typeof createReviewModel>, step: 1 | -1) {
  const next = neighbourIn(model.store.get(), step);
  if (next) model.show(next.id, "list");
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function opened(drafts?: DraftComment[]) {
  const all = setup(drafts);
  all.model.follow(ref(), "h1");
  await settle();
  return all;
}

const ids = (drafts: readonly DraftComment[]) => drafts.map(({ id }) => id);

describe("the picker", () => {
  it("starts every ready reviewer, or only those left chosen", async () => {
    const { model, reviewers, view } = await opened();
    await model.openPicker();
    expect(chosenIn(view())).toEqual(["one", "two"]);
    model.toggleReviewer("two");
    await model.run();
    expect(reviewers.run).toHaveBeenCalledExactlyOnceWith(ref(), ["one"]);
    expect(view()).toMatchObject({ picker: null, runs: [{ reviewer: "one" }] });
  });

  it("does nothing on run while it's still asking, or with no reviewer chosen", async () => {
    const { model, reviewers } = await opened();
    const asking = model.openPicker();
    await model.run();
    await asking;
    model.toggleReviewer("one");
    model.toggleReviewer("two");
    await model.run();
    expect(reviewers.run).not.toHaveBeenCalled();
  });

  it("starts once however often run is pressed, and stays open when main refuses", async () => {
    const { model, reviewers, view } = await opened();
    await model.openPicker();
    reviewers.run.mockResolvedValueOnce(no("The PR was reloading."));
    await Promise.all([model.run(), model.run()]);
    expect(reviewers.run).toHaveBeenCalledOnce();
    expect(view()).toMatchObject({ picker: { starting: false }, error: "The PR was reloading." });
  });

  it("closes on new commits and on another PR", async () => {
    const { model, view } = await opened();
    await model.openPicker();
    model.follow(ref(), "h2");
    expect(view()).toMatchObject({ picker: null, choice: null });
    await model.openPicker();
    model.follow(ref(2), "h9");
    model.follow(ref(), "h2");
    expect(view().picker).toBeNull();
  });
});

describe("runs", () => {
  it("follows progress, also while another PR is open", async () => {
    const { model, view, say } = await opened();
    say(run());
    model.follow(ref(2), "h9");
    expect(view().runs).toEqual([]);
    say(run({ status: "done", finishedAt: 2000 }));
    model.follow(ref(), "h1");
    expect(view().runs).toMatchObject([{ status: "done" }]);
  });

  it("a late answer never brings back a run that ended", async () => {
    const { model, view, say, reviewers } = setup();
    reviewers.runs.mockResolvedValue(ok([run()]));
    model.follow(ref(), "h1");
    say(run({ status: "done" }));
    await settle();
    expect(view().runs).toMatchObject([{ status: "done" }]);
  });

  it("stops one, or all, and says so until they end", async () => {
    const { model, view, say, reviewers } = await opened();
    say(run());
    say(run({ id: "r2", reviewer: "two" }));
    await model.stop("r2");
    expect(reviewers.stop).toHaveBeenCalledWith("r2");
    expect([...view().stopping]).toEqual(["r2"]);
    await model.stopAll();
    expect(reviewers.stopAll).toHaveBeenCalledWith(ref());
    expect([...view().stopping]).toEqual(["r1", "r2"]);
  });

  it("shows drafts as a reviewer adds them", async () => {
    const { view, nowHas } = await opened();
    nowHas([draft("d1")]);
    await settle();
    expect(ids(listedIn(view()))).toEqual(["d1"]);
  });
});

describe("deciding on drafts", () => {
  let all: Awaited<ReturnType<typeof opened>>;
  beforeEach(async () => {
    all = await opened([draft("d1"), draft("d2"), draft("d3")]);
  });

  it("does nothing until a draft is current", async () => {
    await all.model.approve();
    await all.model.discard();
    all.model.edit();
    expect(all.update).not.toHaveBeenCalled();
    expect(all.view().edits.size).toBe(0);
  });

  it("moves and stops at both ends", () => {
    const { model, view } = all;
    move(model, 1);
    move(model, -1);
    expect(view().current).toBe("d1");
    for (let i = 0; i < 5; i++) move(model, 1);
    expect(view()).toMatchObject({ current: "d3", focus: { id: "d3" } });
  });

  it("pressing approve twice fast ends unapproved, with no old list in between", async () => {
    const { model, view, update } = all;
    move(model, 1);
    const statuses: (string | undefined)[] = [];
    model.store.subscribe(() => statuses.push(view().drafts?.[0]?.status));
    await Promise.all([model.approve(), model.approve()]);
    expect(update.mock.calls.map((call) => call[2])).toEqual([
      { status: "approved" },
      { status: "pending" },
    ]);
    expect(statuses[0]).toBe("approved");
    expect(statuses.slice(1)).not.toContain("approved");
  });

  it("discarding goes on to the next draft, and restore brings it back", async () => {
    const { model, view } = all;
    model.select("d2");
    await model.discard();
    expect(ids(listedIn(view()))).toEqual(["d1", "d3"]);
    expect(view().current).toBe("d3");
    await model.discard();
    expect(view().current).toBe("d1");
    await model.restore();
    expect(view().current).toBe("d3");
    expect(ids(hiddenIn(view()))).toEqual(["d2"]);
  });

  it("restores the hidden draft the viewer is on", async () => {
    const { model, view, nowHas } = all;
    nowHas([
      draft("d1"),
      draft("d2", { status: "hidden", hiddenBy: { kind: "on-github", url: "u" } }),
      draft("d3", { status: "discarded" }),
    ]);
    await settle();
    await model.restore();
    expect(listedIn(view())).toHaveLength(1);
    model.toggleHidden();
    move(model, -1);
    move(model, -1);
    expect(view().current).toBe("d2");
    await model.approve();
    expect(listedIn(view())).toHaveLength(1);
    await model.restore();
    expect(listedIn(view())).toMatchObject([{ id: "d1" }, { id: "d2", status: "pending" }]);
  });

  it("shows main's drafts again when it refuses a change", async () => {
    const { model, view, update } = all;
    move(model, 1);
    update.mockResolvedValueOnce(no("A posted draft can't change."));
    await model.discard();
    expect(listedIn(view())).toHaveLength(3);
    expect(view().error).toBe("A posted draft can't change.");
  });

  it("never posts", async () => {
    const { model, post } = all;
    move(model, 1);
    await model.approve();
    await model.discard();
    expect(post).not.toHaveBeenCalled();
  });
});

describe("new commits", () => {
  it("lists the drafts again once the viewer loads them, since main moves them", async () => {
    const { model, list } = await opened();
    list.mockClear();
    model.follow(ref(), "h1");
    expect(list).not.toHaveBeenCalled();
    model.follow(ref(), "h2");
    expect(list).toHaveBeenCalledOnce();
  });

  it("keeps outdated drafts apart, shut until opened, to edit or discard but not approve", async () => {
    const { model, view, update } = await opened([
      draft("d1"),
      draft("d2", { outdatedOn: "h1" }),
      draft("d3", { status: "discarded", outdatedOn: "h1" }),
    ]);
    expect(ids(listedIn(view()))).toEqual(["d1"]);
    expect(ids(outdatedIn(view()))).toEqual(["d2"]);
    expect(ids(hiddenIn(view()))).toEqual(["d3"]);
    move(model, 1);
    move(model, 1);
    expect(view().current).toBe("d1");
    model.toggleOutdated();
    move(model, 1);
    expect(view().current).toBe("d2");
    await model.approve();
    expect(update).not.toHaveBeenCalled();
    model.edit();
    model.write("d2", "Check the offset.");
    await model.saveEdit();
    await model.discard();
    expect(update.mock.calls.map((call) => call[2])).toEqual([
      { body: "Check the offset." },
      { status: "discarded" },
    ]);
    model.toggleOutdated();
    await model.restore();
    expect(view()).toMatchObject({ outdatedShown: true, current: "d2" });
  });
});

const BLOCK = "d1 body\n\n```suggestion\nnew\n```";
const start = async () => {
  const all = await opened([draft("d1", { suggestion: "new" }), draft("d2")]);
  move(all.model, 1);
  all.model.edit();
  return all;
};

describe("editing", () => {
  it("opens the comment and its suggestion together, and saves them as one text", async () => {
    const { model, view, update } = await start();
    expect(view().edits.get("d1")).toBe(BLOCK);
    model.write("d1", "Mine");
    const saved = model.saveEdit();
    expect(view().drafts?.[0]).toMatchObject({ body: "Mine", edited: true });
    expect(view().drafts?.[0]).not.toHaveProperty("suggestion");
    await saved;
    expect(update).toHaveBeenCalledExactlyOnceWith(ref(), "d1", { body: "Mine" });
    expect(view().edits.size).toBe(0);
  });

  it("sends nothing when nothing changed, when it's blank, or on cancel", async () => {
    const { model, view, update } = await start();
    model.write("d1", "  ");
    await model.saveEdit();
    expect(view().edits.has("d1")).toBe(true);
    model.write("d1", BLOCK);
    await model.saveEdit();
    expect(view().edits.has("d1")).toBe(false);
    model.edit();
    model.write("d1", "Mine");
    model.cancelEdit();
    expect(view()).toMatchObject({ edits: new Map(), current: "d1" });
    expect(update).not.toHaveBeenCalled();
  });

  it("a draft can't be approved or discarded while its shown text isn't saved", async () => {
    const { model, update } = await start();
    await model.approve();
    await model.discard();
    expect(update).not.toHaveBeenCalled();
  });

  it("keeps the text when leaving the PR, and when saving fails", async () => {
    const { model, view, update } = await start();
    model.write("d1", "Mine");
    model.follow(ref(2), "h9");
    model.follow(ref(), "h1");
    expect(view().edits.get("d1")).toBe("Mine");
    update.mockResolvedValueOnce(no("Disk full"));
    await model.saveEdit();
    expect(view()).toMatchObject({ error: "Disk full", edits: new Map([["d1", "Mine"]]) });
  });

  it("forgets everything for a new viewer", async () => {
    const { model, view } = await start();
    model.reset();
    model.follow(ref(), "h1");
    expect(view()).toMatchObject({ edits: new Map(), drafts: null, current: null });
  });
});

describe("the viewer's own comment", () => {
  const at = { path: "a.ts", side: "RIGHT", line: 7 } as const;

  it("saves as a draft that then takes focus in the diff, and never posts", async () => {
    const { model, view, comment, post } = await opened([draft("d1")]);
    model.compose(at);
    expect(view()).toMatchObject({ place: "diff", focus: { id: "composer", place: "diff" } });
    await model.saveComment();
    expect(comment).not.toHaveBeenCalled();
    model.writeComment("Why 7?");
    const saving = model.saveComment();
    expect(view().composer?.saving).toBe(true);
    await saving;
    expect(comment).toHaveBeenCalledExactlyOnceWith(ref(), { ...at, body: "Why 7?" });
    expect(view()).toMatchObject({
      composer: null,
      current: "own1",
      focus: { id: "own1", place: "diff" },
    });
    expect(listedIn(view()).map(({ id, own }) => [id, own])).toEqual([
      ["d1", undefined],
      ["own1", true],
    ]);
    expect(post).not.toHaveBeenCalled();
  });

  it("keeps the text and says why when main refuses it", async () => {
    const { model, view, comment } = await opened();
    comment.mockResolvedValueOnce(no("Those lines aren't in the diff."));
    model.compose(at);
    model.writeComment("Why?");
    await model.saveComment();
    expect(view().composer).toMatchObject({
      text: "Why?",
      saving: false,
      error: "Those lines aren't in the diff.",
    });
    model.writeComment("Why 7?");
    expect(view().composer?.error).toBeNull();
  });

  it("isn't sent once the PR moved on, and cancels", async () => {
    const { model, view, comment } = await opened();
    model.compose(at);
    model.writeComment("Why?");
    model.follow(ref(), "h2");
    await model.saveComment();
    expect(comment).not.toHaveBeenCalled();
    expect(view().composer?.error).toMatch(/new commits/);
    model.cancelComment();
    expect(view()).toMatchObject({ composer: null, focus: null });
  });
});

describe("drafts in the diff", () => {
  it("keeps focus where the viewer works on drafts", async () => {
    const { model, view } = await opened([draft("d1"), draft("d2"), draft("d3")]);
    model.show("d1", "diff");
    model.edit();
    expect(view().focus).toEqual({ id: "d1", place: "diff" });
    model.cancelEdit();
    expect(view().focus).toEqual({ id: "d1", place: "diff" });
    model.select("d2", "list");
    model.edit();
    expect(view().focus).toEqual({ id: "d2", place: "list" });
  });

  it("discarding in the diff moves on without pulling focus to another file", async () => {
    const { model, view } = await opened([draft("d1"), draft("d2")]);
    model.show("d1", "diff");
    await model.discard();
    expect(view()).toMatchObject({ current: "d2", focus: null });
  });
});

describe("the compare view", () => {
  const one = [source("One")];
  const two = [source("Two")];
  const both = [source("One"), source("Two")];
  const compared = async () => {
    const all = await opened([
      draft("agreed", { sources: both }),
      draft("one", { sources: one }),
      draft("two", { sources: two }),
      draft("gone", { sources: two, status: "discarded" }),
    ]);
    all.model.toggleCompare();
    return all;
  };
  const tabs = (all: Awaited<ReturnType<typeof compared>>) =>
    tabsIn(all.view()).map(({ tab, label, count }) => [tab, label, count]);

  it("opens on All, with a tab per reviewer that ran and what each tab holds", async () => {
    const all = await compared();
    expect(all.view().tab).toBe("all");
    expect(tabs(all)).toEqual([
      ["all", "All", 3],
      ["agreed", "Agreed", 1],
      ["only:one", "One only", 1],
      ["only:two", "Two only", 1],
    ]);
    all.model.showTab("only:two");
    expect(ids(inTab(all.view()))).toEqual(["two"]);
    all.model.toggleCompare();
    expect(ids(inTab(all.view()))).toEqual(["agreed", "one", "two"]);
  });

  it("adds a tab for a reviewer that finished without findings", async () => {
    const all = await compared();
    all.say(run({ id: "r3", reviewer: "three", label: "Three", status: "done" }));
    all.say(run({ id: "r4", reviewer: "four", label: "Four", status: "failed" }));
    expect(tabs(all).slice(2)).toEqual([
      ["only:one", "One only", 1],
      ["only:three", "Three only", 0],
      ["only:two", "Two only", 1],
    ]);
  });

  it("moves, approves and discards within the tab", async () => {
    const all = await compared();
    all.model.showTab("only:one");
    move(all.model, 1);
    expect(all.view().current).toBe("one");
    move(all.model, 1);
    expect(all.view().current).toBe("one");
    await all.model.approve();
    expect(all.update).toHaveBeenLastCalledWith(ref(), "one", { status: "approved" });
    await all.model.discard();
    expect(all.view().current).toBeNull();
  });

  it("goes to All for a draft the tab leaves out: one used in the diff, or restored", async () => {
    const { model, view, update } = await compared();
    model.showTab("agreed");
    model.select("two", "diff");
    expect(view()).toMatchObject({ tab: "all", current: "two" });
    await model.approve();
    expect(update).toHaveBeenLastCalledWith(ref(), "two", { status: "approved" });
    await model.discard();
    model.showTab("agreed");
    await model.restore();
    expect(view()).toMatchObject({ tab: "all", current: "two" });
  });

  it("never acts on a draft the tab no longer shows", async () => {
    const { model, view, update } = await compared();
    model.select("two", "diff");
    model.showTab("agreed");
    await model.discard();
    expect(update).not.toHaveBeenCalled();
    model.select("agreed", "diff");
    expect(view().tab).toBe("agreed");
  });

  it("keeps the viewer's own comment in All, and counts only reviewers as agreeing", async () => {
    const all = await opened([
      draft("own", { own: true, severity: null, sources: [] }),
      draft("matched", { own: true, sources: one }),
    ]);
    expect(tabs(all)).toEqual([
      ["all", "All", 2],
      ["agreed", "Agreed", 0],
      ["only:one", "One only", 1],
    ]);
  });

  it("shows each reviewer's wording, and hides it again", async () => {
    const all = await compared();
    all.model.toggleWording("agreed");
    expect(all.view()).toMatchObject({ current: "agreed", wording: new Set(["agreed"]) });
    all.model.toggleWording("agreed");
    expect(all.view().wording.size).toBe(0);
  });
});
