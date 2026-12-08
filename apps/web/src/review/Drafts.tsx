// The drafts list under the runs: each draft's card, then the outdated ones, whose code changed
// since, and the hidden ones, in lists of their own, each shut until opened. The compare view puts
// tabs over the drafts, by who raised them.
import type { DraftComment } from "@okaybox/contracts";

import { memo } from "react";

import pr from "../pr/PullRequest.module.css";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Act, DraftCard } from "./DraftCard.tsx";
import { DraftRow, type RowState } from "./DraftRow.tsx";
import { Tabs } from "./Compare.tsx";
import {
  approvedLine,
  draftPlace,
  hiddenLine,
  hiddenWhy,
  outdatedLine,
  raisedBy,
  SEVERITY,
  severityTone,
} from "./format.ts";
import { Prose } from "./Prose.tsx";
import styles from "./Review.module.css";
import { review } from "./session.ts";
import { hiddenIn, inTab, isNew, listedIn, outdatedIn, type ReviewView } from "./view.ts";
import { tip } from "../ui/tip.ts";

interface Props extends RowState {
  draft: DraftComment;
  /** Where it points. */
  where: string;
}

function Why({ draft }: { draft: DraftComment }) {
  if (draft.hiddenBy?.kind !== "on-github") return <>{hiddenWhy(draft)}</>;
  return (
    <a className={pr.link} href={draft.hiddenBy.url} target="_blank" rel="noreferrer">
      Already on GitHub
    </a>
  );
}

const Hidden = memo(function Hidden({ draft, where, ...state }: Props) {
  const url = draft.hiddenBy?.kind === "on-github" ? draft.hiddenBy.url : undefined;
  return (
    <DraftRow id={draft.id} place="list" {...state} threadUrl={url}>
      <div className={styles.draftTop}>
        <Badge tone={draft.severity ? severityTone(draft.severity) : "neutral"}>
          {draft.severity ? SEVERITY[draft.severity] : "Yours"}
        </Badge>
        <span className={`${styles.draftTitle} ${pr.subtle}`}>
          <Prose text={draft.title} />
        </span>
      </div>
      <div className={styles.draftBar}>
        <span className={styles.place}>{where}</span>
        <span className={pr.subtle}>
          · {raisedBy(draft)} · <Why draft={draft} />
        </span>
        <span className={styles.actions}>
          <Act draft={draft} act={review.restore} id="drafts.restore" text="Restore" />
        </span>
      </div>
    </DraftRow>
  );
});

const rowState = (view: ReviewView, draft: DraftComment) => ({
  where: draftPlace(draft, view.headSha),
  current: view.current === draft.id,
  focus: view.focus?.id === draft.id ? view.focus : null,
});

function Rows({ view }: { view: ReviewView }) {
  const rows = inTab(view);
  if (rows.length === 0) return <p className={styles.hint}>No drafts here.</p>;
  return (
    <div className={`${pr.card} ${styles.drafts}`} role="list" aria-label="Drafts">
      {rows.map((draft) => (
        <DraftCard
          key={draft.id}
          place="list"
          draft={draft}
          fresh={isNew(view, draft)}
          edit={view.edits.get(draft.id)}
          wording={view.tab === null ? null : view.wording.has(draft.id)}
          {...rowState(view, draft)}
        />
      ))}
    </div>
  );
}

function List({ view }: { view: ReviewView }) {
  if (listedIn(view).length === 0 && view.tab === null) {
    const done = view.runs.some((run) => run.status === "done");
    return done ? <p className={styles.hint}>No drafts to decide on.</p> : null;
  }
  return (
    <>
      {view.tab === null ? null : <Tabs view={view} />}
      <Rows view={view} />
      <p className={styles.hint}>{approvedLine(view)} Nothing is posted until you do.</p>
    </>
  );
}

function OutdatedList({ view }: { view: ReviewView }) {
  const outdated = outdatedIn(view);
  if (outdated.length === 0) return null;
  return (
    <>
      <p className={styles.hint}>
        {outdatedLine(outdated.length)} ·{" "}
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={view.outdatedShown}
          {...tip(view.outdatedShown ? "Hide" : "Show", "drafts.toggleOutdated")}
          onClick={review.toggleOutdated}
        >
          {view.outdatedShown ? "Hide" : "Show"}
        </Button>
      </p>
      {view.outdatedShown ? (
        <div className={`${pr.card} ${styles.drafts}`} role="list" aria-label="Outdated drafts">
          {outdated.map((draft) => (
            <DraftCard
              key={draft.id}
              place="list"
              draft={draft}
              fresh={false}
              edit={view.edits.get(draft.id)}
              {...rowState(view, draft)}
            />
          ))}
        </div>
      ) : null}
    </>
  );
}

function HiddenList({ view }: { view: ReviewView }) {
  const hidden = hiddenIn(view);
  if (hidden.length === 0) return null;
  return (
    <>
      <p className={styles.hint}>
        {hiddenLine(hidden)} ·{" "}
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={view.hiddenShown}
          {...tip(view.hiddenShown ? "Hide" : "Show", "drafts.toggleHidden")}
          onClick={review.toggleHidden}
        >
          {view.hiddenShown ? "Hide" : "Show"}
        </Button>
      </p>
      {view.hiddenShown ? (
        <div className={`${pr.card} ${styles.hidden}`} role="list" aria-label="Hidden drafts">
          {hidden.map((draft) => (
            <Hidden key={draft.id} draft={draft} {...rowState(view, draft)} />
          ))}
        </div>
      ) : null}
    </>
  );
}

export function Drafts({ view }: { view: ReviewView }) {
  return (
    <>
      <List view={view} />
      <OutdatedList view={view} />
      <HiddenList view={view} />
    </>
  );
}
