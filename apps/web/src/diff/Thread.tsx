// A GitHub review thread on its line in the diff. Read-only: replying and
// resolving happen on GitHub. A resolved thread starts folded.
import type { ReviewThread } from "@okaybox/contracts";

import { waited } from "../inbox/format.ts";
import { commentParts, threadPlace, threadStatus } from "../pr/format.ts";
import styles from "./Diff.module.css";
import { tip } from "../ui/tip.ts";

/** A comment's text, with each suggestion block as the lines it suggests. */
const Comment = ({ body }: { body: string }) =>
  commentParts(body).map((part, i) =>
    part.kind === "suggestion" ? (
      <pre key={i} className={styles.suggested} aria-label="Suggested change" tabIndex={0}>
        {part.text || "Remove these lines."}
      </pre>
    ) : (
      <p key={i} className={styles.comment}>
        {part.text}
      </p>
    ),
  );

export function Thread({ thread, now }: { thread: ReviewThread; now: number }) {
  const more = thread.replies - thread.firstReplies.length;
  return (
    <details
      className={styles.thread}
      open={!thread.resolved}
      data-scope="thread"
      data-url={thread.url}
    >
      <summary className={styles.threadHead}>
        <span className={styles.strong}>{thread.author}</span>
        <span>
          {waited(thread.createdAt, now)} ago · {threadPlace(thread)}
        </span>
        <span className={styles.status} data-resolved={thread.resolved}>
          {threadStatus(thread)}
        </span>
      </summary>
      <Comment body={thread.body} />
      {thread.firstReplies.map((reply, i) => (
        <div key={i}>
          <span className={styles.strong}>{reply.author}</span> {waited(reply.createdAt, now)} ago
          <Comment body={reply.body} />
        </div>
      ))}
      <a
        className={styles.threadLink}
        href={thread.url}
        target="_blank"
        rel="noreferrer"
        {...tip("Open on GitHub", "thread.openOnGitHub")}
      >
        {more > 0 ? `${more} more on GitHub` : "Open on GitHub"}
      </a>
    </details>
  );
}
