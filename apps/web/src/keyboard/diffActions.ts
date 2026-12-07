// The diff panel's actions, part of the registry. Listed before the PR's, so `o`
// and Esc act on the thread, file or panel first.
import { kindAt } from "../diff/rows.ts";
import { diffPanel, openFileOnGitHub } from "../diff/session.ts";
import { pullRequests } from "../pr/session.ts";
import { prScreen, showTab } from "../pr/tabs.ts";
import { commentHere } from "../review/diffDrafts.ts";
import type { Action } from "./dispatch.ts";

const currentKind = () => {
  const { path, diff } = diffPanel.store.get();
  return kindAt(pullRequests.store.get().pr?.files ?? [], diff, path);
};

const withPath = (run: (path: string) => unknown) => () => {
  const { path } = diffPanel.store.get();
  if (path !== null) run(path);
};

/** The GitHub page of the thread that has focus. */
function openFocusedThread() {
  const thread = document.activeElement?.closest<HTMLElement>("[data-scope=thread]");
  if (thread?.dataset.url) window.open(thread.dataset.url, "_blank");
}

/** The file `m` marks: the one focused in the Files list, else the one the diff is on. */
function viewedTarget(): string | null {
  const row = document.activeElement?.closest<HTMLElement>("[data-part=files] [data-path]");
  if (row?.dataset.path) return row.dataset.path;
  const { open, path } = diffPanel.store.get();
  return open ? path : null;
}

const focus = (selector: string) => document.querySelector<HTMLElement>(selector)?.focus();

/**
 * Focus goes to the diff's file in the Files list, or from the list back to the diff. From another
 * tab, it goes to Files first, and focuses the row once the tab has drawn it.
 */
function toggleFilesFocus() {
  if (document.activeElement?.closest("[data-part=files]")) return focus("[data-part=diff]");
  const row = "[data-part=files] [aria-current=true]";
  if (prScreen.get().tab === "files") return focus(row);
  showTab("files");
  requestAnimationFrame(() => focus(row));
}

const moves = (
  [
    ["diff.nextHunk", "Next hunk", "j", "hunk", 1],
    ["diff.previousHunk", "Previous hunk", "k", "hunk", -1],
    ["diff.nextFile", "Next file", "n", "file", 1],
    ["diff.previousFile", "Previous file", "p", "file", -1],
  ] as const
).map(([id, title, key, unit, step]): Action => ({
  id,
  title,
  scope: "diff",
  keys: [key],
  when: () => diffPanel.canMove(unit, step),
  run: () => diffPanel.move(unit, step),
}));

export const diffActions: readonly Action[] = [
  ...moves,
  {
    id: "diff.comment",
    title: "Comment on the current line, or the lines you picked",
    scope: "diff",
    keys: ["c"],
    when: diffPanel.canComment,
    run: commentHere,
  },
  {
    id: "diff.focusFiles",
    title: "Focus the file tree, or go back to the diff",
    scope: "diff",
    keys: ["t"],
    run: toggleFilesFocus,
  },
  {
    id: "thread.openOnGitHub",
    title: "Open the thread on GitHub",
    scope: "thread",
    keys: ["o"],
    run: openFocusedThread,
  },
  {
    id: "diff.openFileOnGitHub",
    title: "Open the file on GitHub, when its lines can't show",
    scope: "diff",
    keys: ["o"],
    when: () => ["too-large", "no-lines"].includes(currentKind() ?? ""),
    run: withPath(openFileOnGitHub),
  },
  {
    id: "diff.toggleFile",
    title: "Expand or collapse a large file",
    scope: "diff",
    keys: ["Enter"],
    when: () => currentKind() === "large",
    run: withPath(diffPanel.toggle),
  },
  {
    // In the PR's scope, so it works in the Files list with the diff closed too.
    id: "diff.toggleViewed",
    title: "Mark the file viewed, or unmark it",
    scope: "pr",
    keys: ["m"],
    when: () => viewedTarget() !== null,
    run: () => {
      const path = viewedTarget();
      if (path !== null) void pullRequests.toggleViewed(path);
    },
  },
  {
    id: "diff.close",
    title: "Close the diff",
    scope: "diff",
    keys: ["Escape"],
    run: diffPanel.close,
  },
  {
    id: "diff.open",
    title: "Open the diff",
    scope: "pr",
    keys: ["Enter"],
    when: () => !diffPanel.store.get().open && (pullRequests.store.get().pr?.files.length ?? 0) > 0,
    run: () => diffPanel.open(),
  },
];
