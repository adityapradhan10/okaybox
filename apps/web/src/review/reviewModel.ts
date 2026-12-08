// The AI review section for the open PR: the reviewer picker, the runs and the drafts. Main owns
// both and keeps running reviewers after the viewer leaves; this mirrors them, and keeps each PR's
// view (the place in the list, unsaved edits) for when they come back. A change to a draft shows at
// once and goes to main behind it. Nothing here reaches GitHub.
import type {
  DesktopBridge,
  DraftChange,
  DraftComment,
  PullRequestRef,
  Result,
  ReviewerId,
  ReviewRun,
} from "@okaybox/contracts";
import { draftText } from "@okaybox/shared";

import type { LineRange } from "../diff/lines.ts";
import { keyOf } from "../pr/prModel.ts";
import { createStore, type Store } from "../store.ts";
import { compareModel, type CompareModel } from "./compareModel.ts";
import { composerActions } from "./notes.ts";
import {
  approvableIn,
  changed,
  chosenIn,
  decidableIn,
  EMPTY,
  neighbourIn,
  restorableIn,
  runningIn,
  showRestored,
  tabFor,
  toggledIn,
  withRuns,
  goTo,
  type Place,
  withoutEdit,
  type ReviewView,
} from "./view.ts";

type Change = Partial<ReviewView> | ((view: ReviewView) => Partial<ReviewView>);

export interface ReviewModel extends CompareModel {
  store: Store<ReviewView>;
  /** Subscribes to runs and drafts. Call once. */
  start(): void;
  /** Tells the section which PR is open, and at which commit. */
  follow(ref: PullRequestRef | null, headSha: string | null): void;
  /** Opens the reviewer picker and asks main who can run. */
  openPicker(): Promise<void>;
  closePicker(): void;
  toggleReviewer(id: ReviewerId): void;
  /** Starts the chosen reviewers. */
  run(): Promise<void>;
  stop(runId: string): Promise<void>;
  stopAll(): Promise<void>;
  toggleDetails(runId: string): void;
  /** Makes a draft the one the keys act on, and where it is the one the viewer works on. */
  select(id: string, place?: Place): void;
  /** Makes a draft current and focuses it in the list or in the diff. */
  show(id: string, place: Place): void;
  /** Starts a comment on lines of the diff, or moves the one being written there. */
  compose(at: LineRange): void;
  writeComment(text: string): void;
  cancelComment(): void;
  /** Saves the comment as a pending draft, which then takes focus in the diff. */
  saveComment(): Promise<void>;
  toggleHidden(): void;
  toggleOutdated(): void;
  /** Opens the current draft's text for editing, its suggestion block included. */
  edit(): void;
  write(id: string, text: string): void;
  cancelEdit(): void;
  saveEdit(): Promise<void>;
  /** Approves the current draft, or takes its approval back. */
  approve(): Promise<void>;
  discard(): Promise<void>;
  restore(): Promise<void>;
  /** Forgets every PR's view, for a new viewer. */
  reset(): void;
}

export function createReviewModel(bridge: {
  /** Settings owns turning reviewers on and off. */
  reviewers: Omit<DesktopBridge["reviewers"], "status" | "setEnabled" | "gists">;
  drafts: DesktopBridge["drafts"];
}): ReviewModel {
  const store = createStore<ReviewView>(EMPTY);
  const views = new Map<string, ReviewView>();
  /** Draft changes main hasn't answered, per PR. */
  const sending = new Map<string, number>();
  let open: PullRequestRef | null = null;

  /** Changes a PR's view, on screen or not. Does nothing for a PR not opened since `reset`. */
  const patchAt = (ref: PullRequestRef, change: Change) => {
    const key = keyOf(ref);
    const view = views.get(key);
    if (!view) return;
    const next = { ...view, ...(typeof change === "function" ? change(view) : change) };
    views.set(key, next);
    if (open && keyOf(open) === key) store.set(next);
  };
  const patch = (change: Change) => {
    if (open) patchAt(open, change);
  };

  const failed = (ref: PullRequestRef, result: Result<unknown>) => {
    if (!result.ok) patchAt(ref, { error: result.error.message });
  };

  const listDrafts = async (ref: PullRequestRef) => {
    const result = await bridge.drafts.list(ref);
    // A change is on its way, so this list is already old. Another follows it.
    if ((sending.get(keyOf(ref)) ?? 0) > 0) return;
    patchAt(ref, (view) => ({ drafts: result.ok ? result.value : (view.drafts ?? []) }));
    failed(ref, result);
  };

  const listRuns = async (ref: PullRequestRef) => {
    const result = await bridge.reviewers.runs(ref);
    if (result.ok) patchAt(ref, (view) => ({ runs: withRuns(view.runs, result.value) }));
  };

  const progressed = (run: ReviewRun) =>
    patchAt(run.ref, (view) => ({ runs: withRuns(view.runs, [run]) }));

  /** Shows a draft changed, with `show`, and sends the change. False when main refused it. */
  const send = async (draft: DraftComment, change: DraftChange, show: Partial<ReviewView>) => {
    const { ref } = draft;
    const key = keyOf(ref);
    patchAt(ref, ({ drafts }) => ({
      ...show,
      error: null,
      drafts: (drafts ?? []).map((one) => (one.id === draft.id ? changed(one, change) : one)),
    }));
    sending.set(key, (sending.get(key) ?? 0) + 1);
    const result = await bridge.drafts.update(ref, draft.id, change);
    sending.set(key, (sending.get(key) ?? 1) - 1);
    await listDrafts(ref);
    failed(ref, result);
    return result.ok;
  };

  return {
    store,
    start() {
      bridge.reviewers.onProgress(progressed);
      bridge.drafts.onChange((ref) => {
        if (views.has(keyOf(ref))) void listDrafts(ref);
      });
    },
    follow(ref, headSha) {
      if (ref && open && keyOf(ref) === keyOf(open)) {
        if (headSha === store.get().headSha) return;
        // What the picker says is about the old commits, and main moves the drafts to the new ones.
        patch({ headSha, choice: null, picker: null });
        void listDrafts(ref);
        return;
      }
      patch({ picker: null, focus: null, error: null });
      open = ref;
      if (!ref) return store.set(EMPTY);
      const view = views.get(keyOf(ref)) ?? EMPTY;
      views.set(keyOf(ref), view);
      patch({ headSha, choice: view.headSha === headSha ? view.choice : null });
      void listRuns(ref);
      void listDrafts(ref);
    },
    async openPicker() {
      const ref = open;
      const { headSha, picker } = store.get();
      if (!ref || picker) return;
      patch({ picker: { toggled: new Set(), starting: false }, error: null });
      const result = await bridge.reviewers.list(ref);
      patchAt(ref, (view) =>
        result.ok && view.headSha === headSha ? { choice: result.value } : {},
      );
      failed(ref, result);
    },
    closePicker: () => patch({ picker: null }),
    toggleReviewer: (id) =>
      patch(({ picker }) =>
        picker ? { picker: { ...picker, toggled: toggledIn(picker.toggled, id) } } : {},
      ),
    async run() {
      const view = store.get();
      const ref = open;
      const chosen = chosenIn(view);
      if (!ref || !view.picker || view.picker.starting || chosen.length === 0) return;
      const picker = { ...view.picker, starting: true };
      patch({ picker, error: null });
      const result = await bridge.reviewers.run(ref, chosen);
      patchAt(ref, (now) => {
        if (result.ok) return { runs: withRuns(now.runs, result.value), picker: null };
        // Closed meanwhile: it stays closed.
        return { picker: now.picker && { ...now.picker, starting: false } };
      });
      failed(ref, result);
    },
    async stop(runId) {
      const ref = open;
      if (!ref) return;
      patch(({ stopping }) => ({ stopping: new Set(stopping).add(runId) }));
      failed(ref, await bridge.reviewers.stop(runId));
    },
    async stopAll() {
      const ref = open;
      if (!ref) return;
      patch((view) => ({ stopping: new Set(runningIn(view).map(({ id }) => id)) }));
      failed(ref, await bridge.reviewers.stopAll(ref));
    },
    toggleDetails: (runId) => patch(({ details }) => ({ details: toggledIn(details, runId) })),
    select(id, place = store.get().place) {
      const view = store.get();
      const tab = tabFor(view, id);
      if (view.current !== id || view.place !== place || view.tab !== tab) {
        patch({ current: id, place, tab });
      }
    },
    show: (id, place) => patch(goTo(id, place)),
    ...composerActions({
      view: store.get,
      open: () => open,
      patch,
      patchAt,
      comment: bridge.drafts.comment,
      listDrafts,
    }),
    toggleHidden: () => patch(({ hiddenShown }) => ({ hiddenShown: !hiddenShown })),
    ...compareModel(patch),
    toggleOutdated: () => patch(({ outdatedShown }) => ({ outdatedShown: !outdatedShown })),
    edit() {
      const draft = decidableIn(store.get());
      if (!draft) return;
      patch(({ edits, place }) => ({
        ...goTo(draft.id, place),
        edits: new Map(edits).set(draft.id, draftText(draft)),
      }));
    },
    write: (id, text) => patch(({ edits }) => ({ edits: new Map(edits).set(id, text) })),
    cancelEdit() {
      const { current } = store.get();
      if (current !== null) {
        patch((view) => ({ ...goTo(current, view.place), edits: withoutEdit(view, current) }));
      }
    },
    async saveEdit() {
      const view = store.get();
      const draft = view.drafts?.find(({ id }) => id === view.current);
      const text = draft && view.edits.get(draft.id);
      if (!draft || !text?.trim()) return;
      const show = { ...goTo(draft.id, view.place), edits: withoutEdit(view, draft.id) };
      if (text === draftText(draft)) return patch(show);
      if (await send(draft, { body: text }, show)) return;
      // The text comes back rather than getting lost, unless they're already writing it again.
      patchAt(draft.ref, ({ edits }) => ({ edits: new Map([[draft.id, text], ...edits]) }));
    },
    async approve() {
      const draft = approvableIn(store.get());
      const status = draft?.status === "approved" ? "pending" : "approved";
      if (draft) await send(draft, { status }, {});
    },
    async discard() {
      const view = store.get();
      const draft = decidableIn(view);
      if (!draft) return;
      // Its row goes, so the next one becomes current, or the one before at the end of the list.
      // In the diff, the next one may be in another file: focus stays where it is.
      const listed = { ...view, hiddenShown: false };
      const next = neighbourIn(listed, 1) ?? neighbourIn(listed, -1);
      const inList = next && view.place === "list";
      const show = inList ? goTo(next.id, "list") : { current: next?.id ?? null, focus: null };
      await send(draft, { status: "discarded" }, { ...show, lastDiscarded: draft.id });
    },
    async restore() {
      const view = store.get();
      const draft = restorableIn(view);
      if (draft) await send(draft, { status: "pending" }, showRestored(view, draft));
    },
    reset() {
      views.clear();
      open = null;
      store.set(EMPTY);
    },
  };
}
