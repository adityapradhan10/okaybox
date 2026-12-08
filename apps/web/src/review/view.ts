// What the AI review section shows for one PR, and what the viewer can do there now. Pure, so it's
// tested; reviewModel.ts changes it.
import type {
  DraftChange,
  DraftComment,
  ReviewerChoice,
  ReviewerId,
  ReviewerInfo,
  ReviewRun,
} from "@okaybox/contracts";

import type { ComposerView } from "./notes.ts";
import { isIn, tabsOf, tabWith, type Tab } from "./tabs.ts";

interface PickerView {
  /** Reviewers the viewer switched from how they start: chosen, or left out. */
  toggled: ReadonlySet<ReviewerId>;
  /** The run was asked for and main hasn't answered yet. */
  starting: boolean;
}

/** Where a draft shows: the drafts list, or inline in the diff. */
export type Place = "list" | "diff";

export interface ReviewView {
  /** The head commit on screen; null until the PR is here. */
  headSha: string | null;
  /** The latest run of each reviewer, this session. */
  runs: readonly ReviewRun[];
  /** Runs asked to stop that haven't ended. */
  stopping: ReadonlySet<string>;
  /** Runs whose file list or output is open. */
  details: ReadonlySet<string>;
  /** Every draft on the PR, in main's order; null until main answers. */
  drafts: readonly DraftComment[] | null;
  /** The draft the keys act on. */
  current: string | null;
  /** Where the viewer works on drafts now, so focus stays there. */
  place: Place;
  /**
   * Which draft (or the composer) takes focus, and where. A new object each time, so the same one
   * can take it twice.
   */
  focus: { id: string; place: Place } | null;
  /** The comment being written; null when there's none. */
  composer: ComposerView | null;
  /** Text being written, per draft. */
  edits: ReadonlyMap<string, string>;
  /** The hidden list is open. */
  hiddenShown: boolean;
  /** The compare view's tab, or null for the plain drafts list. */
  tab: Tab | null;
  /** Drafts showing each reviewer's wording, in the compare view. */
  wording: ReadonlySet<string>;
  /** The outdated list is open. */
  outdatedShown: boolean;
  /** The last draft discarded here, which "restore" brings back. */
  lastDiscarded: string | null;
  /** The last answer about which reviewers can run; null until the first one. */
  choice: ReviewerChoice | null;
  /** Null while the reviewer picker is closed. */
  picker: PickerView | null;
  error: string | null;
}

export const EMPTY: ReviewView = {
  headSha: null,
  runs: [],
  stopping: new Set(),
  details: new Set(),
  drafts: null,
  current: null,
  place: "list",
  focus: null,
  composer: null,
  edits: new Map(),
  hiddenShown: false,
  tab: null,
  wording: new Set(),
  outdatedShown: false,
  lastDiscarded: null,
  choice: null,
  picker: null,
  error: null,
};

/** A copy of `set` with `item` in it, or without it if it was. */
export function toggledIn<T>(set: ReadonlySet<T>, item: T): ReadonlySet<T> {
  const next = new Set(set);
  if (!next.delete(item)) next.add(item);
  return next;
}

// ---------------------------------------------------------------------------
// Runs

export const runningIn = (view: ReviewView) => view.runs.filter((run) => run.status === "running");

/** False for news older than what's shown: a run that had ended, or the one before it. */
const isNewer = (run: ReviewRun, shown: ReviewRun) =>
  run.id === shown.id
    ? run.status !== "running" || shown.status === "running"
    : run.startedAt >= shown.startedAt;

/** The runs with `news` in place of each reviewer's earlier one. */
export function withRuns(runs: readonly ReviewRun[], news: readonly ReviewRun[]): ReviewRun[] {
  const next = [...runs];
  for (const run of news) {
    const at = next.findIndex((shown) => shown.reviewer === run.reviewer);
    const shown = next[at];
    if (!shown) next.push(run);
    else if (isNewer(run, shown)) next[at] = run;
  }
  return next;
}

/** What opens under a run: what the CLI printed, or the files it didn't review. */
export function detailsOf(run: ReviewRun): "output" | "files" | null {
  if (run.failure?.output) return "output";
  const coverageMatters = run.status === "done" || run.failure?.kind === "too_large";
  return coverageMatters && run.coverage.skipped.length > 0 ? "files" : null;
}

/** The one way out of a run that ended without adding anything; null when there's none to take. */
export function wayOutOf(run: ReviewRun): "reload" | "again" | null {
  if (run.status === "done" || run.status === "running") return null;
  if (run.failure?.kind === "too_large") return null;
  return run.failure?.kind === "new_commits" ? "reload" : "again";
}

/** A run found newer commits on GitHub than the ones on screen. */
export const foundNewCommits = (view: ReviewView) =>
  view.runs.some((run) => run.failure?.kind === "new_commits" && run.headSha === view.headSha);

// ---------------------------------------------------------------------------
// The picker

/** The picker's rows. One that isn't installed has none. */
export const installedIn = (view: ReviewView) =>
  (view.choice?.reviewers ?? []).filter((reviewer) => reviewer.installed);

const isRunning = (view: ReviewView, id: ReviewerId) =>
  runningIn(view).some((run) => run.reviewer === id);

export const canChoose = (view: ReviewView, reviewer: ReviewerInfo) =>
  reviewer.signedIn && !isRunning(view, reviewer.id);

/**
 * The reviewers a run would start. At first, those that haven't finished on this head, so running
 * again after a failure doesn't spend the others' usage twice; all of them once all have.
 */
export function chosenIn(view: ReviewView): ReviewerId[] {
  const ready = installedIn(view).filter((reviewer) => canChoose(view, reviewer));
  const finished = (id: ReviewerId) =>
    view.runs.some(
      (run) => run.reviewer === id && run.status === "done" && run.headSha === view.headSha,
    );
  const allFinished = ready.every(({ id }) => finished(id));
  return ready
    .map(({ id }) => id)
    .filter((id) => (allFinished || !finished(id)) !== (view.picker?.toggled.has(id) ?? false));
}

// ---------------------------------------------------------------------------
// Drafts

const isHidden = ({ status }: DraftComment) => status === "hidden" || status === "discarded";

const isOpen = ({ status }: DraftComment) => status === "pending" || status === "approved";

/** The code under it changed since: it can be edited or discarded, never approved or posted. */
export const isOutdated = (draft: DraftComment) => draft.outdatedOn !== undefined;

/** The drafts list: what the viewer can still approve or has approved. */
export const listedIn = (view: Pick<ReviewView, "drafts">) =>
  (view.drafts ?? []).filter((draft) => isOpen(draft) && !isOutdated(draft));

/** The listed drafts the compare view's tab shows; all of them outside the compare view. */
export const inTab = (view: ReviewView) =>
  listedIn(view).filter((draft) => view.tab === null || isIn(view.tab, draft));

export const tabsIn = (view: ReviewView) => tabsOf(listedIn(view), view);

/** Why the compare view has nothing to compare; null when two or more reviewers ran. */
export function whyNotCompare(view: ReviewView): string | null {
  if (listedIn(view).length === 0) return "No drafts to compare yet.";
  // All and Agreed, then one tab per reviewer.
  return tabsIn(view).length - 2 < 2 ? "Compare needs drafts from two reviewers." : null;
}

/** The tab once `id` is current. A draft the tab leaves out still shows in the diff: All has it. */
export function tabFor(view: ReviewView, id: string): Tab | null {
  const draft = listedIn(view).find((one) => one.id === id);
  return draft ? tabWith(view.tab, draft) : view.tab;
}

/** Drafts whose code changed since, still to edit or discard. Hidden ones stay hidden. */
export const outdatedIn = (view: ReviewView) =>
  (view.drafts ?? []).filter((draft) => isOpen(draft) && isOutdated(draft));

export const hiddenIn = (view: ReviewView) => (view.drafts ?? []).filter(isHidden);

/** How many drafts the viewer can still decide on, per file. */
export function countsByPath(drafts: ReviewView["drafts"]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const { path } of listedIn({ drafts })) counts.set(path, (counts.get(path) ?? 0) + 1);
  return counts;
}

/** The drafts on screen, top to bottom. */
const shownIn = (view: ReviewView) => [
  ...inTab(view),
  ...(view.outdatedShown ? outdatedIn(view) : []),
  ...(view.hiddenShown ? hiddenIn(view) : []),
];

/** The draft after (step 1) or before (step -1) the current one. With none, the first or last. */
export function neighbourIn(view: ReviewView, step: 1 | -1): DraftComment | undefined {
  const shown = shownIn(view);
  const at = shown.findIndex(({ id }) => id === view.current);
  if (at === -1) return step === 1 ? shown[0] : shown.at(-1);
  return shown[at + step];
}

const currentIn = (view: ReviewView) => shownIn(view).find(({ id }) => id === view.current);

/** The draft to edit, approve or discard. Not one being edited: what's on screen isn't saved yet. */
export function decidableIn(view: ReviewView): DraftComment | undefined {
  const draft = currentIn(view);
  return draft && !isHidden(draft) && !view.edits.has(draft.id) ? draft : undefined;
}

/** The draft to approve, or take the approval back from: a decidable one that isn't outdated. */
export function approvableIn(view: ReviewView): DraftComment | undefined {
  const draft = decidableIn(view);
  return draft && !isOutdated(draft) ? draft : undefined;
}

/** The hidden draft the viewer is on, or else the last one they discarded. */
export function restorableIn(view: ReviewView): DraftComment | undefined {
  const draft = currentIn(view);
  if (draft && isHidden(draft)) return draft;
  return hiddenIn(view).find(({ id }) => id === view.lastDiscarded);
}

/** The draft as main will return it, shown before it answers. */
export function changed(draft: DraftComment, change: DraftChange): DraftComment {
  const next = { ...draft };
  if ("body" in change) {
    delete next.suggestion;
    return { ...next, body: change.body, edited: true };
  }
  delete next.hiddenBy;
  return { ...next, status: change.status };
}

/** Added by one of this session's latest runs, and not decided yet. */
export const isNew = (view: ReviewView, draft: DraftComment) =>
  draft.status === "pending" && view.runs.some((run) => run.id === draft.runId);

/** Makes a draft current and focuses it there. A new object, so it takes focus even if it had it. */
export const goTo = (id: string, place: Place) => ({ current: id, place, focus: { id, place } });

/**
 * Keeps a restored draft in sight: an outdated one goes back to its own list, which opens, and one
 * the compare view's tab leaves out is in All.
 */
export const showRestored = (view: ReviewView, draft: DraftComment): Partial<ReviewView> => ({
  ...goTo(draft.id, "list"),
  ...(isOutdated(draft) ? { outdatedShown: true } : { tab: tabWith(view.tab, draft) }),
});

/** The edits without the one on `id`. */
export const withoutEdit = (view: ReviewView, id: string) =>
  new Map([...view.edits].filter(([key]) => key !== id));
