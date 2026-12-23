// The Files tab's tree: folders that collapse, and each changed file with its viewed mark and
// counts, opening the diff. Arrows move between rows; Right and Left expand and collapse a folder,
// or go to its first file and back to it; Enter opens a file or flips a folder. The diff's own keys
// (`m`, `j`/`k`, `g f`) work as they did on the list.
import type { ChangedFile } from "@okaybox/contracts";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import type { KeyboardEvent } from "react";

import { diffPanel } from "../diff/session.ts";
import { useStore } from "../store.ts";
import { Icon } from "../ui/Icon.tsx";
import { tip } from "../ui/tip.ts";
import { fileNotes } from "./format.ts";
import { foldersOf, parentIndex, treeRows, type TreeRow } from "./fileTree.ts";
import styles from "./PullRequest.module.css";
import { pullRequests } from "./session.ts";
import { closedFolders, fileTree, setFolders } from "./tabs.ts";

/** A row moves right by one step per folder it is in. */
const indent = (depth: number): CSSProperties => ({
  paddingLeft: `calc(${depth} * var(--space-4))`,
});

function Counts({ additions, deletions }: { additions: number; deletions: number }) {
  return (
    <span className={`${styles.right} ${styles.mono}`}>
      <span className={styles.add}>+{additions}</span>{" "}
      <span className={styles.del}>−{deletions}</span>
    </span>
  );
}

interface FileProps {
  file: ChangedFile;
  name: string;
  depth: number;
  index: number;
  /** The diff is on it now. */
  selected: boolean;
  drafts: number;
}

/** Memoized: scrolling the diff moves the selection. */
const FileRow = memo(function FileRow({ file, name, depth, index, selected, drafts }: FileProps) {
  const row = useRef<HTMLDivElement>(null);
  // Before the diff draws the file, or the browser would lay that out twice.
  useLayoutEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const label = file.viewed ? "Viewed · unmark" : "Mark viewed";
  return (
    <div
      ref={row}
      className={styles.file}
      style={indent(depth)}
      data-viewed={file.viewed}
      data-current={selected}
      data-path={file.path}
      data-row={index}
    >
      <button
        type="button"
        className={styles.viewed}
        aria-pressed={file.viewed}
        aria-label={`Viewed: ${file.path}`}
        {...tip(label, "diff.toggleViewed")}
        onClick={() => void pullRequests.toggleViewed(file.path)}
      >
        <span className={styles.glyph}>
          <Icon name={file.viewed ? "check" : "circle"} />
        </span>
      </button>
      <button
        type="button"
        className={styles.open}
        aria-current={selected}
        data-main
        onClick={() => diffPanel.open(file.path)}
      >
        <span className={styles.path} {...tip(file.path)}>
          {name}
        </span>
        <span className={`${styles.right} ${styles.subtle}`}>{fileNotes(file, drafts)}</span>
        <Counts {...file} />
      </button>
    </div>
  );
});

function FolderRow({
  row,
  index,
  onToggle,
}: {
  row: Extract<TreeRow, { kind: "folder" }>;
  index: number;
  onToggle(path: string, open: boolean): void;
}) {
  return (
    <div className={styles.file} style={indent(row.depth)} data-folder={row.path} data-row={index}>
      <button
        type="button"
        className={styles.open}
        aria-expanded={row.open}
        data-main
        {...tip(row.path)}
        onClick={() => onToggle(row.path, !row.open)}
      >
        <span className={styles.folderName}>
          <Icon name={row.open ? "chevronDown" : "chevronRight"} size={14} />
          <Icon name="folder" size={14} />
          <span className={styles.path}>{row.name}</span>
        </span>
        <span className={`${styles.right} ${styles.subtle}`}>
          {row.viewed} of {row.files} viewed
        </span>
        <Counts {...row} />
      </button>
    </div>
  );
}

const focusRow = (tree: HTMLElement, index: number) =>
  tree.querySelector<HTMLElement>(`[data-row="${index}"] [data-main]`)?.focus();

interface TreeKey {
  rows: readonly TreeRow[];
  /** The row with focus. */
  index: number;
  go(index: number): void;
  toggle(path: string, open: boolean): void;
}

/** What a key does on the row with focus; false when the key isn't the tree's. */
function onTreeKey(key: string, { rows, index, go, toggle }: TreeKey): boolean {
  const row = rows[index];
  if (!row) return false;
  const folder = row.kind === "folder" ? row : null;
  const moves: Record<string, () => void> = {
    ArrowDown: () => go(Math.min(index + 1, rows.length - 1)),
    ArrowUp: () => go(Math.max(index - 1, 0)),
    Home: () => go(0),
    End: () => go(rows.length - 1),
    ArrowRight: () => {
      if (folder && !folder.open) toggle(folder.path, true);
      else if (folder) go(index + 1);
    },
    ArrowLeft: () => {
      if (folder?.open) toggle(folder.path, false);
      else go(parentIndex(rows, index) ?? index);
    },
    Enter: () => {
      if (folder) toggle(folder.path, !folder.open);
      else if (row.kind === "file") diffPanel.open(row.file.path);
    },
  };
  const move = moves[key];
  move?.();
  return move !== undefined;
}

/** The row a plain key went to; null with a modifier held, which is the app's. */
function rowOf(event: KeyboardEvent): HTMLElement | null {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  return (event.target as Element).closest<HTMLElement>("[data-row]");
}

interface Props {
  prUrl: string;
  files: readonly ChangedFile[];
  /** The file the diff is on. */
  path: string | null;
  drafts: ReadonlyMap<string, number>;
}

export function FileTree({ prUrl, files, path, drafts }: Props) {
  const closed = closedFolders(prUrl, useStore(fileTree));
  const rows = useMemo(() => treeRows(files, closed), [files, closed]);
  const tree = useRef<HTMLDivElement>(null);
  const toggle = (folder: string, open: boolean) => setFolders(prUrl, [folder], !open);
  // The diff's file is always in view: its folders open when the diff moves to it.
  useEffect(() => {
    if (path) setFolders(prUrl, foldersOf(path), false);
  }, [prUrl, path]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = rowOf(event);
    const el = tree.current;
    if (!at || !el) return;
    const go = (index: number) => focusRow(el, index);
    if (!onTreeKey(event.key, { rows, index: Number(at.dataset.row), go, toggle })) return;
    // The tree's key, not the app's: Enter here opens this file, not the diff's.
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div ref={tree} className={styles.card} data-part="files" onKeyDown={onKeyDown}>
      {rows.map((row, i) =>
        row.kind === "folder" ? (
          <FolderRow key={row.path} row={row} index={i} onToggle={toggle} />
        ) : (
          <FileRow
            key={row.file.path}
            file={row.file}
            name={row.name}
            depth={row.depth}
            index={i}
            selected={row.file.path === path}
            drafts={drafts.get(row.file.path) ?? 0}
          />
        ),
      )}
    </div>
  );
}
