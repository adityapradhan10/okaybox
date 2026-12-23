// The Timeline tab: the PR's description as its author's opening entry, then its history and its
// review threads, oldest first and newest at the bottom, on a thin rail. The history loads the first
// time the tab shows the PR; the threads come with the PR. A review, comment or thread opens on
// GitHub.
import type { PullRequest, PullRequestTimeline, TimelineItem } from "@okaybox/contracts";

import { useEffect, useMemo } from "react";

import { useStore } from "../store.ts";
import { Avatar } from "../ui/Avatar.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Label } from "../ui/Label.tsx";
import pr from "./PullRequest.module.css";
import { timelines } from "./session.ts";
import styles from "./Timeline.module.css";
import type { TimelineView } from "./timelineModel.ts";
import { timelineLine, timelineQuote, timelineRows, timelineUrl } from "./timelineFormat.ts";
import { ThreadEntry } from "./ThreadEntry.tsx";
import { tip } from "../ui/tip.ts";
import { Opening, When } from "./Opening.tsx";

/** How many of a push's commits show before "and N more". */
const SHOWN_COMMITS = 5;

function Commits({ item }: { item: Extract<TimelineItem, { kind: "commits" }> }) {
  const more = item.commits.length - SHOWN_COMMITS;
  return (
    <ul className={styles.commits}>
      {item.commits.slice(0, SHOWN_COMMITS).map((commit) => (
        <li key={commit.sha}>{commit.headline}</li>
      ))}
      {more > 0 ? <li className={styles.muted}>and {more} more</li> : null}
    </ul>
  );
}

function Said({ item }: { item: TimelineItem }) {
  const quote = timelineQuote(item);
  if (item.kind === "commits") return <Commits item={item} />;
  return quote ? <span className={styles.quote}>{quote}</span> : null;
}

function Entry({ item, now }: { item: TimelineItem; now: number }) {
  const line = timelineLine(item);
  const url = timelineUrl(item);
  const body = (
    <>
      <span className={styles.line}>
        <Avatar login={item.actor.login} src={item.actor.avatarUrl} size={16} />
        <span className={styles.strong}>{item.actor.login}</span>
        <span>{line.did}</span>
        {item.kind === "labeled" || item.kind === "unlabeled" ? <Label {...item.label} /> : null}
        <When at={item.at} now={now} />
      </span>
      <Said item={item} />
    </>
  );
  return (
    <li className={styles.entry}>
      <span className={styles.mark} data-tone={line.tone}>
        <Icon name={line.icon} size={14} />
      </span>
      {url ? (
        <a
          className={styles.body}
          href={url}
          target="_blank"
          rel="noreferrer"
          {...tip("Open on GitHub")}
        >
          {body}
        </a>
      ) : (
        <div className={styles.body}>{body}</div>
      )}
    </li>
  );
}

/** Says that older events are on GitHub, after the description. */
function Earlier({ count, url }: { count: number; url: string }) {
  return (
    <li className={styles.entry}>
      <span className={styles.mark} data-tone="neutral">
        <Icon name="more" size={14} />
      </span>
      <a className={styles.body} href={url} target="_blank" rel="noreferrer">
        <span className={styles.muted}>
          {count === 1 ? "1 earlier event is" : `${count} earlier events are`} on GitHub
        </span>
      </a>
    </li>
  );
}

interface ListProps {
  pullRequest: PullRequest;
  /** Null until it arrives: the description shows on its own. */
  timeline: PullRequestTimeline | null;
  now: number;
}

/** The description, then the events and threads by time. */
function List({ pullRequest, timeline, now }: ListProps) {
  const { items, earlier } = timeline ?? { items: [], earlier: 0 };
  const opened = items.find((item) => item.kind === "opened");
  const rows = useMemo(() => timelineRows(items, pullRequest.threads), [items, pullRequest]);
  return (
    <ol className={styles.timeline}>
      <Opening pullRequest={pullRequest} at={opened?.at ?? null} now={now} />
      {earlier > 0 ? <Earlier count={earlier} url={pullRequest.url} /> : null}
      {rows.map((row, i) =>
        row.kind === "thread" ? (
          <ThreadEntry key={row.thread.url} thread={row.thread} now={now} />
        ) : (
          <Entry key={`${row.item.kind} ${row.at} ${i}`} item={row.item} now={now} />
        ),
      )}
    </ol>
  );
}

function Failed({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className={pr.notice} role="alert">
      Couldn't load the timeline: {error}{" "}
      <button type="button" className={pr.link} onClick={() => void timelines.retry()}>
        Try again
      </button>
    </p>
  );
}

/** Another PR's timeline stays in the store until this one's arrives; it never shows here. */
const shownFor = (view: TimelineView, pullRequest: PullRequest) =>
  view.pr?.url === pullRequest.url ? view.timeline : null;

export function Timeline({ pr: pullRequest, now }: { pr: PullRequest; now: number }) {
  const view = useStore(timelines.store);
  useEffect(() => void timelines.load(pullRequest), [pullRequest]);
  const shown = shownFor(view, pullRequest);
  return (
    <section className={pr.section} aria-label="Timeline" aria-busy={view.loading}>
      <Failed error={view.error} />
      <List pullRequest={pullRequest} timeline={shown} now={now} />
      {!shown && view.loading ? <div className={pr.skeleton} /> : null}
    </section>
  );
}
