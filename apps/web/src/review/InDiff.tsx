// What the diff shows of the AI review section, at the lines it's on: a draft's card, and the
// viewer's own comment while they write it. Both read the review section's state, so the diff
// rebuilds its rows only when a draft moves, comes or goes.
import { useCallback } from "react";

import { Button } from "../ui/Button.tsx";
import { TextArea } from "../ui/TextArea.tsx";
import { DraftCard } from "./DraftCard.tsx";
import { useFocusFrom } from "./DraftRow.tsx";
import styles from "./Review.module.css";
import { review, useReviewView } from "./session.ts";
import { COMPOSER } from "./notes.ts";
import { isNew } from "./view.ts";
import { tip } from "../ui/tip.ts";

export function InlineDraft({ id }: { id: string }) {
  const view = useReviewView();
  const draft = view.drafts?.find((one) => one.id === id);
  if (!draft) return null;
  return (
    <div className={styles.inline}>
      <DraftCard
        draft={draft}
        place="diff"
        where={null}
        fresh={isNew(view, draft)}
        edit={view.edits.get(id)}
        current={view.current === id}
        focus={view.focus?.id === id ? view.focus : null}
      />
    </div>
  );
}

const focusText = (box: HTMLTextAreaElement) => {
  box.focus({ preventScroll: true });
  box.scrollIntoView({ block: "nearest" });
};

function SaveError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className={styles.error} role="alert">
      {error}
    </p>
  );
}

function ComposerActions({ ready }: { ready: boolean }) {
  return (
    <span className={styles.actions}>
      <Button variant="ghost" {...tip("Cancel", "comment.cancel")} onClick={review.cancelComment}>
        Cancel
      </Button>
      <Button
        aria-disabled={!ready}
        {...tip("Add draft", "comment.save", ready ? null : "Write a comment first.")}
        onClick={() => void review.saveComment()}
      >
        Add draft
      </Button>
    </span>
  );
}

export function Composer() {
  const view = useReviewView();
  const { composer } = view;
  const ref = useFocusFrom<HTMLTextAreaElement>(
    view.focus?.id === COMPOSER ? view.focus : null,
    "diff",
    focusText,
  );
  const write = useCallback(
    (event: { target: { value: string } }) => review.writeComment(event.target.value),
    [],
  );
  if (!composer) return null;
  return (
    <div className={`${styles.inline} ${styles.composer}`}>
      <div className={styles.editor} data-scope="editor" data-part="composer">
        <TextArea
          ref={ref}
          size="sm"
          aria-label="Your comment"
          placeholder="Your comment. It stays a draft until you post the review."
          value={composer.text}
          onChange={write}
        />
        <SaveError error={composer.error} />
        <ComposerActions ready={composer.text.trim() !== "" && !composer.saving} />
      </div>
    </div>
  );
}
