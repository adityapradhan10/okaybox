// What the AI review section puts in the diff: the viewer's own comment while they write it, and
// the drafts and comment the diff shows at their lines. Pure, so it's tested.
import type { DraftComment, NewComment, PullRequestRef, Result } from "@okaybox/contracts";

import type { LineRange } from "../diff/lines.ts";
import type { NoteAt } from "../diff/rows.ts";
import { goTo, listedIn, type ReviewView } from "./view.ts";

/** The viewer's own comment while they write it, before it's a draft. */
export interface ComposerView {
  at: LineRange;
  /** The head commit its lines are on. */
  headSha: string;
  text: string;
  saving: boolean;
  /** Why the last save failed. */
  error: string | null;
}

/** The composer's id where a draft's would be, for `focus`. */
export const COMPOSER = "composer";

const MOVED = "The PR has new commits. Pick the lines again in the new diff.";

/** A comment started at `at`, or the one being written moved there with its text, unless it's saving. */
export function composedAt(view: ReviewView, at: LineRange): Partial<ReviewView> {
  // One being saved stays put, so it can't be sent twice.
  if (view.headSha === null || view.composer?.saving) return {};
  const text = view.composer?.text ?? "";
  return {
    composer: { at, headSha: view.headSha, text, saving: false, error: null },
    place: "diff",
    focus: { id: COMPOSER, place: "diff" },
  };
}

/** The comment being written, changed. */
export const withComposer = (view: ReviewView, change: Partial<ComposerView>) =>
  view.composer ? { composer: { ...view.composer, ...change } } : {};

/** What saving the comment sends main, why it can't, or null when there's nothing to send. */
export function commentOf({ composer, headSha }: ReviewView): NewComment | string | null {
  if (!composer || composer.saving || !composer.text.trim()) return null;
  if (composer.headSha !== headSha) return MOVED;
  const { path, side, line, endLine } = composer.at;
  const body = composer.text;
  return endLine === undefined ? { path, side, line, body } : { path, side, line, endLine, body };
}

type Change = Partial<ReviewView> | ((view: ReviewView) => Partial<ReviewView>);

/** What the composer's actions need from the review model. */
interface ComposerDeps {
  view(): ReviewView;
  /** The PR on screen. */
  open(): PullRequestRef | null;
  patch(change: Change): void;
  /** Changes a PR's view, on screen or not. */
  patchAt(ref: PullRequestRef, change: Change): void;
  comment(ref: PullRequestRef, comment: NewComment): Promise<Result<DraftComment>>;
  listDrafts(ref: PullRequestRef): Promise<void>;
}

/** The review model's actions on the comment being written. */
export function composerActions({ view, open, patch, patchAt, comment, listDrafts }: ComposerDeps) {
  return {
    compose: (at: LineRange) => patch((now) => composedAt(now, at)),
    writeComment: (text: string) => patch((now) => withComposer(now, { text, error: null })),
    cancelComment: () => patch({ composer: null, focus: null }),
    async saveComment() {
      const ref = open();
      const sending = ref && commentOf(view());
      if (!ref || !sending) return;
      if (typeof sending === "string") return patch((now) => withComposer(now, { error: sending }));
      patch((now) => withComposer(now, { saving: true, error: null }));
      const result = await comment(ref, sending);
      if (!result.ok) {
        const error = result.error.message;
        return patchAt(ref, (now) => withComposer(now, { saving: false, error }));
      }
      patchAt(ref, { composer: null, ...goTo(result.value.id, "diff") });
      await listDrafts(ref);
    },
  };
}

/**
 * What the diff of `headSha` shows of the AI review, per file: each draft on that head the viewer
 * can decide on, and the comment being written on its lines.
 */
export function notesIn(
  drafts: ReviewView["drafts"],
  composer: LineRange | null,
  headSha: string,
): ReadonlyMap<string, NoteAt[]> {
  const notes = new Map<string, NoteAt[]>();
  const add = (at: LineRange, note: NoteAt["note"]) => {
    const { path, side, line, endLine } = at;
    const placed: NoteAt =
      endLine === undefined ? { side, line, note } : { side, line, endLine, note };
    notes.set(path, [...(notes.get(path) ?? []), placed]);
  };
  for (const draft of listedIn({ drafts })) {
    if (draft.headSha === headSha) add(draft, { kind: "draft", id: draft.id });
  }
  if (composer) add(composer, { kind: "composer" });
  return notes;
}
