// Renders the diff with @pierre/diffs. Every import of that library is in this
// file, so it can be swapped for our own renderer. Only the rows in view are in
// the DOM; plain text paints first and workers fill in the colours. GitHub's
// threads, drafts and the comment being written show under their lines.
import type { FilePatch, PullRequestDiff, ReviewThread } from "@okaybox/contracts";
import {
  processFile,
  type CodeViewItem,
  type CodeViewLineSelection,
  type FileDiffMetadata,
} from "@pierre/diffs";
import { CodeView, WorkerPoolContext, type CodeViewHandle } from "@pierre/diffs/react";
import { getOrCreateWorkerPoolSingleton } from "@pierre/diffs/worker";
import DiffWorker from "@pierre/diffs/worker/worker.js?worker";

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { measure } from "../pr/perf.ts";
import { Composer, InlineDraft } from "../review/InDiff.tsx";
import styles from "./Diff.module.css";
import type { DiffTarget } from "./diffModel.ts";
import { FileHeader } from "./FileHeader.tsx";
import { columnOf, rangeOf, selectionOf, type LineRange } from "./lines.ts";
import { endsOf, hunkAt, type DiffPosition } from "./position.ts";
import {
  drawn,
  placeNotes,
  placeThreads,
  type DiffRow,
  type Drawn,
  type Note,
  type NoteAt,
  type PlacedNote,
} from "./rows.ts";
import { Thread } from "./Thread.tsx";

const THEME = { dark: "pierre-dark", light: "pierre-light" } as const;

/**
 * Changed words inside a changed line. Our patch of the library (patches/) drops a pair of lines
 * that share under a third of their text, so those show as whole changed lines.
 */
const LINE_DIFF = "word-alt";

// Started when this file loads, which is before the first diff opens.
const pool = getOrCreateWorkerPoolSingleton({
  poolOptions: { workerFactory: () => new DiffWorker(), poolSize: 3 },
  highlighterOptions: { theme: THEME, lineDiffType: LINE_DIFF },
});

const HEADER_HEIGHT = 40;
/** The `@@` line above each hunk. */
const HUNK_HEADER_HEIGHT = 32;

// The theme sets its own background; the panel's keeps both one surface, and added and deleted lines
// take the app's success and danger colours, which the library tints its line backgrounds from. The
// hunk the viewer is on is the library's line selection, shown as a bar right of its line numbers,
// clear of the library's own bars for added and deleted lines, so their colours stay.
const CSS = `
  :host, [data-diff], [data-file] {
    --diffs-bg: var(--diff-bg);
    --diffs-addition-color-override: var(--diff-add);
    --diffs-deletion-color-override: var(--diff-del);
  }
  [data-selected-line] { --diffs-computed-selected-line-bg: var(--diffs-computed-diff-line-bg); }
  [data-gutter] [data-selected-line] { box-shadow: inset -2px 0 var(--diff-cursor); }
`;

const OPTIONS = {
  theme: THEME,
  themeType: "system",
  diffStyle: "unified",
  lineDiffType: LINE_DIFF,
  hunkSeparators: "metadata",
  stickyHeaders: true,
  // Turning pointer events off restyles every line on screen each time the diff scrolls.
  pointerEventsOnScroll: true,
  unsafeCSS: CSS,
  itemMetrics: { diffHeaderHeight: HEADER_HEIGHT, hunkSeparatorHeight: HUNK_HEADER_HEIGHT },
  layout: { paddingTop: 0, paddingBottom: 0, gap: 0 },
  // Clicking or dragging line numbers picks the lines `c` comments on.
  enableLineSelection: true,
} as const;

/** A file's hunks for the library. Without any, only its header shows. */
function parse(path: string, hunks: string, cacheKey: string): FileDiffMetadata {
  const file = processFile(`--- file\n+++ file\n${hunks}\n`, { cacheKey });
  if (!file) throw new Error(`Couldn't read the diff of ${path}`);
  return Object.assign(file, { name: path });
}

/** Parsed files, kept as long as the diff they came from. */
const parsed = new WeakMap<FilePatch, FileDiffMetadata>();

/** A file without its lines: collapsed, or with none to show. The last few are kept. */
const empties = new Map<string, FileDiffMetadata>();

function emptyOf(path: string, commits: string): FileDiffMetadata {
  const key = `${commits} - ${path}`;
  const known = empties.get(key);
  if (known) return known;
  const file = parse(path, "", key);
  empties.set(key, file);
  const [oldest] = empties.keys();
  if (empties.size > 1000 && oldest !== undefined) empties.delete(oldest);
  return file;
}

function parseOnce(patch: FilePatch, commits: string): FileDiffMetadata {
  const known = parsed.get(patch);
  if (known) return known;
  const file = parse(patch.path, patch.patch ?? "", `${commits} ${patch.path}`);
  parsed.set(patch, file);
  return file;
}

interface Props {
  diff: PullRequestDiff;
  rows: DiffRow[];
  threads: ReviewThread[];
  /** Drafts and the composer on this head, per file. */
  notes: ReadonlyMap<string, readonly NoteAt[]>;
  expanded: ReadonlySet<string>;
  /** Where the viewer is. Its hunk is marked, unless they picked lines. */
  at: { path: string | null; hunk: number };
  picked: LineRange | null;
  target: DiffTarget | null;
  now: number;
  /** The viewer scrolled here. */
  onScrolledTo(at: DiffPosition): void;
  /** The viewer picked lines by their numbers, or let go of them. */
  onPicked(at: LineRange | null): void;
}

const linesShow = (row: DiffRow, expanded: ReadonlySet<string>) =>
  row.kind === "lines" || (row.kind === "large" && expanded.has(row.file.path));

type Item = CodeViewItem<PlacedNote["metadata"]>;

function useItems({ diff, rows, threads, notes, expanded }: Props): Item[] {
  // The library takes in a changed item only when its version changes, so only a file whose lines
  // or notes changed gets a new one: a draft decided in one file leaves the others alone.
  const last = useRef(new Map<string, Drawn<FileDiffMetadata>>());
  return useMemo(() => {
    const byPath = Map.groupBy(threads, (thread) => thread.path);
    const commits = `${diff.baseSha} ${diff.headSha}`;
    const next = rows.map((row) => {
      const show = linesShow(row, expanded);
      const { path: id } = row.file;
      // A collapsed file isn't parsed, so a huge one costs nothing until it's expanded.
      const fileDiff = show && row.patch ? parseOnce(row.patch, commits) : emptyOf(id, commits);
      const annotations = [
        ...placeThreads(byPath.get(id) ?? [], fileDiff.hunks),
        ...placeNotes(notes.get(id) ?? [], fileDiff.hunks),
      ];
      return drawn({ id, fileDiff, collapsed: !show, annotations }, last.current.get(id));
    });
    last.current = new Map(next.map((one) => [one.item.id, one]));
    return next.map(({ item }): Item => ({ type: "diff", ...item }));
  }, [diff, rows, threads, notes, expanded]);
}

type Handle = CodeViewHandle<PlacedNote["metadata"], undefined>;

type Viewer = NonNullable<ReturnType<Handle["getInstance"]>>;

/** The last file that starts at or above the top of the panel, and the hunk under its header. */
function positionAtTop(view: Viewer, scrollTop: number): DiffPosition | undefined {
  const topOf = (id: string) => view.getTopForItem(id) ?? Infinity;
  const item = view
    .getRenderedItems()
    .filter(({ id }) => topOf(id) <= scrollTop + 1)
    .at(-1);
  if (item?.type !== "diff") return undefined;
  const line = item.instance.getNumericScrollAnchor(scrollTop + HEADER_HEIGHT - topOf(item.id));
  return { path: item.id, hunk: hunkAt(item.item.fileDiff.hunks, line) };
}

function hunkIn(item: Item | undefined, hunk: number) {
  const found = item?.type === "diff" ? item.fileDiff.hunks[hunk] : undefined;
  return found && endsOf(found);
}

/**
 * Puts a hunk's `@@` line under the file's header, or a line, such as a draft's, in the middle. A
 * file's first hunk shows from the header down.
 */
function scrollTo(view: Handle, { path: id, hunk, line }: DiffTarget) {
  if (line) {
    const { side, endLine = line.line } = line;
    const at = { type: "line", id, lineNumber: endLine, side: columnOf(side) } as const;
    return view.scrollTo({ ...at, align: "center", behavior: "instant" });
  }
  const to = { id, align: "start", behavior: "instant" } as const;
  const lines = hunk > 0 ? hunkIn(view.getItem(id), hunk) : undefined;
  if (!lines) return view.scrollTo({ type: "item", ...to });
  const { start: lineNumber, side } = lines;
  view.scrollTo({ type: "line", lineNumber, side, offset: HUNK_HEADER_HEIGHT, ...to });
}

/**
 * The lines the viewer picked, or else the hunk they're on, as the library's line selection.
 * Deferred: drawing it costs about 1.5 ms, so it follows a frame after the lines it marks.
 */
function useMarkedLines(items: Item[], { path, hunk }: Props["at"], picked: LineRange | null) {
  const marked = useMemo((): CodeViewLineSelection | null => {
    if (picked) return { id: picked.path, range: selectionOf(picked) };
    const item = items.find(({ id }) => id === path);
    const range = hunkIn(item, hunk);
    return item && range ? { id: item.id, range } : null;
  }, [items, path, hunk, picked]);
  return useDeferredValue(marked);
}

/** The library reports only the viewer's own picks, and null when the picked file goes. */
function usePicking({ onPicked }: Props) {
  return useCallback(
    (selection: CodeViewLineSelection | null) =>
      onPicked(selection ? rangeOf(selection.id, selection.range) : null),
    [onPicked],
  );
}

function Annotation({ note, now }: { note: Note; now: number }) {
  if (note.kind === "thread") return <Thread thread={note.thread} now={now} />;
  return note.kind === "draft" ? <InlineDraft id={note.id} /> : <Composer />;
}

const BY_VIEWER = ["wheel", "pointerdown", "keydown", "touchmove"] as const;

/**
 * Scrolls to the picked file or hunk, and reports where the viewer scrolls to. Scrolling to a
 * picked one isn't reported: one near the end can't reach the top, and would lose its mark.
 */
function useScrollSync({ target, onScrolledTo }: Props) {
  const handle = useRef<Handle>(null);
  const container = useRef<HTMLDivElement>(null);
  const byViewer = useRef(false);
  useEffect(() => {
    const el = container.current;
    if (!el) return undefined;
    el.tabIndex = 0;
    el.dataset.part = "diff";
    const started = () => void (byViewer.current = true);
    for (const type of BY_VIEWER) el.addEventListener(type, started, { passive: true });
    return () => {
      for (const type of BY_VIEWER) el.removeEventListener(type, started);
    };
  }, []);
  useLayoutEffect(() => {
    if (!target) return;
    byViewer.current = false;
    // So the arrow keys and Page Down scroll the diff.
    container.current?.focus({ preventScroll: true });
    if (handle.current) scrollTo(handle.current, target);
    measure("diff-file");
    measure("diff-hunk");
  }, [target]);
  const onScroll = useCallback(
    (scrollTop: number) => {
      const view = handle.current?.getInstance();
      const at = byViewer.current && view ? positionAtTop(view, scrollTop) : undefined;
      if (at) onScrolledTo(at);
    },
    [onScrolledTo],
  );
  return { handle, container, onScroll };
}

export default function DiffView(props: Props) {
  const items = useItems(props);
  const marked = useMarkedLines(items, props.at, props.picked);
  const onPicked = usePicking(props);
  const { handle, container, onScroll } = useScrollSync(props);
  const { rows, expanded, now } = props;
  const byPath = useMemo(() => new Map(rows.map((row) => [row.file.path, row])), [rows]);
  return (
    <WorkerPoolContext value={pool}>
      <CodeView<PlacedNote["metadata"]>
        ref={handle}
        containerRef={container}
        className={styles.code ?? ""}
        items={items}
        selectedLines={marked}
        onSelectedLinesChange={onPicked}
        options={OPTIONS}
        onScroll={onScroll}
        renderCustomHeader={({ id }) => {
          const row = byPath.get(id);
          return row ? <FileHeader row={row} expanded={expanded.has(id)} /> : null;
        }}
        renderAnnotation={(...[{ metadata }]) => <Annotation note={metadata.note} now={now} />}
      />
    </WorkerPoolContext>
  );
}
