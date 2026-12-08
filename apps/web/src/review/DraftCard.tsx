// A draft the viewer can decide on, with its severity, text and place and the buttons to edit,
// approve or discard it. The drafts list and the diff both show it.
import type { DraftComment } from "@okaybox/contracts";
import { draftText } from "@okaybox/shared";

import { memo } from "react";

import pr from "../pr/PullRequest.module.css";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Credit, Wording, WordingButton } from "./Compare.tsx";
import { DraftRow, type RowState } from "./DraftRow.tsx";
import { Editor } from "./Editor.tsx";
import { canShowInDiff, showInDiff } from "./diffDrafts.ts";
import { SEVERITY, severityTone } from "./format.ts";
import { DraftBody, Prose } from "./Prose.tsx";
import styles from "./Review.module.css";
import { review } from "./session.ts";
import { isOutdated, type Place } from "./view.ts";
import { tip } from "../ui/tip.ts";

export function Act({ draft, act, id, text }: { draft: DraftComment; act(): unknown } & ActFace) {
  return (
    <Button
      variant="ghost"
      {...tip(text, id)}
      onClick={() => {
        review.select(draft.id);
        act();
      }}
    >
      {text}
    </Button>
  );
}

interface ActFace {
  /** The action's id in the registry, for its key. */
  id: string;
  text: string;
}

function Mark({ draft, fresh }: { draft: DraftComment; fresh: boolean }) {
  if (isOutdated(draft)) return <Badge tone="warning">Code changed since this draft</Badge>;
  if (draft.status === "approved") return <Badge tone="success">Approved</Badge>;
  return fresh ? <Badge>New</Badge> : null;
}

/** Its severity, if a reviewer raised it, "Your comment" if the viewer wrote it, and its title. */
function Top({ draft, fresh }: { draft: DraftComment; fresh: boolean }) {
  return (
    <div className={styles.draftTop}>
      {draft.severity ? (
        <Badge tone={severityTone(draft.severity)}>{SEVERITY[draft.severity]}</Badge>
      ) : null}
      {draft.own ? <Badge>Your comment</Badge> : null}
      <span className={styles.draftTitle}>
        <Prose text={draft.title} />
      </span>
      <Mark draft={draft} fresh={fresh} />
    </div>
  );
}

/** Where the draft points. In the list it opens the diff there, when the diff has its lines. */
function Where({ draft, where }: { draft: DraftComment; where: string | null }) {
  if (where === null) return null;
  if (!canShowInDiff(draft)) return <span className={styles.place}>{where} ·</span>;
  return (
    <>
      <button
        type="button"
        className={`${pr.link} ${styles.place}`}
        {...tip("Show in the diff")}
        onClick={() => showInDiff(draft)}
      >
        {where}
      </button>{" "}
      ·
    </>
  );
}

/** The code an outdated draft pointed at, as it was. */
const OldLines = ({ lines }: { lines: readonly string[] }) =>
  lines.length > 0 ? (
    <pre className={styles.suggestion} aria-label="The lines it pointed at" tabIndex={0}>
      {lines.map((line, i) => (
        <span key={i}>{`${line}\n`}</span>
      ))}
    </pre>
  ) : null;

function Text({ draft, edit }: { draft: DraftComment; edit: string | undefined }) {
  const old = isOutdated(draft) ? <OldLines lines={draft.lines} /> : null;
  if (edit === undefined) {
    return (
      <>
        {old}
        <DraftBody text={draftText(draft)} lines={draft.lines} />
      </>
    );
  }
  return (
    <>
      {old}
      <Editor id={draft.id} title={draft.title || "Your comment"} text={edit} />
    </>
  );
}

/** Edit, approve and discard. An outdated draft can't be approved. */
const Actions = ({ draft, wording }: Pick<CardProps, "draft" | "wording">) => (
  <span className={styles.actions}>
    <WordingButton draft={draft} shown={wording} />
    <Act draft={draft} act={review.edit} id="drafts.edit" text="Edit" />
    {isOutdated(draft) ? null : (
      <Act
        draft={draft}
        act={review.approve}
        id="drafts.approve"
        text={draft.status === "approved" ? "Unapprove" : "Approve draft"}
      />
    )}
    <Act draft={draft} act={review.discard} id="drafts.discard" text="Discard" />
  </span>
);

export interface CardProps extends RowState {
  draft: DraftComment;
  place: Place;
  /** Where it points; null inline in the diff, where its lines are right above. */
  where: string | null;
  fresh: boolean;
  edit: string | undefined;
  /** In the compare view, whether each reviewer's wording shows; null elsewhere. */
  wording?: boolean | null;
}

/**
 * A draft the viewer can decide on, in the list or inline in the diff, with the same buttons and
 * keys in both. Memoized: typing in one draft, or a reviewer's progress, leaves the others alone.
 */
export const DraftCard = memo(function DraftCard({
  draft,
  place,
  where,
  fresh,
  edit,
  wording = null,
  ...state
}: CardProps) {
  return (
    <DraftRow id={draft.id} place={place} {...state}>
      <Top draft={draft} fresh={fresh} />
      <Text draft={draft} edit={edit} />
      {wording ? <Wording draft={draft} /> : null}
      <div className={styles.draftBar}>
        <Where draft={draft} where={where} />
        <Credit draft={draft} chips={wording !== null} />
        {edit === undefined ? <Actions draft={draft} wording={wording} /> : null}
      </div>
    </DraftRow>
  );
});
