// The Files tab's tree: the changed files under their folders, a folder with one folder in it
// shown as one row (`apps/web/src`), and the rows the viewer sees with some folders collapsed.
// Pure, so it's tested.
import type { ChangedFile } from "@okaybox/contracts";

export type TreeRow =
  | {
      kind: "folder";
      /** The folder's full path, its key. */
      path: string;
      /** What the row shows: the folders it stands for, from its parent's. */
      name: string;
      depth: number;
      additions: number;
      deletions: number;
      files: number;
      viewed: number;
      open: boolean;
    }
  | { kind: "file"; file: ChangedFile; name: string; depth: number };

interface Folder {
  path: string;
  folders: Map<string, Folder>;
  files: ChangedFile[];
}

const folder = (path: string): Folder => ({ path, folders: new Map(), files: [] });

function build(files: readonly ChangedFile[]): Folder {
  const root = folder("");
  for (const file of files) {
    const parts = file.path.split("/");
    let at = root;
    for (const part of parts.slice(0, -1)) {
      const path = at.path ? `${at.path}/${part}` : part;
      const next = at.folders.get(part) ?? folder(path);
      at.folders.set(part, next);
      at = next;
    }
    at.files.push(file);
  }
  return root;
}

/** A folder holding only one folder becomes it, so `apps/web/src` is one row. */
function squash(at: Folder): Folder {
  const [only] = at.folders.values();
  if (at.files.length === 0 && at.folders.size === 1 && only) return squash(only);
  return at;
}

function sums(at: Folder) {
  const all: ChangedFile[] = [];
  const walk = (f: Folder) => {
    all.push(...f.files);
    for (const child of f.folders.values()) walk(child);
  };
  walk(at);
  return {
    additions: all.reduce((n, file) => n + file.additions, 0),
    deletions: all.reduce((n, file) => n + file.deletions, 0),
    files: all.length,
    viewed: all.filter((file) => file.viewed).length,
  };
}

const nameIn = (path: string, parent: string) => (parent ? path.slice(parent.length + 1) : path);

/** Folders first, then files, each by name, as GitHub lists them. */
function rowsOf(at: Folder, depth: number, closed: ReadonlySet<string>): TreeRow[] {
  const folders = [...at.folders.values()]
    .map(squash)
    .toSorted((a, b) => a.path.localeCompare(b.path));
  const files = at.files.toSorted((a, b) => a.path.localeCompare(b.path));
  return [
    ...folders.flatMap((child): TreeRow[] => {
      const open = !closed.has(child.path);
      const row: TreeRow = {
        kind: "folder",
        path: child.path,
        name: nameIn(child.path, at.path),
        depth,
        open,
        ...sums(child),
      };
      return open ? [row, ...rowsOf(child, depth + 1, closed)] : [row];
    }),
    ...files.map((file): TreeRow => ({
      kind: "file",
      file,
      name: nameIn(file.path, at.path),
      depth,
    })),
  ];
}

/** The rows the viewer sees, with the folders in `closed` collapsed. */
export function treeRows(files: readonly ChangedFile[], closed: ReadonlySet<string>): TreeRow[] {
  return rowsOf(build(files), 0, closed);
}

/** The folders `path` is in, outermost first: `a/b/c.ts` is in `a` and `a/b`. */
export function foldersOf(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

/** The row's key: a folder's or file's path. */
export const rowKey = (row: TreeRow): string => (row.kind === "file" ? row.file.path : row.path);

/** The folder row that holds the row at `index`, if any: the nearest one above it, less deep. */
export function parentIndex(rows: readonly TreeRow[], index: number): number | null {
  const depth = rows[index]?.depth ?? 0;
  for (let i = index - 1; i >= 0; i--) {
    if ((rows[i]?.depth ?? 0) < depth) return i;
  }
  return null;
}
