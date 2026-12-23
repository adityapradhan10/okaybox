// The merge box at the top of the Overview: one line on where the PR stands, then its checks, open
// threads and approvals. Checks open a list under the box; Comments goes to the Timeline.
import type { CheckRun, CheckState, MergeState, PullRequest } from "@okaybox/contracts";

import { useStoreValue } from "../store.ts";
import { AvatarStack } from "../ui/Avatar.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import {
  approvalsSummary,
  checkDuration,
  checkStateLabel,
  checksSummary,
  checkTally,
  mergeStatus,
  threadsSummary,
  type StatusKind,
} from "./merge.ts";
import styles from "./MergeBox.module.css";
import { prScreen, showTab, toggleChecks } from "./tabs.ts";
import { tip } from "../ui/tip.ts";

const STATUS_ICONS: Record<StatusKind, IconName> = {
  merged: "merge",
  closed: "pullRequestClosed",
  draft: "pullRequestDraft",
  conflicts: "warning",
  blocked: "circleX",
  waiting: "clock",
  ready: "checkCircle",
};

const CHECK_ICONS: Record<CheckState, IconName> = {
  failed: "circleX",
  pending: "clock",
  passed: "checkCircle",
  skipped: "circleSlash",
};

/** Green, neutral and red, each as wide as its share of the checks. */
function CheckBar({ runs }: { runs: readonly CheckRun[] }) {
  const tally = checkTally(runs);
  const parts = [
    ["passed", tally.passed],
    ["neutral", tally.pending + tally.skipped],
    ["failed", tally.failed],
  ] as const;
  return (
    <span className={styles.bar} aria-hidden="true">
      {parts.map(([part, count]) =>
        count > 0 ? <span key={part} data-part={part} style={{ flexGrow: count }} /> : null,
      )}
    </span>
  );
}

/** Opens every check under the box. */
function ChecksCell({ runs, open }: { runs: readonly CheckRun[]; open: boolean }) {
  const summary = checksSummary(runs);
  return (
    <button
      type="button"
      className={styles.cell}
      aria-expanded={open}
      aria-controls="merge-checks"
      disabled={runs.length === 0}
      {...tip(open ? "Hide the checks" : "Show every check", "pr.toggleChecks")}
      onClick={toggleChecks}
    >
      <span className={styles.key}>Checks</span>
      <CheckBar runs={runs} />
      <span className={styles.value} data-tone={summary.tone}>
        {summary.text}
        <Icon name={open ? "chevronUp" : "chevronDown"} size={14} />
      </span>
    </button>
  );
}

/** Goes to the Timeline, where the threads and comments are. */
function CommentsCell({ merge }: { merge: MergeState }) {
  const summary = threadsSummary(merge);
  return (
    <button
      type="button"
      className={styles.cell}
      {...tip("Go to Timeline", "pr.tab.timeline")}
      onClick={() => showTab("timeline")}
    >
      <span className={styles.key}>Comments</span>
      <span className={styles.value} data-tone={summary.tone}>
        {summary.text}
        <Icon name="arrowRight" size={14} />
      </span>
    </button>
  );
}

function ApprovalsCell({ merge }: { merge: MergeState }) {
  const summary = approvalsSummary(merge);
  return (
    <div className={styles.cell}>
      <span className={styles.key}>Approvals</span>
      <span className={styles.value} data-tone={summary.tone}>
        {summary.text}
        <AvatarStack people={merge.approvedBy} />
      </span>
    </div>
  );
}

function CheckRow({ run }: { run: CheckRun }) {
  return (
    <li className={styles.check}>
      <span className={styles.icon} data-state={run.state} {...tip(checkStateLabel(run.state))}>
        <Icon name={CHECK_ICONS[run.state]} size={14} />
      </span>
      <span className={styles.name} {...tip(run.description ?? run.name)}>
        {run.name}
        <span className={styles.source}>{run.source ?? ""}</span>
      </span>
      <span className={styles.time}>{checkDuration(run)}</span>
      {run.url ? (
        <a className={styles.details} href={run.url} target="_blank" rel="noreferrer">
          Details
        </a>
      ) : (
        <span />
      )}
    </li>
  );
}

/** Every check, failing first. */
function CheckList({ runs, id }: { runs: readonly CheckRun[]; id?: string }) {
  return (
    <ul className={styles.checks} id={id} aria-label="Checks">
      {runs.map((run, i) => (
        <CheckRow key={`${run.name}:${run.source ?? ""}:${i}`} run={run} />
      ))}
    </ul>
  );
}

function Status({ pr }: { pr: PullRequest }) {
  const status = mergeStatus(pr);
  return (
    <p className={styles.status} data-tone={status.tone} role="status">
      <Icon name={STATUS_ICONS[status.kind]} />
      {status.text}
    </p>
  );
}

export function MergeBox({ pr }: { pr: PullRequest }) {
  const checksOpen = useStoreValue(prScreen, (state) => state.checksOpen);
  const { merge } = pr;
  return (
    <section className={styles.box} aria-label="Can this merge">
      <Status pr={pr} />
      <div className={styles.cells}>
        <ChecksCell runs={merge.checkRuns} open={checksOpen} />
        <CommentsCell merge={merge} />
        <ApprovalsCell merge={merge} />
      </div>
      {checksOpen ? <CheckList runs={merge.checkRuns} id="merge-checks" /> : null}
    </section>
  );
}
