// The Files tab: every changed file in a tree of folders, with its viewed mark, opening the diff.
import type { PullRequest } from "@okaybox/contracts";

import { useMemo } from "react";

import { diffPanel, useDiffOpen, useDiffPath } from "../diff/session.ts";
import { useDrafts } from "../review/session.ts";
import { countsByPath } from "../review/view.ts";
import { Button } from "../ui/Button.tsx";
import { FileTree } from "./FileTree.tsx";
import { viewedCount } from "./format.ts";
import styles from "./PullRequest.module.css";
import { tip } from "../ui/tip.ts";

function OpenDiff() {
  return (
    <Button
      variant="ghost"
      className={styles.headingAction}
      {...tip("Open the diff", "diff.open")}
      onClick={() => diffPanel.open()}
    >
      Open the diff
    </Button>
  );
}

/** Why the last viewed mark didn't reach GitHub. */
function ViewedError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className={styles.viewedError} role="alert">
      {error}
    </p>
  );
}

export function Files({ pr, viewedError }: { pr: PullRequest; viewedError: string | null }) {
  const { files } = pr;
  const open = useDiffOpen();
  const path = useDiffPath();
  const drafts = useDrafts();
  const counts = useMemo(() => countsByPath(drafts), [drafts]);
  const cut = files.length < pr.changedFiles ? ` GitHub lists the first ${files.length}.` : "";
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>
        Files
        <span>
          {viewedCount(files)} of {pr.changedFiles} viewed.{cut}
        </span>
        {open || files.length === 0 ? null : <OpenDiff />}
      </h2>
      <ViewedError error={viewedError} />
      <FileTree prUrl={pr.url} files={files} path={path} drafts={counts} />
    </section>
  );
}
