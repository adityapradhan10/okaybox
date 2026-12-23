// The PR screen's tabs, and the Commits panel. The Overview, Timeline and Files are in their own
// files; each tab has a key (`g o`, `g t`, `g m`, `g f`) and a palette entry.
import type { CommitSummary, PullRequest } from "@okaybox/contracts";

import { waited } from "../inbox/format.ts";
import { useStoreValue } from "../store.ts";
import { Avatar } from "../ui/Avatar.tsx";
import { IconButton } from "../ui/IconButton.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { copied, copyText } from "./copy.ts";
import { shortSha } from "./merge.ts";
import styles from "./PullRequest.module.css";
import { PR_TABS, prScreen, showTab, type PrTab } from "./tabs.ts";
import { tip } from "../ui/tip.ts";

export const PANEL_ID = "pr";

const counts = (pr: PullRequest | null): Record<PrTab, number | undefined> => ({
  overview: undefined,
  timeline: undefined,
  commits: pr?.commitCount,
  files: pr?.changedFiles,
});

export function PrTabs({ pr }: { pr: PullRequest | null }) {
  const tab = useStoreValue(prScreen, (state) => state.tab);
  const count = counts(pr);
  const options = PR_TABS.map(({ value, label }) => ({
    value,
    label,
    count: count[value],
    tip: tip(label, `pr.tab.${value}`),
  }));
  return (
    <div className={styles.tabs}>
      <Tabs label="Pull request" id={PANEL_ID} options={options} value={tab} onChange={showTab} />
    </div>
  );
}

function CommitRow({ commit, now }: { commit: CommitSummary; now: number }) {
  const done = useStoreValue(copied, (text) => text === commit.sha);
  return (
    <li className={styles.commit}>
      <Avatar login={commit.author} src={commit.avatarUrl} size={20} labelled />
      <a
        className={styles.headline}
        href={commit.url}
        target="_blank"
        rel="noreferrer"
        {...tip("Open on GitHub")}
      >
        {commit.headline}
      </a>
      <span className={styles.subtle}>{waited(commit.committedAt, now)} ago</span>
      <span className={styles.sha}>
        <span className={styles.mono}>{shortSha(commit.sha)}</span>
        <IconButton
          icon={done ? "check" : "copy"}
          label={done ? "Copied" : "Copy the SHA"}
          size="sm"
          onClick={() => void copyText(commit.sha)}
        />
      </span>
    </li>
  );
}

export function Commits({ pr, now }: { pr: PullRequest; now: number }) {
  const cut =
    pr.commits.length < pr.commitCount ? ` GitHub lists the newest ${pr.commits.length}.` : "";
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>
        Commits <span>{`${pr.commitCount} on ${pr.headRef}.${cut}`}</span>
      </h2>
      <ol className={styles.card} data-part="commits">
        {pr.commits.toReversed().map((commit) => (
          <CommitRow key={commit.sha} commit={commit} now={now} />
        ))}
      </ol>
    </section>
  );
}
