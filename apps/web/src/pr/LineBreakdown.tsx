// The header's size, "35 files +504 −105". Hovering or focusing it, or `L`, shows the changed lines
// by kind of file: code, tests, docs, config and generated files.
import type { ChangedFile } from "@okaybox/contracts";
import { lineBreakdown, type FileKind } from "@okaybox/shared";

import { useEffect, useMemo } from "react";

import { useStoreValue } from "../store.ts";
import { Icon } from "../ui/Icon.tsx";
import { PeekPopover } from "../ui/Popover.tsx";
import styles from "./LineBreakdown.module.css";
import { prScreen, showLines } from "./tabs.ts";

const KINDS: Record<FileKind, string> = {
  code: "Code",
  tests: "Tests",
  docs: "Docs",
  config: "Config",
  generated: "Generated",
};

const number = (n: number) => n.toLocaleString("en-US");

interface Size {
  changedFiles: number;
  additions: number;
  deletions: number;
}

function Counts({ changedFiles, additions, deletions }: Size) {
  return (
    <>
      <Icon name="fileDiff" size={14} />
      <span>{changedFiles === 1 ? "1 file" : `${number(changedFiles)} files`}</span>
      <span className={styles.add}>+{number(additions)}</span>
      <span className={styles.del}>−{number(deletions)}</span>
    </>
  );
}

function Row({
  label,
  additions,
  deletions,
}: {
  label: string;
  additions: number;
  deletions: number;
}) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td className={styles.add}>+{number(additions)}</td>
      <td className={styles.del}>−{number(deletions)}</td>
    </tr>
  );
}

/** The changed lines by kind of file, with their total: in the header's popover and the Summary. */
export function LineTable({
  files,
  changedFiles,
}: {
  files: readonly ChangedFile[];
  changedFiles: number;
}) {
  const { rows, total } = useMemo(() => lineBreakdown(files), [files]);
  return (
    <>
      <table className={styles.table} aria-label="Lines changed by kind of file">
        <tbody>
          {rows.map((row) => (
            <Row key={row.kind} label={KINDS[row.kind]} {...row} />
          ))}
        </tbody>
        <tfoot>
          <Row label="Total" {...total} />
        </tfoot>
      </table>
      {files.length < changedFiles ? (
        <p className={styles.note}>
          Counts the {number(files.length)} files GitHub lists of {number(changedFiles)}.
        </p>
      ) : null}
    </>
  );
}

interface Props extends Size {
  /** The PR's files, once its detail is here; until then the size shows without a breakdown. */
  files: ChangedFile[] | null;
  /** The PR on screen, so the breakdown closes when another one opens. */
  prKey: string;
}

export function LineBreakdown({ files, prKey, ...size }: Props) {
  const open = useStoreValue(prScreen, (state) => state.linesOpen);
  useEffect(() => () => showLines(false), [prKey]);
  if (!files) {
    return (
      <span className={styles.size}>
        <Counts {...size} />
      </span>
    );
  }
  return (
    <PeekPopover
      title="Lines changed"
      side="bottom"
      align="end"
      open={open}
      onOpenChange={showLines}
      trigger={
        // No tooltip: it would cover the breakdown. Its key is in the palette and the `?` sheet.
        <button type="button" className={styles.size}>
          <Counts {...size} />
        </button>
      }
    >
      <LineTable files={files} changedFiles={size.changedFiles} />
    </PeekPopover>
  );
}
