// A review thread on the Timeline: where it is in the code, its comments in full (sanitized
// Markdown), whether it's resolved, and a link to it on GitHub, which `o` follows from the keyboard.
import type { ReviewThread, ThreadReply } from "@okaybox/contracts";

import { Markdown } from "../markdown/Markdown.tsx";
import { Avatar } from "../ui/Avatar.tsx";
import { Badge } from "../ui/Badge.tsx";
import { Icon } from "../ui/Icon.tsx";
import { tip } from "../ui/tip.ts";
import { visibleBody } from "./format.ts";
import { When } from "./Opening.tsx";
import pr from "./PullRequest.module.css";
import styles from "./Timeline.module.css";
import { threadLocation } from "./timelineFormat.ts";

function Comment({ reply, now }: { reply: ThreadReply & { avatarUrl?: string }; now: number }) {
  const body = visibleBody(reply.body);
  return (
    <div className={styles.reply}>
      <span className={styles.line}>
        <Avatar login={reply.author} src={reply.avatarUrl ?? ""} size={16} />
        <span className={styles.strong}>{reply.author}</span>
        <When at={reply.createdAt} now={now} />
      </span>
      {body ? <Markdown source={body} /> : null}
    </div>
  );
}

/** "3 more replies on GitHub", for replies past the ones GitHub sent. */
function More({ thread }: { thread: ReviewThread }) {
  const more = thread.replies - thread.firstReplies.length;
  if (more <= 0) return null;
  return (
    <a className={styles.more} href={thread.url} target="_blank" rel="noreferrer">
      {more === 1 ? "1 more reply" : `${more} more replies`} on GitHub
    </a>
  );
}

/** Where the thread is, how it stands, and its link on GitHub. */
function Head({ thread }: { thread: ReviewThread }) {
  return (
    <header className={styles.postHead}>
      <span className={styles.muted}>Thread on</span>
      <span className={pr.mono}>{threadLocation(thread)}</span>
      {thread.resolved ? <Badge tone="success">Resolved</Badge> : null}
      {thread.outdated ? <Badge>Outdated</Badge> : null}
      <span className={pr.spacer} />
      <a
        className={pr.link}
        href={thread.url}
        target="_blank"
        rel="noreferrer"
        data-scope="thread"
        data-url={thread.url}
        {...tip("Open on GitHub", "thread.openOnGitHub")}
      >
        Open on GitHub
      </a>
    </header>
  );
}

export function ThreadEntry({ thread, now }: { thread: ReviewThread; now: number }) {
  const first = { ...thread, avatarUrl: thread.avatarUrl ?? "" };
  const resolved = thread.resolved;
  return (
    <li className={styles.entry}>
      <span className={styles.mark} data-tone={resolved ? "success" : "neutral"}>
        <Icon name={resolved ? "checkCircle" : "message"} size={14} />
      </span>
      <article className={styles.post} data-resolved={resolved} aria-label="Review thread">
        <Head thread={thread} />
        <div className={styles.postBody}>
          <Comment reply={first} now={now} />
          {thread.firstReplies.map((reply, i) => (
            <Comment key={`${reply.createdAt} ${i}`} reply={reply} now={now} />
          ))}
          <More thread={thread} />
        </div>
      </article>
    </li>
  );
}
