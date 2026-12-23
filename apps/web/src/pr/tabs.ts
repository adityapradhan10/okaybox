// Which of the PR screen's tabs shows, whether the merge box's list of checks is open, and whether
// the header's line breakdown shows, and the Files tree's collapsed folders. The tab stays as the
// viewer left it from one PR to the next, for the session.
import { createStore } from "../store.ts";

export type PrTab = "overview" | "timeline" | "commits" | "files";

export const PR_TABS: readonly { value: PrTab; label: string; key: string }[] = [
  { value: "overview", label: "Overview", key: "g o" },
  { value: "timeline", label: "Timeline", key: "g t" },
  { value: "commits", label: "Commits", key: "g m" },
  { value: "files", label: "Files", key: "g f" },
];

export interface PrScreenState {
  tab: PrTab;
  /** The merge box's list of every check. */
  checksOpen: boolean;
  /** The header's lines changed by kind of file. */
  linesOpen: boolean;
}

export const prScreen = createStore<PrScreenState>({
  tab: "overview",
  checksOpen: false,
  linesOpen: false,
});

export const showLines = (linesOpen: boolean): void =>
  prScreen.set({ ...prScreen.get(), linesOpen });

export const showTab = (tab: PrTab): void => prScreen.set({ ...prScreen.get(), tab });

/** Opens or closes the merge box's list of checks, going to the Overview to show it. */
export function toggleChecks(): void {
  const state = prScreen.get();
  const opening = state.tab !== "overview" || !state.checksOpen;
  prScreen.set({ ...state, tab: "overview", checksOpen: opening });
}

/** The Files tree's collapsed folders, for one PR at a time. */
export const fileTree = createStore<{ pr: string | null; closed: ReadonlySet<string> }>({
  pr: null,
  closed: new Set(),
});

const NONE: ReadonlySet<string> = new Set();

/** The collapsed folders of the PR at `pr`; none for a PR the tree hasn't shown yet. */
export const closedFolders = (pr: string, state = fileTree.get()): ReadonlySet<string> =>
  state.pr === pr ? state.closed : NONE;

/** Collapses or expands folders of the PR at `pr`. */
export function setFolders(pr: string, paths: readonly string[], closed: boolean): void {
  const next = new Set(closedFolders(pr));
  for (const path of paths) {
    if (closed) next.add(path);
    else next.delete(path);
  }
  fileTree.set({ pr, closed: next });
}
