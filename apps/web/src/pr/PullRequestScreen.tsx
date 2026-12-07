// The PR screen: the header, then tabs. The Overview has the reviewers and labels, the merge box,
// the Summary and the AI review; the Timeline has the description, the history and the threads;
// Commits and Files follow. It paints the header from the inbox at once and the rest when the detail
// arrives. A file opens the diff in a side panel.
import type { InboxItem, PullRequest } from "@okaybox/contracts";

import { useEffect, useState, type ReactNode } from "react";

import { useWarmDiffView } from "../diff/DiffPanel.tsx";
import { diffPanel, useDiffOpen } from "../diff/session.ts";
import { PostNotice } from "../post/PostNotice.tsx";
import { AiReview } from "../review/AiReview.tsx";
import { Gist } from "../review/Gist.tsx";
import { useStoreValue } from "../store.ts";
import { hasNewCommits, heading } from "./format.ts";
import { Header, NewCommits } from "./Header.tsx";
import { measure } from "./perf.ts";
import type { PullRequestView } from "./prModel.ts";
import { Problem } from "./Problem.tsx";
import { Properties } from "./Properties.tsx";
import styles from "./PullRequest.module.css";
import { MergeBox } from "./MergeBox.tsx";
import { Commits, PANEL_ID, PrTabs } from "./Panels.tsx";
import { Files } from "./Sections.tsx";
import { prScreen, type PrTab } from "./tabs.ts";
import { Timeline } from "./Timeline.tsx";

interface Props {
  view: PullRequestView & { open: NonNullable<PullRequestView["open"]> };
  item: InboxItem | null;
  now: number;
}

/** Makes the PR's and its drafts' keys live wherever focus is, sidebar included, and the diff's while it's open. */
function usePrScope(diffOpen: boolean) {
  useEffect(() => {
    document.body.dataset.scope = diffOpen ? "diff drafts pr" : "drafts pr";
    return () => void delete document.body.dataset.scope;
  }, [diffOpen]);
}

/** Gets the diff ready once GitHub confirmed the PR on screen is current. */
function usePrefetchedDiff({ pr, latestHead }: PullRequestView) {
  const current = pr && pr.headSha === latestHead ? pr : null;
  useEffect(() => {
    if (current) diffPanel.prefetch(current);
  }, [current]);
}

/**
 * Draws its children once the window is idle after the PR paints, so a long draft list never
 * holds up opening a PR. Keyed by PR, so each one paints first.
 */
function Deferred({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const idle = requestIdleCallback(() => setShown(true), { timeout: DEFER_WAIT });
    return () => cancelIdleCallback(idle);
  }, []);
  return shown ? children : null;
}

/** The longest the AI review waits for an idle moment, in ms. */
const DEFER_WAIT = 200;

interface PanelProps {
  pr: PullRequest;
  view: PullRequestView;
  now: number;
}

const PANELS: Record<PrTab, (props: PanelProps) => ReactNode> = {
  overview: ({ pr, now }) => (
    <>
      <Properties pr={pr} />
      <MergeBox pr={pr} />
      <Gist pullRequest={pr} now={now} />
      <Deferred key={pr.url}>
        <AiReview now={now} />
      </Deferred>
    </>
  ),
  timeline: ({ pr, now }) => <Timeline pr={pr} now={now} />,
  commits: ({ pr, now }) => <Commits pr={pr} now={now} />,
  files: ({ pr, view }) => <Files pr={pr} viewedError={view.viewedError} />,
};

function Body({ view, now }: Pick<Props, "view" | "now">) {
  const tab = useStoreValue(prScreen, (state) => state.tab);
  if (!view.pr) return view.loading ? <div className={styles.skeleton} aria-busy="true" /> : null;
  const Panel = PANELS[tab];
  return (
    <div role="tabpanel" id={`${PANEL_ID}-panel`} aria-labelledby={`${PANEL_ID}-tab-${tab}`}>
      <Panel pr={view.pr} view={view} now={now} />
    </div>
  );
}

export function PullRequestScreen({ view, item, now }: Props) {
  usePrScope(useDiffOpen());
  useWarmDiffView();
  usePrefetchedDiff(view);
  const head = heading(item, view.pr);
  const painted = view.pr !== null;
  useEffect(() => {
    if (painted) measure("pr-open");
  }, [painted, view.open]);
  return (
    <div className={styles.screen}>
      {hasNewCommits(view.pr, view.latestHead) ? <NewCommits /> : null}
      <PostNotice />
      <div className={styles.scroll}>
        <div className={styles.col}>
          <Header head={head} at={view.open} item={item} files={view.pr?.files ?? null} now={now} />
          <PrTabs pr={view.pr} />
          <Problem error={view.error} />
          <Body view={view} now={now} />
        </div>
      </div>
    </div>
  );
}
