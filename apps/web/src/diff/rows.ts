// What the diff panel shows for each changed file, and where each review thread
// goes. Pure, so it's tested.
import type { ChangedFile, FilePatch, PullRequestDiff, ReviewThread } from "@okaybox/contracts";

/** A file with more changed lines than this starts collapsed. */
const LARGE = 5000;

/**
 * `lines`: its hunks show. `large`: they show once expanded. `too-large`: GitHub wouldn't send
 * them. `no-lines`: there are none (a binary, empty or only renamed file).
 */
type RowKind = "lines" | "large" | "too-large" | "no-lines";

export interface DiffRow {
  file: ChangedFile;
  kind: RowKind;
  patch: FilePatch | undefined;
}

function kindOf(file: ChangedFile, patch: FilePatch | undefined): RowKind {
  // A file missing from the diff counts as one GitHub wouldn't send.
  if (!patch || patch.tooLarge) return "too-large";
  if (patch.patch === null) return "no-lines";
  return file.additions + file.deletions > LARGE ? "large" : "lines";
}

/** One row per changed file, in the Files list's order. */
export function rowsOf(files: ChangedFile[], diff: PullRequestDiff): DiffRow[] {
  const patches = new Map(diff.files.map((patch) => [patch.path, patch]));
  return files.map((file) => {
    const patch = patches.get(file.path);
    return { file, kind: kindOf(file, patch), patch };
  });
}

/**
 * True when two lists of files differ only in what the diff doesn't show, such as the viewed
 * flag, so the diff can keep its rows.
 */
export function sameLayout(a: readonly ChangedFile[], b: readonly ChangedFile[]): boolean {
  return (
    a.length === b.length &&
    a.every(({ path, additions, deletions }, i) => {
      const other = b[i];
      return other?.path === path && other.additions === additions && other.deletions === deletions;
    })
  );
}

/** One file's row. */
export function rowOf(file: ChangedFile, diff: PullRequestDiff): DiffRow {
  const patch = diff.files.find(({ path }) => path === file.path);
  return { file, kind: kindOf(file, patch), patch };
}

/** The row's kind for one file; null until the diff is here. */
export function kindAt(
  files: ChangedFile[],
  diff: PullRequestDiff | null,
  path: string | null,
): RowKind | null {
  const file = files.find((entry) => entry.path === path);
  return file && diff ? rowOf(file, diff).kind : null;
}

/** The lines a hunk covers on each side, as @@ -old,count +new,count @@ gives them. */
export interface HunkRange {
  additionStart: number;
  additionCount: number;
  deletionStart: number;
  deletionCount: number;
}

/** What shows under a line: a GitHub thread, a draft, or the viewer's comment being written. */
export type Note =
  { kind: "thread"; thread: ReviewThread } | { kind: "draft"; id: string } | { kind: "composer" };

export interface PlacedNote {
  side: "additions" | "deletions";
  /** 0 is above the file's first hunk. */
  lineNumber: number;
  /** Boxed: the library reads a union here as one type per member. */
  metadata: { note: Note };
}

/** A draft or the composer, on lines of one file. */
export interface NoteAt {
  side: "LEFT" | "RIGHT";
  line: number;
  endLine?: number;
  note: Note;
}

const within = (line: number, start: number, count: number) =>
  line >= start && line < start + count;

const covers = (hunk: HunkRange, line: number, side: "LEFT" | "RIGHT") =>
  side === "LEFT"
    ? within(line, hunk.deletionStart, hunk.deletionCount)
    : within(line, hunk.additionStart, hunk.additionCount);

const columnOf = (side: "LEFT" | "RIGHT") => (side === "LEFT" ? "deletions" : "additions");

/**
 * Puts each thread on its line. An unresolved one without a line here (outdated, about the whole
 * file, or on a line outside the diff) goes above the file's first hunk; a resolved one is left out.
 */
export function placeThreads(threads: ReviewThread[], hunks: HunkRange[]): PlacedNote[] {
  return threads.flatMap((thread): PlacedNote[] => {
    const metadata = { note: { kind: "thread", thread } as const };
    const { line, side } = thread;
    if (line !== null && hunks.some((hunk) => covers(hunk, line, side))) {
      return [{ side: columnOf(side), lineNumber: line, metadata }];
    }
    return thread.resolved ? [] : [{ side: "additions", lineNumber: 0, metadata }];
  });
}

/** Puts drafts and the composer under the last line they're on, as GitHub does. Off the diff, nowhere. */
export function placeNotes(notes: readonly NoteAt[], hunks: HunkRange[]): PlacedNote[] {
  return notes.flatMap(({ side, line, endLine = line, note }): PlacedNote[] =>
    hunks.some((hunk) => covers(hunk, endLine, side))
      ? [{ side: columnOf(side), lineNumber: endLine, metadata: { note } }]
      : [],
  );
}

function idOf(note: Note): string {
  if (note.kind === "thread") return note.thread.url;
  return note.kind === "draft" ? note.id : note.kind;
}

/** What a file's notes are and where, so a file whose notes stay put keeps its version. */
const notesKey = (placed: readonly PlacedNote[]) =>
  placed
    .map(({ metadata, side, lineNumber }) => `${side}${lineNumber} ${idOf(metadata.note)}`)
    .join("\n");

/** What one file shows: its lines (`F`, as parsed), unless collapsed, and the notes on them. */
export interface Shown<F> {
  id: string;
  fileDiff: F;
  collapsed: boolean;
  annotations: PlacedNote[];
}

/** A file as drawn, with its version: the diff redraws a file only when its version changes. */
export interface Drawn<F> {
  item: Shown<F> & { version: number };
  /** Its notes and where they are. */
  key: string;
}

const sameAs = <F>({ item, key }: Drawn<F>, shown: Shown<F>, notes: string) =>
  item.fileDiff === shown.fileDiff && item.collapsed === shown.collapsed && key === notes;

/** The file as drawn now: as before when nothing it shows changed, else with a new version. */
export function drawn<F>(shown: Shown<F>, before: Drawn<F> | undefined): Drawn<F> {
  const key = notesKey(shown.annotations);
  if (before && sameAs(before, shown, key)) return before;
  return { item: { ...shown, version: (before?.item.version ?? 0) + 1 }, key };
}

/** A file's diff on GitHub. The page's anchors are the SHA-256 of each path. */
export async function fileUrl(prUrl: string, path: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(path));
  const hex = [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${prUrl}/files#diff-${hex}`;
}
