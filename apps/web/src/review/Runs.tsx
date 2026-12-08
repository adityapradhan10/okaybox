// A row per reviewer that ran or is running: what it's doing, what it added, or what went wrong and
// the way out.
import type { ReviewFailure, ReviewRun } from "@okaybox/contracts";

import { reloadPullRequest } from "../diff/session.ts";
import pr from "../pr/PullRequest.module.css";
import { Button } from "../ui/Button.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { useNow } from "../useNow.ts";
import { detailsLabel, FAILED, KEPT, runTime, SKIPPED, summaryLine } from "./format.ts";
import { Prose } from "./Prose.tsx";
import styles from "./Review.module.css";
import { review } from "./session.ts";
import { detailsOf, wayOutOf, type ReviewView } from "./view.ts";
import { tip } from "../ui/tip.ts";

const GLYPH: Record<ReviewRun["status"], IconName> = {
  running: "spinner",
  done: "check",
  failed: "x",
  stopped: "stop",
};

function Glyph({ status }: { status: ReviewRun["status"] }) {
  return (
    <span className={styles.runGlyph} aria-hidden="true">
      <Icon name={GLYPH[status]} />
    </span>
  );
}

function Clock({ run }: { run: ReviewRun }) {
  return <span className={styles.time}>{runTime(run, useNow(1000))}</span>;
}

function Stop({ run, stopping }: { run: ReviewRun; stopping: boolean }) {
  return (
    <>
      <Clock run={run} />
      <Button
        size="sm"
        disabled={stopping}
        aria-label={`Stop ${run.label}`}
        onClick={() => void review.stop(run.id)}
      >
        {stopping ? "Stopping" : "Stop"}
      </Button>
    </>
  );
}

function RunAgain() {
  return (
    <Button
      size="sm"
      {...tip("Run again", "reviewers.pick")}
      onClick={() => void review.openPicker()}
    >
      Run again
    </Button>
  );
}

function Reload() {
  return (
    <Button size="sm" {...tip("Reload", "pr.reload")} onClick={() => void reloadPullRequest()}>
      Reload
    </Button>
  );
}

/** The one way out of a run that added nothing. */
function WayOut({ run }: { run: ReviewRun }) {
  const way = wayOutOf(run);
  if (!way) return null;
  return way === "reload" ? <Reload /> : <RunAgain />;
}

function Failed({ failure }: { failure: ReviewFailure }) {
  const { title, fix } = FAILED[failure.kind];
  return (
    <>
      <span className={pr.strong}>{title}.</span> <Prose text={failure.message} /> {fix} {KEPT}
    </>
  );
}

function Said({ run, shown }: { run: ReviewRun; shown: string | null }) {
  if (run.status === "running") return <>{run.activity ?? "Working"}</>;
  if (run.status === "stopped") {
    return (
      <>
        Stopped after {runTime(run, run.startedAt)}. {KEPT}
      </>
    );
  }
  return run.failure ? <Failed failure={run.failure} /> : <>{summaryLine(run, shown)}</>;
}

/** Opens the list of files it didn't review, or what its CLI printed. */
function DetailsToggle({ run, open }: { run: ReviewRun; open: boolean }) {
  const label = detailsLabel(run, open);
  if (!label) return null;
  return (
    <>
      {run.status === "done" ? ", " : " "}
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        onClick={() => review.toggleDetails(run.id)}
      >
        {label}
      </Button>
    </>
  );
}

function Details({ run }: { run: ReviewRun }) {
  if (detailsOf(run) === "output") {
    return (
      <pre className={styles.output} tabIndex={0}>
        {run.failure?.output}
      </pre>
    );
  }
  return (
    <ul className={styles.skipped} aria-label="Files not reviewed" tabIndex={0}>
      {run.coverage.skipped.map((file) => (
        <li key={file.path}>
          <span className={pr.path} {...tip(file.path)}>
            {file.path}
          </span>
          <span className={pr.subtle}>{SKIPPED[file.reason]}</span>
        </li>
      ))}
    </ul>
  );
}

function RunActions({ run, stopping }: { run: ReviewRun; stopping: boolean }) {
  return (
    <span className={styles.actions}>
      {run.status === "running" ? <Stop run={run} stopping={stopping} /> : <WayOut run={run} />}
    </span>
  );
}

function Run({ run, view }: { run: ReviewRun; view: ReviewView }) {
  const open = view.details.has(run.id);
  return (
    <div className={styles.run} data-status={run.status}>
      <Glyph status={run.status} />
      <span className={styles.name}>{run.label}</span>
      <div className={styles.said}>
        <Said run={run} shown={view.headSha} />
        <DetailsToggle run={run} open={open} />
      </div>
      <RunActions run={run} stopping={view.stopping.has(run.id)} />
      {open ? <Details run={run} /> : null}
    </div>
  );
}

export function Runs({ view }: { view: ReviewView }) {
  if (view.runs.length === 0) return null;
  const running = view.runs.some((run) => run.status === "running");
  return (
    <>
      <div className={pr.card}>
        {view.runs.map((run) => (
          <Run key={run.reviewer} run={run} view={view} />
        ))}
      </div>
      {running ? (
        <p className={styles.hint}>
          You can keep reading or leave this PR. Drafts appear as each reviewer finishes.
        </p>
      ) : null}
    </>
  );
}
