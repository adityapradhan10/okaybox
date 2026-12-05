// A repository's folder in the sidebar, and one PR in it, two lines: the title and the time on the
// right; then a muted line with the number, the author (or "you"), the size or, for the viewer's
// own PR, its review state, and the checks as an icon. Only a review request shows how long it has
// waited; the viewer's own PR shows when it last changed. Selecting a PR opens the PR screen;
// selecting the folder collapses or expands it.
import type { ChecksState, InboxItem } from "@okaybox/contracts";

import { useEffect, useRef } from "react";

import { keyOf } from "../pr/prModel.ts";
import { pullRequests } from "../pr/session.ts";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Tag } from "../ui/Tag.tsx";
import { isLongWait, reviewState, waited } from "./format.ts";
import type { RepoGroup } from "./groups.ts";
import styles from "./Inbox.module.css";
import { inbox } from "./session.ts";
import { tip } from "../ui/tip.ts";

const CHECKS: Record<ChecksState, { icon: IconName; word: string } | null> = {
  success: { icon: "check", word: "Checks passed" },
  pending: { icon: "circleDot", word: "Checks running" },
  failure: { icon: "x", word: "Checks failed" },
  none: null,
};

function Checks({ item }: { item: InboxItem }) {
  const shown = CHECKS[item.checks];
  if (!shown) return null;
  return (
    <span className={styles.checks} data-checks={item.checks} {...tip(shown.word)}>
      <Icon name={shown.icon} size={14} />
      <span className={styles.hidden}>{shown.word}</span>
    </span>
  );
}

/** Keeps the open PR's row in view as J and K move through the inbox. */
function useScrolledTo(selected: boolean) {
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return row;
}

interface Props {
  item: InboxItem;
  now: number;
  selected: boolean;
}

/** The time a row shows, its tooltip, and "~" when a request's start is approximate. */
function timing(item: InboxItem): { at: string; title: string; approx: string } {
  if (item.own) {
    return {
      at: item.updatedAt,
      title: `Updated ${new Date(item.updatedAt).toLocaleString()}`,
      approx: "",
    };
  }
  const since = new Date(item.requestedAt).toLocaleString();
  return item.requestedAtApproximate
    ? { at: item.requestedAt, title: `Waiting on you since about ${since}`, approx: "~" }
    : { at: item.requestedAt, title: `Waiting on you since ${since}`, approx: "" };
}

/** A request: how long it has waited on the viewer. The viewer's own PR: when it last changed. */
function Time({ item, now }: Omit<Props, "selected">) {
  const { at, title, approx } = timing(item);
  return (
    <span className={styles.time} {...tip(title)}>
      {isLongWait(item, now) ? (
        <span className={styles.longDot} role="img" aria-label="waited 2 days or more" />
      ) : null}
      {approx}
      {waited(at, now)}
    </span>
  );
}

const Sep = () => (
  <span className={styles.sep} aria-hidden="true">
    ·
  </span>
);

function Meta({ item }: { item: InboxItem }) {
  return (
    <span className={styles.meta}>
      <span className={styles.number}>#{item.ref.number}</span>
      <Sep />
      <span className={styles.author}>{item.own ? "you" : item.author}</span>
      <Sep />
      {item.own ? (
        <span className={styles.state}>{reviewState(item)}</span>
      ) : (
        <span className={styles.size}>
          <span className={styles.add}>+{item.additions}</span>{" "}
          <span className={styles.del}>−{item.deletions}</span>
        </span>
      )}
      {item.isDraft && !item.own ? (
        <>
          <Sep />
          <span>Draft</span>
        </>
      ) : null}
      <Checks item={item} />
    </span>
  );
}

function InboxRow({ item, now, selected }: Props) {
  const row = useScrolledTo(selected);
  return (
    <button
      type="button"
      ref={row}
      className={styles.row}
      data-draft={item.isDraft}
      aria-current={selected ? "page" : undefined}
      {...tip(item.title)}
      onClick={() => void pullRequests.open(item.ref)}
    >
      <span className={styles.title}>{item.title}</span>
      <Time item={item} now={now} />
      <Meta item={item} />
    </button>
  );
}

/** Collapses or expands the folder: chevron, repository, count. Closed, a dot marks a long wait. */
function FolderHeader({ group, now }: { group: RepoGroup; now: number }) {
  const { repo, items, collapsed } = group;
  const longWait = collapsed && items.some((item) => isLongWait(item, now));
  return (
    <button
      type="button"
      className={styles.folderHeader}
      data-repo={repo}
      aria-expanded={!collapsed}
      {...tip(collapsed ? "Expand" : "Collapse", "inbox.toggleFolder")}
      onClick={() => void inbox.toggleFolder(repo)}
    >
      <span className={styles.chevron} data-collapsed={collapsed} aria-hidden="true">
        <Icon name="chevronDown" size={14} />
      </span>
      <Tag name={repo} />
      {longWait ? (
        <span className={styles.longDot} role="img" aria-label="waited 2 days or more" />
      ) : null}
      <span className={styles.folderCount}>{items.length}</span>
    </button>
  );
}

/** A repository's PRs under its header. Collapsed, the open PR stays listed. */
export function Folder({
  group,
  now,
  openKey,
}: {
  group: RepoGroup;
  now: number;
  openKey: string | null;
}) {
  const shown = group.collapsed
    ? group.items.filter((item) => keyOf(item.ref) === openKey)
    : group.items;
  return (
    <section className={styles.folder} aria-label={group.repo}>
      <FolderHeader group={group} now={now} />
      {shown.map((item) => (
        <InboxRow
          key={keyOf(item.ref)}
          item={item}
          now={now}
          selected={keyOf(item.ref) === openKey}
        />
      ))}
    </section>
  );
}
