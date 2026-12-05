import type {
  Inbox,
  InboxItem,
  InboxLayout,
  PostReviewResult,
  PullRequest,
  PullRequestDiff,
  Result,
} from "@okaybox/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { draft, run, source } from "../review/fixtures.test-support.ts";
import type { Action } from "./dispatch.ts";

const ref = (number: number) => ({ owner: "a", repo: "r", number });
const file = (path: string, additions = 1) => ({ path, additions, deletions: 0 });
const pr = {
  ref: ref(1),
  headSha: "h1",
  baseSha: "b1",
  body: "Why",
  url: "u",
  headRef: "feature",
  merge: { checkRuns: [{ name: "build" }], unresolvedThreads: [] },
  files: [file("a.ts"), file("big.ts", 5001), file("huge.ts")],
} as unknown as PullRequest;
const diff = {
  ref: ref(1),
  baseSha: "b1",
  headSha: "h1",
  files: [
    { path: "a.ts", patch: "@@", tooLarge: false },
    { path: "big.ts", patch: "@@", tooLarge: false },
    { path: "huge.ts", patch: null, tooLarge: true },
  ],
};
const items = [{ ref: ref(1), url: "listed" }, { ref: ref(2) }] as unknown as InboxItem[];

const refreshInbox = vi.fn(async () => ({ ok: true, value: undefined }));
const setLayout = vi.fn(async (change: Partial<InboxLayout>) => {
  const shown = inbox.store.get().inbox as Inbox;
  return { ok: true, value: { ...shown, layout: { ...shown.layout, ...change } } };
});
const reloadPr = vi.fn(async () => ({ ok: true, value: pr }));
const openWindow = vi.fn();
const loadDiff = vi.fn(async (): Promise<Result<PullRequestDiff>> => ({ ok: true, value: diff }));
const setViewed = vi.fn(async () => ({ ok: true, value: undefined }));
const listReviewers = vi.fn(async () => ({
  ok: true,
  value: {
    reviewers: [{ id: "one", label: "One", installed: true, signedIn: true }],
    coverage: null,
  },
}));
const runReviewers = vi.fn(async () => ({ ok: true, value: [run()] }));
const stopAll = vi.fn(async () => ({ ok: true, value: undefined }));
const updateDraft = vi.fn(async () => ({ ok: true, value: draft("d1") }));
const reviewerStatus = vi.fn(async () => ({
  ok: true,
  value: [{ id: "one", label: "One", installed: true, signedIn: true, enabled: true }],
}));
const setEnabled = vi.fn(async () => ({ ok: true, value: undefined }));
const checkPr = vi.fn(async () => ({ ok: true, value: { headSha: "h1", changed: false } }));
const postReview = vi.fn(async (): Promise<Result<PostReviewResult>> => ({
  ok: true,
  value: { kind: "posted", url: "review", earlier: false },
}));
const markPosted = vi.fn(async (): Promise<Result<void>> => ({ ok: true, value: undefined }));
const page: { activeElement: unknown } = { activeElement: null };
vi.stubGlobal("document", page);
vi.stubGlobal("window", {
  open: openWindow,
  okaybox: {
    platform: "linux",
    auth: {},
    keyBindings: { set: async () => ({ ok: true, value: undefined }) },
    inbox: { refresh: refreshInbox, setLayout },
    pullRequest: { refresh: reloadPr, check: checkPr, diff: loadDiff, setViewed },
    reviewers: {
      list: listReviewers,
      run: runReviewers,
      stop: stopAll,
      stopAll,
      runs: async () => ({ ok: true, value: [] }),
      status: reviewerStatus,
      setEnabled,
      gists: async () => ({ ok: true, value: [] }),
    },
    drafts: {
      onChange: () => () => undefined,
      list: async () => ({
        ok: true,
        value: [draft("d1"), draft("d2", { sources: [source("Two")] })],
      }),
      update: updateDraft,
      post: postReview,
      markPosted,
    },
  },
});

const { takenBy } = await import("./bindings.ts");
const { createDispatcher } = await import("./dispatch.ts");
const { overlay } = await import("./overlay.ts");
const { actions, bindingOf, bound, byScope, overlayActions, sheetActions } =
  await import("./registry.ts");
const { bindings } = await import("./session.ts");
const { filter, inbox } = await import("../inbox/session.ts");
const { pullRequests } = await import("../pr/session.ts");
const { diffPanel } = await import("../diff/session.ts");
const { post } = await import("../post/session.ts");
const { review } = await import("../review/session.ts");
const { reviewerSettings, settings } = await import("../settings/session.ts");
const { session } = await import("../auth/session.ts");
const { pickerActions } = await import("../inbox/filterChoices.ts");
const { prScreen } = await import("../pr/tabs.ts");

/** One key, or a sequence such as "g c". */
function press(
  key: string,
  on: () => readonly Action[] = bound,
  { ctrlKey = false, scope = "pr" } = {},
) {
  const dispatch = createDispatcher(on, false);
  const keys = key.length > 1 && key.includes(" ") ? key.split(" ") : [key];
  for (const one of keys) {
    dispatch({
      key: one,
      code: "",
      metaKey: false,
      ctrlKey,
      altKey: false,
      shiftKey: /^[A-Z]$/.test(one),
      repeat: false,
      isComposing: false,
      target: { dataset: { scope } },
      preventDefault: () => undefined,
    });
  }
}

const live = (id: string) => actions.find((action) => action.id === id)?.when?.();

const show = (latestHead: string) =>
  pullRequests.store.set({
    open: ref(1),
    pr,
    loading: false,
    error: null,
    latestHead,
    viewedError: null,
  });

beforeEach(() => {
  vi.clearAllMocks();
  overlay.close();
  filter.clear();
  settings.close();
  bindings.store.set({ changed: {}, error: null });
  inbox.store.set({
    inbox: {
      items,
      orgs: [],
      refreshedAt: 1,
      refreshing: false,
      problem: null,
      layout: { showOwn: true, collapsed: [], only: null },
    },
    refreshing: false,
    error: null,
  });
  diffPanel.reset();
  review.reset();
  post.reset();
  show("h1");
});

describe("action titles", () => {
  it("never end in an ellipsis, in the palette or on a button", () => {
    const trailing = actions.filter(({ title }) => /(…|\.\.\.)$/.test(title));
    expect(trailing.map((action) => action.title)).toEqual([]);
  });
});

describe("PR keys", () => {
  it("g o, g t, g m and g f switch tabs, and the palette has each", () => {
    for (const [keys, tab] of [
      ["g t", "timeline"],
      ["g m", "commits"],
      ["g f", "files"],
      ["g o", "overview"],
    ] as const) {
      press(keys);
      expect(prScreen.get().tab).toBe(tab);
    }
    expect(actions.find((action) => action.id === "pr.tab.timeline")?.title).toBe("Go to Timeline");
    expect(actions.some((action) => action.id === "pr.tab.comments")).toBe(false);
  });

  it("C opens the merge box's checks from any tab, and closes them on the Overview", () => {
    prScreen.set({ tab: "files", checksOpen: false, linesOpen: false });
    press("C");
    expect(prScreen.get()).toMatchObject({ tab: "overview", checksOpen: true });
    press("C");
    expect(prScreen.get().checksOpen).toBe(false);
  });

  it("L shows the line breakdown and hides it, and Esc hides it before closing the PR", () => {
    press("L");
    expect(prScreen.get().linesOpen).toBe(true);
    press("L");
    expect(prScreen.get().linesOpen).toBe(false);
    press("L");
    press("Escape");
    expect(prScreen.get().linesOpen).toBe(false);
    expect(pullRequests.store.get().open).not.toBeNull();
  });

  it("r goes to the Overview, where the reviewer picker is", () => {
    prScreen.set({ tab: "files", checksOpen: false, linesOpen: false });
    press("r");
    expect(prScreen.get().tab).toBe("overview");
    review.closePicker();
  });

  it("b copies the branch, B the head commit", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    press("b");
    press("B");
    expect(writeText.mock.calls).toEqual([["feature"], ["h1"]]);
  });

  it("R loads new commits while there are some, and refreshes the inbox otherwise", () => {
    press("R");
    expect(refreshInbox).toHaveBeenCalledOnce();
    expect(reloadPr).not.toHaveBeenCalled();
    show("h2");
    press("R");
    expect(reloadPr).toHaveBeenCalledOnce();
    expect(refreshInbox).toHaveBeenCalledOnce();
  });

  it("o opens the PR on GitHub", () => {
    press("o");
    expect(openWindow).toHaveBeenCalledWith("u", "_blank");
  });

  it("o works from the inbox's URL, and R retries, when the detail didn't load", () => {
    const failed = {
      pr: null,
      loading: false,
      error: "offline",
      latestHead: null,
      viewedError: null,
    };
    pullRequests.store.set({ open: ref(1), ...failed });
    press("o");
    expect(openWindow).toHaveBeenCalledWith("listed", "_blank");
    press("R");
    expect(reloadPr).toHaveBeenCalledOnce();
    expect(refreshInbox).not.toHaveBeenCalled();
  });

  it("J is off at the end of the inbox, K at the start", () => {
    expect(live("pr.next")).toBe(true);
    expect(live("pr.previous")).toBe(false);
  });

  it("Esc closes an open dialog first, and a second Esc closes the PR", () => {
    overlay.open("keys");
    press("Escape", () => bound(overlayActions));
    expect(overlay.isOpen()).toBe(false);
    expect(pullRequests.store.get().open).not.toBeNull();
    press("Escape");
    expect(pullRequests.store.get().open).toBeNull();
  });
});

const at = () => diffPanel.store.get();

const openAt = async (path: string) => {
  diffPanel.open(path);
  await vi.waitFor(() => expect(diffPanel.store.get().diff).not.toBeNull());
};

describe("Diff keys", () => {
  it("Enter opens the diff, and Esc closes it before the PR", () => {
    press("Enter");
    expect(diffPanel.store.get()).toMatchObject({ open: true, path: "a.ts" });
    press("Escape", bound, { scope: "diff pr" });
    expect(diffPanel.store.get().open).toBe(false);
    expect(pullRequests.store.get().open).not.toBeNull();
  });

  it("Enter expands a large file and collapses it again, and leaves other files alone", async () => {
    await openAt("big.ts");
    press("Enter", bound, { scope: "diff pr" });
    expect([...diffPanel.store.get().expanded]).toEqual(["big.ts"]);
    press("Enter", bound, { scope: "diff pr" });
    expect(diffPanel.store.get().expanded.size).toBe(0);
    diffPanel.scrolledTo({ path: "a.ts", hunk: 0 });
    press("Enter", bound, { scope: "diff pr" });
    expect(diffPanel.store.get().expanded.size).toBe(0);
  });

  it("o opens a file GitHub wouldn't send, and the PR from any other file", async () => {
    await openAt("huge.ts");
    press("o", bound, { scope: "diff pr" });
    // printf huge.ts | sha256sum
    await vi.waitFor(() =>
      expect(openWindow).toHaveBeenCalledWith(
        "u/files#diff-dda694c667dbf9506faaa752ad356b2136dfd9428da1b87dc798ff316f646156",
        "_blank",
      ),
    );
    diffPanel.scrolledTo({ path: "a.ts", hunk: 0 });
    press("o", bound, { scope: "diff pr" });
    expect(openWindow).toHaveBeenLastCalledWith("u", "_blank");
  });

  it("j/k move by hunk and n/p by file, and stop at the ends", async () => {
    await openAt("a.ts");
    press("k", bound, { scope: "diff pr" });
    expect(at()).toMatchObject({ path: "a.ts", hunk: 0 });
    press("j", bound, { scope: "diff pr" });
    expect(at()).toMatchObject({ path: "big.ts", hunk: 0 });
    press("n", bound, { scope: "diff pr" });
    expect(at().path).toBe("huge.ts");
    press("n", bound, { scope: "diff pr" });
    expect(at().path).toBe("huge.ts");
    press("p", bound, { scope: "diff pr" });
    press("p", bound, { scope: "diff pr" });
    expect(at().path).toBe("a.ts");
    expect(live("diff.previousFile")).toBe(false);
    expect(live("diff.nextHunk")).toBe(true);
  });

  it("t focuses the diff's file in the list, and goes back to the diff", () => {
    const row = { focus: vi.fn() };
    const code = { focus: vi.fn() };
    const query = vi.fn((selector: string) => (selector.includes("files") ? row : code));
    Object.assign(page, { querySelector: query });
    page.activeElement = { closest: () => null };
    vi.stubGlobal("requestAnimationFrame", (draw: () => void) => draw());
    prScreen.set({ tab: "overview", checksOpen: false, linesOpen: false });
    press("t", bound, { scope: "diff pr" });
    expect(prScreen.get().tab).toBe("files");
    expect(row.focus).toHaveBeenCalledOnce();
    press("t", bound, { scope: "diff pr" });
    expect(row.focus).toHaveBeenCalledTimes(2);
    page.activeElement = { closest: () => ({ dataset: {} }) };
    press("t", bound, { scope: "diff pr" });
    expect(code.focus).toHaveBeenCalledOnce();
    page.activeElement = null;
  });

  it("m marks the diff's file viewed, or the one focused in the Files list", async () => {
    await openAt("big.ts");
    press("m");
    await vi.waitFor(() => expect(setViewed).toHaveBeenLastCalledWith(ref(1), "big.ts", true));
    page.activeElement = { closest: () => ({ dataset: { path: "a.ts" } }) };
    diffPanel.close();
    press("m");
    page.activeElement = null;
    await vi.waitFor(() => expect(setViewed).toHaveBeenLastCalledWith(ref(1), "a.ts", true));
  });

  it("m is off with the diff closed and no file focused", () => {
    press("m");
    expect(live("diff.toggleViewed")).toBe(false);
    expect(setViewed).not.toHaveBeenCalled();
  });

  it("o opens the focused thread", () => {
    page.activeElement = { closest: () => ({ dataset: { url: "thread-url" } }) };
    press("o", bound, { scope: "thread diff pr" });
    page.activeElement = null;
    expect(openWindow).toHaveBeenCalledExactlyOnceWith("thread-url", "_blank");
  });

  it("R retries a diff that failed to load", async () => {
    loadDiff.mockResolvedValueOnce({
      ok: false,
      error: { code: "github_error", message: "offline" },
    });
    diffPanel.open();
    await vi.waitFor(() => expect(diffPanel.store.get().error).toBe("offline"));
    press("R");
    await vi.waitFor(() => expect(diffPanel.store.get()).toMatchObject({ diff, error: null }));
    expect(refreshInbox).not.toHaveBeenCalled();
  });
});

const ui = () => review.store.get();

describe("AI review keys", () => {
  const drafts = { scope: "diff drafts pr" };

  it("r opens the picker, 1 toggles, Enter runs and Esc closes it before the PR", async () => {
    press("r");
    await vi.waitFor(() => expect(ui().choice).not.toBeNull());
    expect(bound().map((action) => action.title)).toContain("Choose One, or leave it out");
    expect(live("reviewers.choose.2")).toBe(false);
    press("1");
    press("Enter");
    expect(runReviewers).not.toHaveBeenCalled();
    expect(diffPanel.store.get().open).toBe(false);
    press("Escape");
    expect(ui().picker).toBeNull();
    expect(pullRequests.store.get().open).not.toBeNull();
    press("r");
    press("Enter");
    await vi.waitFor(() => expect(runReviewers).toHaveBeenCalledExactlyOnceWith(ref(1), ["one"]));
  });

  it("S stops all reviewers, only while one runs", () => {
    press("S");
    expect(stopAll).not.toHaveBeenCalled();
    review.store.set({ ...ui(), runs: [run()] });
    expect(live("reviewers.stop.1")).toBe(true);
    expect(live("reviewers.details.1")).toBe(false);
    press("S");
    expect(stopAll).toHaveBeenCalledOnce();
  });

  it("f goes to a draft; y and d act on it, but not behind the picker", async () => {
    await vi.waitFor(() => expect(ui().drafts).toHaveLength(2));
    press("y", bound, drafts);
    press("f", bound, drafts);
    press("r", bound, drafts);
    press("y", bound, drafts);
    press("Escape", bound, drafts);
    expect(updateDraft).not.toHaveBeenCalled();
    press("y", bound, drafts);
    expect(updateDraft).toHaveBeenLastCalledWith(expect.anything(), "d1", { status: "approved" });
    press("d", bound, drafts);
    expect(updateDraft).toHaveBeenLastCalledWith(expect.anything(), "d1", { status: "discarded" });
    expect(ui().current).toBe("d2");
  });

  it("Esc cancels an edit only from its text, so it never throws away writing elsewhere", async () => {
    await vi.waitFor(() => expect(ui().drafts).toHaveLength(2));
    press("f", bound, drafts);
    press("e", bound, drafts);
    diffPanel.open();
    press("Escape", bound, drafts);
    expect(diffPanel.store.get().open).toBe(false);
    expect(ui().edits.size).toBe(1);
    press("Escape", bound, { scope: "editor drafts pr" });
    expect(ui().edits.size).toBe(0);
  });

  it("v does nothing with one reviewer's drafts", async () => {
    await vi.waitFor(() => expect(ui().drafts).toHaveLength(2));
    review.store.set({ ...ui(), drafts: (ui().drafts ?? []).slice(0, 1) });
    expect(live("compare.toggle")).toBe(false);
    press("v", bound, drafts);
    expect(ui().tab).toBeNull();
  });

  it("v opens the compare view, 1–4 pick a tab, and Enter shows the focused draft's wording", async () => {
    await vi.waitFor(() => expect(ui().drafts).toHaveLength(2));
    press("v", bound, drafts);
    expect(ui().tab).toBe("all");
    expect(live("compare.tab.4")).toBe(true);
    expect(live("compare.tab.5")).toBe(false);
    press("2", bound, drafts);
    expect(ui().tab).toBe("agreed");
    press("3", bound, drafts);
    expect(ui().tab).toBe("only:one");
    press("Enter", bound, drafts);
    expect(ui().wording.size).toBe(0);
    page.activeElement = { closest: () => ({ dataset: { draft: "d1" } }) };
    press("Enter", bound, drafts);
    page.activeElement = null;
    expect(ui().wording).toEqual(new Set(["d1"]));
    press("v", bound, drafts);
    expect(ui().tab).toBeNull();
  });

  it("R loads the new commits a reviewer found", () => {
    const failure = { kind: "new_commits", message: "m" } as const;
    review.store.set({ ...ui(), runs: [run({ status: "failed", failure })] });
    press("R");
    expect(reloadPr).toHaveBeenCalledOnce();
  });
});

const inSheet = () => bound(sheetActions);

describe("Post sheet keys", () => {
  const summary = { focus: vi.fn() };
  beforeEach(async () => {
    Object.assign(page, { querySelector: () => summary });
    await vi.waitFor(() => expect(ui().drafts).toHaveLength(2));
  });

  it("P, a and x open it on their kind of review, switch it once open, and send nothing", () => {
    for (const [key, event] of [
      ["P", "COMMENT"],
      ["a", "APPROVE"],
      ["x", "REQUEST_CHANGES"],
    ] as const) {
      press(key);
      expect(overlay.store.get()?.kind).toBe("post");
      expect(post.store.get().event).toBe(event);
      overlay.close();
    }
    press("a");
    press("x", inSheet);
    expect(post.store.get().event).toBe("REQUEST_CHANGES");
    expect(overlay.store.get()?.kind).toBe("post");
    expect(postReview).not.toHaveBeenCalled();
  });

  it("Enter sends only from the sheet, then o opens the posted review", async () => {
    press("a");
    press("Enter", inSheet);
    await vi.waitFor(() => expect(overlay.isOpen()).toBe(false));
    expect(postReview).toHaveBeenCalledExactlyOnceWith({
      ref: ref(1),
      event: "APPROVE",
      summary: "",
      headSha: "h1",
      drafts: [],
    });
    expect(refreshInbox).toHaveBeenCalledOnce();
    expect(checkPr).toHaveBeenCalledOnce();
    press("o");
    expect(openWindow).toHaveBeenLastCalledWith("review", "_blank");
    expect(live("post.send")).toBe(false);
  });

  it("Enter does nothing until the review has what it needs, such as a request's summary", () => {
    press("x");
    expect(live("post.send")).toBe(false);
    press("Enter", inSheet);
    expect(postReview).not.toHaveBeenCalled();
    post.write("Rename it");
    expect(live("post.send")).toBe(true);
  });

  it("never posts on commits that came in behind it, until it's opened again", async () => {
    press("a");
    const newer = { ...pr, headSha: "h2" };
    pullRequests.store.set({ ...pullRequests.store.get(), pr: newer, latestHead: "h2" });
    press("x", inSheet);
    press("a", inSheet);
    press("Enter", inSheet);
    expect(postReview).not.toHaveBeenCalled();
    press("Escape", inSheet);
    press("a");
    press("Enter", inSheet);
    expect(postReview).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ headSha: "h2" }));
    await vi.waitFor(() => expect(overlay.isOpen()).toBe(false));
  });

  it("Esc closes it with nothing sent, keeps the summary and puts a failure away", async () => {
    postReview.mockResolvedValueOnce({ ok: false, error: { code: "github_error", message: "No" } });
    press("a");
    post.write("Hi");
    press("Enter", inSheet);
    await vi.waitFor(() => expect(post.store.get().error).toBe("No"));
    expect(overlay.store.get()?.kind).toBe("post");
    press("Escape", inSheet);
    expect(overlay.isOpen()).toBe(false);
    expect(post.store.get()).toMatchObject({ summary: "Hi", error: null });
    expect(pullRequests.store.get().open).not.toBeNull();
  });

  it("asks when the last try may have landed: Enter again sends nothing, G or s answers", async () => {
    const unsure: PostReviewResult = { kind: "unsure", reviews: [] };
    postReview.mockResolvedValueOnce({ ok: true, value: unsure });
    press("a");
    press("Enter", inSheet);
    await vi.waitFor(() => expect(post.store.get().unsure).toEqual([]));
    expect(live("post.sendAgain")).toBe(true);
    press("Enter", inSheet);
    expect(postReview).toHaveBeenCalledOnce();
    press("Escape", inSheet);
    expect(post.store.get().unsure).toBeNull();
    expect(live("post.sendAgain")).toBe(false);
    expect(markPosted).not.toHaveBeenCalled();

    postReview.mockResolvedValueOnce({ ok: true, value: unsure });
    press("a");
    press("Enter", inSheet);
    await vi.waitFor(() => expect(live("post.sendAgain")).toBe(true));
    press("s", inSheet);
    await vi.waitFor(() => expect(overlay.isOpen()).toBe(false));
    expect(postReview).toHaveBeenLastCalledWith(expect.objectContaining({ sendAgain: true }));

    postReview.mockResolvedValueOnce({ ok: true, value: unsure });
    press("a");
    press("Enter", inSheet);
    await vi.waitFor(() => expect(live("post.markPosted")).toBe(true));
    press("G", inSheet);
    await vi.waitFor(() => expect(overlay.isOpen()).toBe(false));
    expect(markPosted).toHaveBeenCalledExactlyOnceWith(ref(1));
    expect(postReview).toHaveBeenCalledTimes(4);
  });

  it("on your own PR, only P opens it, on Comment, whichever kind was picked before", () => {
    const signedIn = { status: "signed-in", login: "Octo", source: "gh-cli", avatarUrl: "" };
    session.store.set({ auth: signedIn as never, busy: false, error: null });
    pullRequests.store.set({ ...pullRequests.store.get(), pr: { ...pr, author: "octo" } });
    post.choose("APPROVE");
    expect(live("post.approve")).toBe(false);
    expect(live("post.requestChanges")).toBe(false);
    press("a");
    expect(overlay.isOpen()).toBe(false);
    press("P");
    expect(post.store.get().event).toBe("COMMENT");
    press("x", inSheet);
    expect(post.store.get().event).toBe("COMMENT");
    session.store.set({ auth: null, busy: false, error: null });
  });

  it("stays shut behind the reviewer picker", () => {
    press("r");
    press("P");
    expect(overlay.isOpen()).toBe(false);
  });
});

const layout = () => inbox.store.get().inbox?.layout;
const toggleOwn = () => actions.find((action) => action.id === "inbox.toggleOwn");

describe("Inbox keys", () => {
  it("/ opens the filter picker, and picking a repository shows only it until cleared", async () => {
    press("/");
    expect(overlay.store.get()?.kind).toBe("filter");
    const [repo] = pickerActions(false);
    expect(repo?.title).toBe("Repository: a/r · 2");
    repo?.run();
    await vi.waitFor(() => expect(layout()?.only).toBe("a/r"));
    expect(live("inbox.clearFilters")).toBe(true);
    expect(pickerActions(true)[0]?.title).toBe("Clear filters");
    expect(pickerActions(true)[1]?.title).toBe("Repository: a/r · 2 · on");
    actions.find((action) => action.id === "inbox.clearFilters")?.run();
    await vi.waitFor(() => expect(layout()?.only).toBeNull());
    expect(live("inbox.clearFilters")).toBe(false);
  });

  it("the palette filters to review requests, J skips what's left out, and Esc clears it", () => {
    const requested = actions.find((action) => action.id === "inbox.filterRequested");
    expect(requested?.title).toBe("Filter the inbox: review requested from you");
    requested?.run();
    expect(filter.store.get().reviewer).toBe("@you");
    expect(requested?.title).toBe("Remove the filter: review requested from you");
    actions.find((action) => action.id === "inbox.filterMine")?.run();
    expect(live("pr.next")).toBe(false);
    // Esc from the sidebar, outside the PR.
    press("Escape", bound, { scope: "" });
    expect(filter.store.get()).toEqual({ author: null, reviewer: null, assignee: null });
  });

  it("z collapses the open PR's folder, and expands it again", async () => {
    press("z");
    await vi.waitFor(() => expect(layout()?.collapsed).toEqual(["a/r"]));
    press("z");
    await vi.waitFor(() => expect(layout()?.collapsed).toEqual([]));
  });

  it("z twice in quick succession leaves the folder as it was", async () => {
    press("z");
    press("z");
    await vi.waitFor(() => expect(setLayout).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(layout()?.collapsed).toEqual([]));
  });

  it("the palette hides your own PRs, and shows them again", async () => {
    expect(toggleOwn()?.title).toBe("Hide your own pull requests");
    toggleOwn()?.run();
    await vi.waitFor(() => expect(layout()?.showOwn).toBe(false));
    expect(toggleOwn()?.title).toBe("Show your own pull requests");
  });
});

describe("Settings keys", () => {
  it("Ctrl+, opens Settings, and Esc closes it before the PR behind it", () => {
    press(",", bound, { ctrlKey: true });
    expect(settings.store.get().open).toBe(true);
    press("Escape");
    expect(settings.store.get().open).toBe(false);
    expect(pullRequests.store.get().open).not.toBeNull();
  });

  it("Esc takes back the clear question first, then closes Settings", () => {
    actions.find((action) => action.id === "settings.clearData")?.run();
    expect(settings.isAsking()).toBe(true);
    press("Escape");
    expect(settings.store.get()).toMatchObject({ open: true, clear: null });
    press("Escape");
    expect(settings.store.get().open).toBe(false);
  });

  it("the arrows move between sections only from the section list", () => {
    settings.open("appearance");
    press("ArrowDown");
    expect(settings.store.get().section).toBe("appearance");
    press("ArrowDown", bound, { scope: "settings" });
    expect(settings.store.get().section).toBe("github");
    press("ArrowUp", bound, { scope: "settings" });
    expect(settings.store.get().section).toBe("appearance");
  });

  it("J and K are off while Settings covers the inbox", () => {
    settings.open();
    expect(live("pr.next")).toBe(false);
  });

  it("on Reviewers, R checks again and a number turns that reviewer off", async () => {
    settings.open("reviewers");
    await reviewerSettings.check();
    reviewerStatus.mockClear();
    const pending = reviewerSettings.check();
    press("R", bound, { scope: "settings" });
    await pending;
    expect(reviewerStatus).toHaveBeenCalledOnce();
    press("R", bound, { scope: "settings" });
    expect(reviewerStatus).toHaveBeenCalledTimes(2);
    expect(refreshInbox).not.toHaveBeenCalled();
    expect(actions.find((a) => a.id === "settings.reviewers.toggle.1")?.title).toBe(
      "Turn One on or off",
    );
    expect(live("settings.reviewers.toggle.2")).toBe(false);
    press("1", bound, { scope: "settings" });
    expect(setEnabled).toHaveBeenCalledWith("one", false);
    settings.open("appearance");
    expect(live("settings.reviewers.toggle.1")).toBe(false);
    press("R", bound, { scope: "settings" });
    expect(refreshInbox).toHaveBeenCalledOnce();
  });

  it("the palette has every section", () => {
    actions.find((action) => action.title === "Settings: Privacy and data")?.run();
    expect(settings.store.get()).toMatchObject({ open: true, section: "privacy" });
  });
});

describe("the viewer's own keys", () => {
  it("Settings lists every action, and no default is refused when it's reset", () => {
    const listed = byScope(actions).flatMap((group) => group.actions);
    expect(listed).toHaveLength(actions.length);
    for (const action of actions) {
      for (const key of action.keys ?? []) {
        expect(takenBy({ actions, changed: {}, mac: false }, action, key)).toBeUndefined();
      }
    }
  });

  it("closing the diff can move off Esc, which then closes the PR", () => {
    diffPanel.open();
    bindings.store.set({ changed: { "diff.close": "q" }, error: null });
    press("q", bound, { scope: "diff pr" });
    expect(diffPanel.store.get().open).toBe(false);
    diffPanel.open();
    press("Escape", bound, { scope: "diff pr" });
    expect(pullRequests.store.get().open).toBeNull();
  });

  it("a new key works at once, and the old one stops", () => {
    bindings.store.set({ changed: { "inbox.refresh": "z" }, error: null });
    press("R");
    expect(refreshInbox).not.toHaveBeenCalled();
    press("z");
    expect(refreshInbox).toHaveBeenCalledOnce();
    expect(bindingOf("inbox.refresh")).toBe("z");
  });

  it("a key that's off does nothing, and its hint goes away", () => {
    expect(bindingOf("inbox.refresh")).toBe("R");
    bindings.store.set({ changed: { "inbox.refresh": null }, error: null });
    press("R");
    expect(refreshInbox).not.toHaveBeenCalled();
    expect(bindingOf("inbox.refresh")).toBeUndefined();
  });

  it("the palette resets them all, and shows the result in Settings", () => {
    expect(live("keys.resetAll")).toBe(false);
    bindings.store.set({ changed: { "inbox.refresh": null }, error: null });
    expect(live("keys.resetAll")).toBe(true);
    actions.find((action) => action.id === "keys.resetAll")?.run();
    expect(bindings.store.get().changed).toEqual({});
    expect(settings.store.get()).toMatchObject({ open: true, section: "keyboard" });
  });
});
