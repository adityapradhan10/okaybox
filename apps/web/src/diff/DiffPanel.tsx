// The side panel with the open PR's diff: which file you're on, the diff itself,
// and its loading and error states.
import type { ChangedFile, PullRequest, PullRequestDiff } from "@okaybox/contracts";

import { useEffect, useMemo, useState } from "react";

import { Problem } from "../pr/Problem.tsx";
import { commentHere } from "../review/diffDrafts.ts";
import { pullRequests } from "../pr/session.ts";
import { useComposerAt, useDrafts } from "../review/session.ts";
import { notesIn } from "../review/notes.ts";
import { Button } from "../ui/Button.tsx";
import { useFocusBack } from "../useFocusBack.ts";
import styles from "./Diff.module.css";
import type { DiffPanelView } from "./diffModel.ts";
import type * as DiffViewModule from "./DiffView.tsx";
import { Footer } from "./Footer.tsx";
import { rowsOf, sameLayout } from "./rows.ts";
import { diffPanel, useDiffPanel } from "./session.ts";
import { useStoreValue } from "../store.ts";
import { tip } from "../ui/tip.ts";

type View = typeof DiffViewModule.default;

let DiffView: View | null = null;

async function loadDiffView(): Promise<View> {
  DiffView ??= (await import("./DiffView.tsx")).default;
  return DiffView;
}

/** The renderer, or null until it's loaded. Not `lazy`: React holds a fallback for 300 ms. */
function useDiffView(): View | null {
  const [view, setView] = useState<View | null>(() => DiffView);
  useEffect(() => void loadDiffView().then((loaded) => setView(() => loaded)), []);
  return view;
}

/** Loads the renderer and starts its workers once a PR is open, off the app's start-up path. */
export function useWarmDiffView() {
  useEffect(() => void loadDiffView(), []);
}

/** Marks the diff's file viewed on GitHub, or unmarks it. */
function ViewedToggle({ file }: { file: ChangedFile | undefined }) {
  if (!file) return null;
  return (
    <Button
      variant="ghost"
      icon={file.viewed ? "check" : undefined}
      aria-pressed={file.viewed}
      {...tip(file.viewed ? "Unmark viewed" : "Mark viewed", "diff.toggleViewed")}
      onClick={() => void pullRequests.toggleViewed(file.path)}
    >
      {file.viewed ? "Viewed" : "Mark viewed"}
    </Button>
  );
}

/** Starts a comment where `c` would. Disabled where it can't: a file whose lines don't show. */
function CommentButton() {
  const can = useStoreValue(diffPanel.store, diffPanel.canComment);
  return (
    <Button
      variant="ghost"
      disabled={!can}
      {...tip("Comment", "diff.comment")}
      onClick={commentHere}
    >
      Comment
    </Button>
  );
}

function Bar({ pr, path }: { pr: PullRequest; path: string | null }) {
  const at = pr.files.findIndex((file) => file.path === path);
  return (
    <div className={styles.bar}>
      <span className={styles.path} {...tip(path ?? undefined)}>
        {path}
      </span>
      <span className={styles.count}>
        {at + 1} of {pr.files.length}
      </span>
      <CommentButton />
      <ViewedToggle file={pr.files[at]} />
      <Button variant="ghost" {...tip("Close the diff", "diff.close")} onClick={diffPanel.close}>
        Close
      </Button>
    </div>
  );
}

interface Props {
  pr: PullRequest;
  view: DiffPanelView;
  now: number;
}

const Loading = () => (
  <p className={styles.notice} role="status">
    Loading the diff…
  </p>
);

/**
 * The PR's files as the diff lays them out. A viewed mark changes the files but not the layout,
 * so it keeps the diff from rebuilding every file.
 */
function useLayout(files: ChangedFile[]): ChangedFile[] {
  const [kept, setKept] = useState(files);
  const changed = kept !== files && !sameLayout(kept, files);
  if (changed) setKept(files);
  return changed ? files : kept;
}

/** The drafts and the comment being written, on the diff's head. */
function useNotes(headSha: string) {
  const drafts = useDrafts();
  const composer = useComposerAt(headSha);
  return useMemo(() => notesIn(drafts, composer, headSha), [drafts, composer, headSha]);
}

function Loaded({ pr, view, now, diff }: Props & { diff: PullRequestDiff }) {
  const View = useDiffView();
  const files = useLayout(pr.files);
  const rows = useMemo(() => rowsOf(files, diff), [files, diff]);
  const notes = useNotes(diff.headSha);
  if (!View) return <Loading />;
  return (
    <View
      diff={diff}
      rows={rows}
      threads={pr.threads}
      notes={notes}
      expanded={view.expanded}
      at={view}
      picked={view.picked}
      target={view.target}
      now={now}
      onScrolledTo={diffPanel.scrolledTo}
      onPicked={diffPanel.pick}
    />
  );
}

function Cut({ pr }: { pr: PullRequest }) {
  if (pr.files.length >= pr.changedFiles) return null;
  return (
    <p className={styles.notice}>
      GitHub lists only the first {pr.files.length} of {pr.changedFiles} files.
    </p>
  );
}

export function DiffPanel({ pr, now }: Omit<Props, "view">) {
  const view = useDiffPanel();
  useFocusBack();
  return (
    <aside className={styles.panel} aria-label="Diff">
      <Bar pr={pr} path={view.path} />
      <Cut pr={pr} />
      {view.error ? (
        <div className={styles.problem}>
          <Problem error={view.error} />
        </div>
      ) : null}
      {view.diff ? <Loaded pr={pr} view={view} now={now} diff={view.diff} /> : null}
      {view.loading && !view.diff ? <Loading /> : null}
      <Footer />
    </aside>
  );
}
