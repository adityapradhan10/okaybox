// The line above each file in the diff: its path and size, and for a file whose
// lines don't show, why not and what to do about it.
import { Button } from "../ui/Button.tsx";
import styles from "./Diff.module.css";
import type { DiffRow } from "./rows.ts";
import { diffPanel, openFileOnGitHub } from "./session.ts";
import { tip } from "../ui/tip.ts";

function Note({ row, expanded }: { row: DiffRow; expanded: boolean }) {
  const { path, additions, deletions } = row.file;
  if (row.kind === "lines") return null;
  if (row.kind === "large") {
    const label = expanded ? "Collapse" : `${additions + deletions} changed lines · Show`;
    return (
      <Button
        variant="ghost"
        aria-expanded={expanded}
        {...tip("Show or hide the lines", "diff.toggleFile")}
        onClick={() => diffPanel.toggle(path)}
      >
        {label}
      </Button>
    );
  }
  return (
    <Button
      variant="ghost"
      {...tip("Open on GitHub", "diff.openFileOnGitHub")}
      onClick={() => void openFileOnGitHub(path)}
    >
      {row.kind === "too-large" ? "Too large to show" : "No lines to show"} · Open on GitHub
    </Button>
  );
}

export function FileHeader({ row, expanded }: { row: DiffRow; expanded: boolean }) {
  const { file, patch } = row;
  const from = patch?.previousPath;
  const name = from ? `${from} → ${file.path}` : file.path;
  return (
    <div className={styles.fileHeader}>
      <span className={styles.path} {...tip(name)}>
        {name}
      </span>
      <Note row={row} expanded={expanded} />
      <span className={styles.size}>
        <span className={styles.add}>+{file.additions}</span>{" "}
        <span className={styles.del}>−{file.deletions}</span>
      </span>
    </div>
  );
}
