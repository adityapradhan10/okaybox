// The Timeline's first entry: the PR's description, as its author wrote it, with the issues it
// closes. It shows with the PR, before the rest of the timeline arrives.
import type { PullRequest } from "@okaybox/contracts";

import { waited } from "../inbox/format.ts";
import { Markdown } from "../markdown/Markdown.tsx";
import { Avatar } from "../ui/Avatar.tsx";
import { tip } from "../ui/tip.ts";
import { visibleBody } from "./format.ts";
import pr from "./PullRequest.module.css";
import styles from "./Timeline.module.css";

function LinkedIssues({ pullRequest }: { pullRequest: PullRequest }) {
  if (pullRequest.linkedIssues.length === 0) return null;
  return (
    <p className={pr.links}>
      {pullRequest.linkedIssues.map((issue) => (
        <span key={issue.url}>
          Closes{" "}
          <a
            className={pr.link}
            href={issue.url}
            target="_blank"
            rel="noreferrer"
            {...tip(issue.title)}
          >
            {issue.label}
          </a>
        </span>
      ))}
    </p>
  );
}

/** When it was written, once the timeline says when the PR was opened. */
export function When({ at, now }: { at: string | null; now: number }) {
  if (!at) return null;
  return (
    <time className={styles.muted} dateTime={at} {...tip(new Date(at).toLocaleString())}>
      {waited(at, now)} ago
    </time>
  );
}

interface Props {
  pullRequest: PullRequest;
  /** When the PR was opened; null until the timeline arrives. */
  at: string | null;
  now: number;
}

export function Opening({ pullRequest, at, now }: Props) {
  const body = visibleBody(pullRequest.body);
  return (
    <li className={styles.entry} aria-label="Description">
      <span className={styles.face}>
        <Avatar login={pullRequest.author} src={pullRequest.authorAvatar} size={24} />
      </span>
      <article className={styles.post}>
        <header className={styles.postHead}>
          <span className={styles.strong}>{pullRequest.author}</span>
          <When at={at} now={now} />
        </header>
        <div className={styles.postBody}>
          {body ? <Markdown source={body} /> : <p className={styles.muted}>No description.</p>}
          <LinkedIssues pullRequest={pullRequest} />
        </div>
      </article>
    </li>
  );
}
