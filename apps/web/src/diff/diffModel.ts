// The diff panel for the open PR: which file it's on, its diff, and which large
// files are expanded. It follows the PR: another PR closes it, new commits load
// their diff. Diffs are cached by base and head commit, so a cached one is never stale.
import type { DesktopBridge, PullRequest, PullRequestDiff } from "@okaybox/contracts";

import { keyOf } from "../pr/prModel.ts";
import { mark } from "../pr/perf.ts";
import { createStore, type Store } from "../store.ts";
import { firstChange, hunkOfLine, inPatch, type LineRange } from "./lines.ts";
import { neighbourOf, type DiffPosition, type Step, type Unit } from "./position.ts";
import { rowOf } from "./rows.ts";

/** Where to scroll to: a hunk, or a line in it. */
export interface DiffTarget extends DiffPosition {
  line?: LineRange;
}

export interface DiffPanelView {
  open: boolean;
  /** The file at the top of the panel, also marked in the Files list. */
  path: string | null;
  /** The hunk the viewer is on in that file. */
  hunk: number;
  /** Where to scroll to. A new object each time, so picking the same file twice works. */
  target: DiffTarget | null;
  /** Lines the viewer picked by their numbers, which `c` comments on. Moving clears them. */
  picked: LineRange | null;
  diff: PullRequestDiff | null;
  loading: boolean;
  error: string | null;
  /** Large files the viewer expanded. */
  expanded: ReadonlySet<string>;
}

export interface DiffModel {
  store: Store<DiffPanelView>;
  /** Opens the panel at a file, or moves it there. Without one, at the first file. */
  open(path?: string): void;
  /** Opens the panel at a line, such as a draft's, or moves it there. */
  openAt(at: LineRange): void;
  close(): void;
  /** Takes the lines the viewer picked, or forgets them with null. */
  pick(at: LineRange | null): void;
  /** The diff shows the current file's lines, so `c` can comment. Cheap: every keypress asks. */
  canComment(): boolean;
  /** The lines `c` comments on: the picked ones, else the current hunk's first change. */
  commentTarget(): LineRange | null;
  /** The diff on screen has the line: the draft on it can show there. */
  shows(at: LineRange & { headSha: string }): boolean;
  /** Whether there's another hunk or file that way. */
  canMove(unit: Unit, step: Step): boolean;
  /** Goes to the next or previous hunk or file. Does nothing at either end. */
  move(unit: Unit, step: Step): void;
  /** Marks the file and hunk the viewer scrolled to. */
  scrolledTo(at: DiffPosition): void;
  /** Expands a large file, or collapses it again. */
  toggle(path: string): void;
  /** Tells the panel which PR is open, and at which commits. */
  follow(pr: PullRequest | null): void;
  /** Loads the diff after a failure. Does nothing when it's here or the panel is closed. */
  retry(): void;
  /** Fetches the diff ahead of time, unless it's big. A failure waits for `open` to show it. */
  prefetch(pr: PullRequest): void;
  /** Forgets every diff, for a new viewer. */
  reset(): void;
}

const CLOSED: DiffPanelView = {
  open: false,
  path: null,
  hunk: 0,
  target: null,
  picked: null,
  diff: null,
  loading: false,
  error: null,
  expanded: new Set(),
};

/** How many PRs' diffs stay in memory. */
const KEEP = 10;
/** The most files GitHub sends in one request, and a size that stays cheap to hold. */
const PREFETCH = { files: 300, lines: 20_000 };
const MOVED = "The PR changed while its diff loaded. Reload it to see the diff.";

const commitsOf = (at: Pick<PullRequestDiff, "ref" | "baseSha" | "headSha">) =>
  `${keyOf(at.ref)} ${at.baseSha} ${at.headSha}`;

/** Moves the panel to a position, leaving the picked lines behind. */
const goTo = (at: DiffTarget) => ({ path: at.path, hunk: at.hunk, target: at, picked: null });

/** The same file in a newer version of the PR, or its first one. */
function fileIn({ files }: PullRequest, was: string | null) {
  const file = files.find(({ path }) => path === was) ?? files[0];
  return file
    ? goTo({ path: file.path, hunk: 0 })
    : { path: null, hunk: 0, target: null, picked: null };
}

export function createDiffModel(bridge: Pick<DesktopBridge["pullRequest"], "diff">): DiffModel {
  const store = createStore<DiffPanelView>(CLOSED);
  const cache = new Map<string, PullRequestDiff>();
  const inFlight = new Map<string, ReturnType<typeof bridge.diff>>();
  let pr: PullRequest | null = null;
  const patch = (change: Partial<DiffPanelView>) => store.set({ ...store.get(), ...change });

  const remember = (diff: PullRequestDiff) => {
    cache.set(commitsOf(diff), diff);
    const [oldest] = cache.keys();
    if (cache.size > KEEP && oldest !== undefined) cache.delete(oldest);
  };

  const fetch = (of: PullRequest) => {
    const key = commitsOf(of);
    const running = inFlight.get(key);
    if (running) return running;
    const run = bridge.diff(of.ref).then((result) => {
      // A run from before `reset` belongs to the previous viewer.
      if (inFlight.get(key) !== run) return result;
      inFlight.delete(key);
      if (result.ok) remember(result.value);
      return result;
    });
    inFlight.set(key, run);
    return run;
  };

  /** A line opened before its diff was here is in the hunk the diff now says. */
  const hunkFor = (diff: PullRequestDiff) => {
    const line = store.get().target?.line;
    return line ? { hunk: hunkOfLine(patchOf(line.path, diff), line.side, line.line) } : {};
  };

  const load = async () => {
    if (!pr) return;
    const key = commitsOf(pr);
    const cached = cache.get(key);
    if (cached) return patch({ diff: cached, loading: false, error: null, ...hunkFor(cached) });
    patch({ loading: true, error: null });
    const result = await fetch(pr);
    if (!store.get().open || !pr || commitsOf(pr) !== key) return;
    const diff = cache.get(key) ?? null;
    if (diff) patch({ diff, loading: false, ...hunkFor(diff) });
    else patch({ loading: false, error: result.ok ? MOVED : result.error.message });
  };

  const patchOf = (path: string, diff = store.get().diff) =>
    diff?.files.find((file) => file.path === path);

  /** The lines show, rather than a collapsed or missing file's header. */
  const linesShow = (path: string, diff = store.get().diff) => {
    const file = pr?.files.find((one) => one.path === path);
    const kind = file && diff ? rowOf(file, diff).kind : null;
    return kind === "lines" || (kind === "large" && store.get().expanded.has(path));
  };

  const canComment = () => {
    const { open, path } = store.get();
    return open && path !== null && linesShow(path);
  };

  const neighbour = (unit: Unit, step: Step) => {
    const { path, hunk, diff, expanded } = store.get();
    if (!pr || path === null) return null;
    return neighbourOf({ files: pr.files, diff, expanded }, { path, hunk }, { unit, step });
  };

  return {
    store,
    open(path = pr?.files[0]?.path) {
      if (!pr || path === undefined) return;
      const wasOpen = store.get().open;
      if (cache.has(commitsOf(pr))) mark("diff-file");
      patch({ open: true, ...goTo({ path, hunk: 0 }) });
      if (!wasOpen) void load();
    },
    openAt(line) {
      if (!pr) return;
      const wasOpen = store.get().open;
      if (cache.has(commitsOf(pr))) mark("diff-file");
      const hunk = hunkOfLine(patchOf(line.path), line.side, line.line);
      patch({ open: true, ...goTo({ path: line.path, hunk, line }) });
      if (!wasOpen) void load();
    },
    pick: (picked) => patch({ picked }),
    canComment,
    commentTarget() {
      const { path, hunk, picked } = store.get();
      if (path === null || !canComment()) return null;
      return picked ?? firstChange(patchOf(path), hunk);
    },
    shows(at) {
      if (!pr || at.headSha !== pr.headSha) return false;
      const diff = store.get().diff ?? cache.get(commitsOf(pr));
      // Until the diff is here, a draft on this head is taken at its word.
      if (!diff) return true;
      return linesShow(at.path, diff) && inPatch(patchOf(at.path, diff), at);
    },
    // The expanded files stay, so reopening the panel shows what it showed.
    close: () => store.set({ ...CLOSED, expanded: store.get().expanded }),
    canMove: (unit, step) => neighbour(unit, step) !== null,
    move(unit, step) {
      const next = neighbour(unit, step);
      if (!next) return;
      if (store.get().diff) mark(`diff-${unit}`);
      patch(goTo(next));
    },
    scrolledTo({ path, hunk }) {
      const at = store.get();
      if (at.path !== path || at.hunk !== hunk) patch({ path, hunk });
    },
    toggle(path) {
      const expanded = new Set(store.get().expanded);
      if (!expanded.delete(path)) expanded.add(path);
      // At its header, or collapsing it from halfway down would land on another file.
      patch({ expanded, ...goTo({ path, hunk: 0 }) });
    },
    follow(next) {
      const before = pr;
      pr = next;
      if (!before || !next || keyOf(before.ref) !== keyOf(next.ref)) {
        if (before !== next) store.set(CLOSED);
      } else if (store.get().open && commitsOf(before) !== commitsOf(next)) {
        // The old commits' lines never show under the new ones' files.
        patch({ diff: null, ...fileIn(next, store.get().path) });
        void load();
      }
    },
    retry() {
      const { open, diff, loading } = store.get();
      if (open && !diff && !loading) void load();
    },
    prefetch(of) {
      const small =
        of.changedFiles <= PREFETCH.files && of.additions + of.deletions <= PREFETCH.lines;
      if (small && !cache.has(commitsOf(of))) void fetch(of);
    },
    reset() {
      cache.clear();
      inFlight.clear();
      pr = null;
      store.set(CLOSED);
    },
  };
}
