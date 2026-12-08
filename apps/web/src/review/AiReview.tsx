// The PR screen's AI review section: run reviewers, watch them, and decide on their drafts. Drafts
// stay on this machine.
import { useStoreValue } from "../store.ts";
import { openPostSheet } from "../post/session.ts";
import pr from "../pr/PullRequest.module.css";
import { Button } from "../ui/Button.tsx";
import { Drafts } from "./Drafts.tsx";
import { sectionStatus } from "./format.ts";
import { Picker } from "./Picker.tsx";
import styles from "./Review.module.css";
import { Runs } from "./Runs.tsx";
import { review, useReviewView } from "./session.ts";
import { listedIn, runningIn, whyNotCompare, type ReviewView } from "./view.ts";
import { tip } from "../ui/tip.ts";

function StopAll() {
  return (
    <Button
      variant="ghost"
      {...tip("Stop all", "reviewers.stopAll")}
      onClick={() => void review.stopAll()}
    >
      Stop all
    </Button>
  );
}

/** Switches the drafts list to the compare view's tabs, and back; off, saying why, with one reviewer. */
function Compare({ view }: { view: ReviewView }) {
  if (view.tab === null && listedIn(view).length === 0) return null;
  const why = view.tab === null ? whyNotCompare(view) : null;
  return (
    <Button
      variant="ghost"
      aria-pressed={view.tab !== null}
      aria-disabled={why !== null}
      {...tip("Compare", "compare.toggle", why)}
      onClick={review.toggleCompare}
    >
      Compare
    </Button>
  );
}

function RunReviewers({ view }: { view: ReviewView }) {
  const open = view.picker !== null;
  return (
    <span className={styles.anchor} data-part="picker">
      <Button
        aria-haspopup="dialog"
        aria-expanded={open}
        {...tip("Run reviewers", "reviewers.pick")}
        onClick={() => (open ? review.closePicker() : void review.openPicker())}
      >
        {view.runs.some((run) => run.status !== "running") ? "Run again" : "Run reviewers"}
      </Button>
      {open ? <Picker view={view} /> : null}
    </span>
  );
}

function PostReview() {
  return (
    <Button
      variant="ghost"
      {...tip("Post a review", "post.comment")}
      onClick={() => openPostSheet("COMMENT")}
    >
      Post
    </Button>
  );
}

/** Before the first run: what running does. */
function Intro({ view }: { view: ReviewView }) {
  if (view.runs.length > 0 || view.drafts?.length !== 0) return null;
  return (
    <p className={`${pr.card} ${styles.intro}`}>
      Reviewers read a separate, read-only copy of this PR. Findings become drafts; nothing is
      posted until you do.
    </p>
  );
}

/** The picker shows it instead while it's open. */
function Failure() {
  const error = useStoreValue(review.store, (view) => (view.picker ? null : view.error));
  if (!error) return null;
  return (
    <p className={pr.viewedError} role="alert">
      {error}
    </p>
  );
}

export function AiReview({ now }: { now: number }) {
  const view = useReviewView();
  return (
    <section className={pr.section}>
      <div className={styles.top}>
        <h2 className={pr.heading}>
          AI review <span role="status">{sectionStatus(view, now)}</span>
        </h2>
        <span className={styles.actions}>
          {runningIn(view).length > 0 ? <StopAll /> : null}
          <Compare view={view} />
          <PostReview />
          <RunReviewers view={view} />
        </span>
      </div>
      <Failure />
      <Intro view={view} />
      <Runs view={view} />
      <Drafts view={view} />
    </section>
  );
}
