// The new-commits bar, and the header: title with Open on GitHub, then where the PR stands, author,
// branches and size.
import type { ChangedFile, InboxItem, PullRequestRef, PullRequestState } from "@okaybox/contracts";

import { reloadPullRequest } from "../diff/session.ts";
import { reviewState, waited } from "../inbox/format.ts";
import { useStoreValue } from "../store.ts";
import { Avatar } from "../ui/Avatar.tsx";
import { Button } from "../ui/Button.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { IconButton } from "../ui/IconButton.tsx";
import { LinkButton } from "../ui/LinkButton.tsx";
import { copied, copyText } from "./copy.ts";
import type { Heading } from "./format.ts";
import { LineBreakdown } from "./LineBreakdown.tsx";
import { keyOf } from "./prModel.ts";
import styles from "./PullRequest.module.css";
import { tip } from "../ui/tip.ts";

/** The header's one control. Approving, commenting and closing the PR have keys and palette entries. */
function OpenOnGitHub({ url }: { url: string | undefined }) {
  return (
    <div className={styles.actions}>
      <LinkButton variant="ghost" href={url} {...tip("Open on GitHub", "pr.openOnGitHub")}>
        Open on GitHub
      </LinkButton>
    </div>
  );
}

export function NewCommits() {
  return (
    <div className={styles.newCommits} role="status">
      New commits on GitHub.
      <Button
        variant="ghost"
        {...tip("Reload", "pr.reload")}
        onClick={() => void reloadPullRequest()}
      >
        Reload
      </Button>
    </div>
  );
}

/**
 * A review request: how long ago the viewer was asked. The viewer's own PR doesn't wait on them, so
 * it says where it stands with its reviewers, and when it last changed, in muted text.
 */
function Asked({ item, now }: { item: InboxItem | null; now: number }) {
  if (!item) return null;
  if (item.own) {
    return (
      <span className={styles.subtle}>
        {" "}
        · yours · {reviewState(item)} · updated {waited(item.updatedAt, now)} ago
      </span>
    );
  }
  const approx = item.requestedAtApproximate ? "about " : "";
  return (
    <>
      {" "}
      asked for your review {approx}
      {waited(item.requestedAt, now)} ago
    </>
  );
}

const STATES = {
  open: { label: "Open", icon: "pullRequest", tone: "success" },
  draft: { label: "Draft", icon: "pullRequestDraft", tone: "muted" },
  merged: { label: "Merged", icon: "merge", tone: "info" },
  closed: { label: "Closed", icon: "pullRequestClosed", tone: "danger" },
} as const satisfies Record<PullRequestState, { label: string; icon: IconName; tone: string }>;

function StatePill({ state }: { state: PullRequestState }) {
  const { label, icon, tone } = STATES[state];
  return (
    <span className={styles.state} data-tone={tone}>
      <Icon name={icon} size={14} />
      {label}
    </span>
  );
}

/** `base ← head`, as GitHub writes it, and a button that copies the head branch's name. */
function Branches({ head, base }: { head: string; base: string }) {
  const done = useStoreValue(copied, (text) => text === head);
  return (
    <span className={styles.branches}>
      <span className={styles.branch} {...tip(`Into ${base}`)}>
        {base}
      </span>
      <Icon name="arrowLeft" size={14} />
      <span className={styles.branch} {...tip(`From ${head}`)}>
        {head}
      </span>
      <IconButton
        icon={done ? "check" : "copy"}
        label={done ? "Copied" : "Copy the branch name"}
        action="pr.copyBranch"
        size="sm"
        onClick={() => void copyText(head)}
      />
    </span>
  );
}

interface HeaderProps {
  /** Null while neither the inbox nor the detail has the PR: then only its number and actions show. */
  head: Heading | null;
  at: PullRequestRef;
  item: InboxItem | null;
  /** The PR's files, once its detail is here. */
  files: ChangedFile[] | null;
  now: number;
}

type MetaProps = Pick<HeaderProps, "at" | "item" | "files" | "now"> & { head: Heading };

function Meta({ head, at, item, files, now }: MetaProps) {
  return (
    <div className={styles.meta}>
      <StatePill state={head.state} />
      <span className={styles.who}>
        <Avatar login={head.author} src={head.authorAvatar} size={20} />
        <span className={styles.strong}>{head.author}</span>
        <Asked item={item} now={now} />
      </span>
      {head.branches ? <Branches {...head.branches} /> : null}
      <LineBreakdown
        files={files}
        prKey={keyOf(at)}
        changedFiles={head.changedFiles}
        additions={head.additions}
        deletions={head.deletions}
      />
    </div>
  );
}

export function Header({ head, ...rest }: HeaderProps) {
  return (
    <header>
      <div className={styles.titleRow}>
        <h1 className={styles.title}>
          {head?.title} <span className={styles.number}>#{rest.at.number}</span>
        </h1>
        <OpenOnGitHub url={head?.url} />
      </div>
      {head ? <Meta head={head} {...rest} /> : null}
    </header>
  );
}
