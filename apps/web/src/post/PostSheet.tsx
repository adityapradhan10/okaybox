// The post sheet: exactly what goes to GitHub, and what doesn't. Opening it is the first step and
// sending from it the second, so a stray key never posts. Nothing in it is folded away. When a try
// that lost its connection may have landed, it asks instead of sending.
import type { DraftComment, NewReview, ReviewEvent } from "@okaybox/contracts";
import { draftText } from "@okaybox/shared";

import { useEffect, useRef } from "react";

import { useAuthView } from "../auth/session.ts";
import { overlay } from "../keyboard/overlay.ts";
import { EVENT_ACTIONS } from "../keyboard/postActions.ts";
import { bindingOf } from "../keyboard/registry.ts";
import { hasNewCommits } from "../pr/format.ts";
import prStyles from "../pr/PullRequest.module.css";
import { usePullRequestView } from "../pr/session.ts";
import { draftPlace, raisedBy } from "../review/format.ts";
import { DraftBody } from "../review/Prose.tsx";
import review from "../review/Review.module.css";
import { useReviewView } from "../review/session.ts";
import type { ReviewView } from "../review/view.ts";
import { Button } from "../ui/Button.tsx";
import { LinkButton } from "../ui/LinkButton.tsx";
import { Segmented } from "../ui/Segmented.tsx";
import { TextArea } from "../ui/TextArea.tsx";
import {
  EVENTS,
  eventsFor,
  leftOutLine,
  missingIn,
  newReviewLine,
  OWN_PR_NOTE,
  sendableIn,
} from "./format.ts";
import type { PostView } from "./postModel.ts";
import styles from "./Post.module.css";
import { isOwnPr, post, sendReview, sendReviewAgain, usePostView } from "./session.ts";
import { tip } from "../ui/tip.ts";

/** "Comment as @viewer on owner/repo#123 at abc1234". */
function Heading({ event, headSha }: { event: ReviewEvent; headSha: string | null }) {
  const { auth } = useAuthView();
  const { open } = usePullRequestView();
  const login = auth?.status === "signed-in" ? auth.login : "";
  return (
    <h2 className={styles.title}>
      {EVENTS[event]} as @{login} on{" "}
      {open ? `${open.owner}/${open.repo}#${open.number}` : "this PR"} at{" "}
      <code>{headSha?.slice(0, 7)}</code>
    </h2>
  );
}

function Newer() {
  const { pr, latestHead } = usePullRequestView();
  if (!hasNewCommits(pr, latestHead)) return null;
  return (
    <p className={styles.newer}>
      The PR has newer commits. This review goes on the commit you&apos;re looking at.
    </p>
  );
}

function Found({ found }: { found: NewReview }) {
  return (
    <li className={styles.found}>
      <span>{newReviewLine(found, Date.now())}</span>
      <LinkButton size="sm" href={found.url}>
        View
      </LinkButton>
    </li>
  );
}

/** The last try lost its connection, and okaybox can't tell whether it landed. */
const Unsure = ({ reviews }: { reviews: NewReview[] }) => (
  <div className={styles.newer}>
    <p className={styles.ask}>
      Your last try lost its connection, and it may have reached GitHub. Check before you send it
      again.
    </p>
    {reviews.length > 0 ? (
      <ul className={styles.foundList}>
        {reviews.map((found) => (
          <Found key={found.url} found={found} />
        ))}
      </ul>
    ) : (
      <p className={styles.ask}>None of your reviews on this PR are new since then.</p>
    )}
  </div>
);

/**
 * `onChoose` gives focus back to the sheet, so Enter sends rather than pressing the button again.
 * On the viewer's own PR there's only Comment, so there's nothing to choose, and the sheet says why.
 */
function Events({ view, onChoose }: { view: PostView; onChoose(): void }) {
  if (isOwnPr()) return <p className={styles.note}>{OWN_PR_NOTE}</p>;
  return (
    <div className={styles.events}>
      <Segmented
        label="Kind of review"
        options={eventsFor(false).map((event) => ({
          value: event,
          label: EVENTS[event],
          tip: tip(EVENTS[event], EVENT_ACTIONS[event]),
        }))}
        value={view.event}
        disabled={view.sending}
        onChange={(event) => {
          post.choose(event);
          onChoose();
        }}
      />
    </div>
  );
}

const Summary = ({ view }: { view: PostView }) => (
  <label className={styles.summary}>
    <span className={styles.label} {...tip("Summary", "post.summary")}>
      Summary
    </span>
    <TextArea
      size="sm"
      data-part="summary"
      placeholder={view.event === "REQUEST_CHANGES" ? "What should change" : "Optional"}
      maxLength={65_536}
      readOnly={view.sending}
      value={view.summary}
      onChange={(event) => post.write(event.target.value)}
    />
  </label>
);

const Comment = ({ draft, headSha }: { draft: DraftComment; headSha: string | null }) => (
  <li className={review.draft}>
    <span className={review.place}>{draftPlace(draft, headSha)}</span>
    <DraftBody text={draftText(draft)} lines={draft.lines} />
    {draft.sources.length > 0 ? (
      <p className={styles.note}>{raisedBy(draft)} · only you see who raised it</p>
    ) : null}
  </li>
);

function Comments({ drafts }: { drafts: ReviewView }) {
  const sent = sendableIn(drafts);
  const leftOut = leftOutLine(drafts);
  return (
    <section className={styles.group}>
      <h3 className={styles.label}>
        {sent.length === 1 ? "1 inline comment" : `${sent.length} inline comments`}
      </h3>
      {sent.length > 0 ? (
        <ul className={`${prStyles.card} ${styles.comments}`}>
          {sent.map((draft) => (
            <Comment key={draft.id} draft={draft} headSha={drafts.headSha} />
          ))}
        </ul>
      ) : null}
      {leftOut ? <p className={styles.note}>{leftOut}</p> : null}
    </section>
  );
}

const SEND: Record<ReviewEvent, string> = {
  COMMENT: "Post comment",
  APPROVE: "Post approval",
  REQUEST_CHANGES: "Post request for changes",
};

/**
 * The two answers. "Send again" is never where focus lands, so a repeated Enter can't press it; it's
 * off while the review lacks what it needs.
 */
const Answers = ({ missing }: { missing: string | null }) => (
  <>
    <Button {...tip("It's on GitHub", "post.markPosted")} onClick={() => void post.markPosted()}>
      It&apos;s on GitHub
    </Button>
    <Button
      aria-disabled={missing !== null}
      {...tip("Send again", "post.sendAgain", missing)}
      onClick={sendReviewAgain}
    >
      Send again
    </Button>
  </>
);

function Footer({ view, missing }: { view: PostView; missing: string | null }) {
  if (view.unsure && !view.sending) {
    return (
      <div className={styles.footer}>
        <span className={styles.said} role="status">
          <span className={review.error}>{view.error}</span> Is it on GitHub? Closing sends nothing.
        </span>
        <Answers missing={missing} />
      </div>
    );
  }
  return (
    <div className={styles.footer}>
      <span className={styles.said} role="status">
        <span className={review.error}>{view.error}</span> {missing}
      </span>
      <Send view={view} missing={missing} />
    </div>
  );
}

/**
 * Off until the review has what it needs, saying why in its tooltip as the hint line does. Not
 * `disabled`: it keeps focus while it sends or waits, and Esc still works from it.
 */
function Send({ view, missing }: { view: PostView; missing: string | null }) {
  const waiting = view.sending ? null : missing;
  return (
    <Button
      variant="primary"
      aria-disabled={waiting !== null}
      {...tip(SEND[view.event], "post.send", waiting)}
      shortcut={bindingOf("post.send")}
      onClick={sendReview}
    >
      {view.sending ? "Posting" : SEND[view.event]}
    </Button>
  );
}

export function PostSheet() {
  const view = usePostView();
  const drafts = useReviewView();
  const { pr } = usePullRequestView();
  const sheet = useRef<HTMLDivElement>(null);
  // The send button gives way to the question: focus goes back to the sheet, not to an answer.
  const asking = view.unsure !== null;
  useEffect(() => {
    if (asking) sheet.current?.focus();
  }, [asking]);
  return (
    <div ref={sheet} className={styles.sheet} data-part="post" tabIndex={-1}>
      <div className={prStyles.dialogBar}>
        <Heading event={view.event} headSha={view.headSha} />
        <span className={prStyles.spacer} />
        <LinkButton variant="ghost" href={pr?.url} {...tip("Open on GitHub", "pr.openOnGitHub")}>
          Open on GitHub
        </LinkButton>
        <Button
          variant="ghost"
          {...tip("Close", "overlay.close")}
          shortcut={bindingOf("overlay.close")}
          onClick={overlay.close}
        >
          Close
        </Button>
      </div>
      <div className={styles.body}>
        {view.unsure ? <Unsure reviews={view.unsure} /> : null}
        <Newer />
        <Events view={view} onChoose={() => sheet.current?.focus()} />
        <Summary view={view} />
        <Comments drafts={drafts} />
      </div>
      <Footer view={view} missing={missingIn(view, drafts)} />
    </div>
  );
}
