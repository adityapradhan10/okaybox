// The sidebar's inbox: the "Pull requests" header with the filter menu and refresh, the filters
// that are on, then a folder per repository, or the loading, empty and error states.
// When a refresh fails, the cached list stays, under a notice saying how old it is.
import type { Inbox } from "@okaybox/contracts";
import { useEffect } from "react";

import { markInboxPainted } from "../pr/perf.ts";
import { keyOf } from "../pr/prModel.ts";
import { usePullRequestView } from "../pr/session.ts";
import { listOrgs, unreadableOrgs } from "../settings/orgs.ts";
import { settings } from "../settings/session.ts";
import { Button } from "../ui/Button.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { IconButton } from "../ui/IconButton.tsx";
import { SectionHeader } from "../ui/SectionHeader.tsx";
import { applyFilter, type InboxFilter } from "./filter.ts";
import { FilterChips, FilterMenu } from "./Filters.tsx";
import { inboxStatus, staleNotice } from "./format.ts";
import { shownGroups } from "./groups.ts";
import styles from "./Inbox.module.css";
import { Folder } from "./InboxRow.tsx";
import { clearFilters, inbox as model, useInboxFilter, useInboxView } from "./session.ts";
import { tip } from "../ui/tip.ts";

interface Shown {
  inbox: Inbox | null;
  filter: InboxFilter;
  refreshing: boolean;
  now: number;
}

/** The title and count, then the filter menu and refresh. When it was updated is refresh's tooltip. */
function Header({ inbox, filter, refreshing, now }: Shown) {
  const { count, updated } = inboxStatus(applyFilter(inbox, filter), refreshing, now);
  return (
    <div className={styles.header}>
      <SectionHeader
        title="Pull requests"
        count={count === "" ? undefined : Number(count)}
        actions={
          <>
            <FilterMenu inbox={inbox} filter={filter} />
            <IconButton
              icon="refresh"
              label={updated ? `Refresh. ${updated}` : "Refresh"}
              action="inbox.refresh"
              disabled={refreshing}
              onClick={() => void model.refresh()}
            />
          </>
        }
      />
    </div>
  );
}

function Skeleton() {
  return (
    <div className={styles.list} aria-busy="true" aria-label="Loading pull requests">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className={styles.skeleton} />
      ))}
    </div>
  );
}

function Items({ inbox, filter, now }: Omit<Shown, "refreshing" | "inbox"> & { inbox: Inbox }) {
  const { open } = usePullRequestView();
  const openKey = open ? keyOf(open) : null;
  const groups = shownGroups(applyFilter(inbox, filter));
  const shown = groups.length > 0;
  useEffect(() => {
    if (shown) markInboxPainted();
  }, [shown]);
  if (!shown && inbox.items.length > 0) {
    return (
      <EmptyState
        icon="filter"
        title="No pull request matches these filters."
        action={
          <Button
            variant="ghost"
            {...tip("Clear filters", "inbox.clearFilters")}
            onClick={clearFilters}
          >
            Clear filters
          </Button>
        }
      />
    );
  }
  if (!shown) return <EmptyState icon="inbox" title="Nothing waiting on you." />;
  return (
    <nav className={styles.list} aria-label="Pull requests">
      {groups.map((group) => (
        <Folder key={group.repo} group={group} now={now} openKey={openKey} />
      ))}
    </nav>
  );
}

function Body({ inbox, refreshing, ...rest }: Shown) {
  if (inbox && inbox.refreshedAt !== null) return <Items inbox={inbox} {...rest} />;
  return refreshing ? <Skeleton /> : null;
}

/** Names the orgs okaybox can't read and links to their fixes in Settings → GitHub. */
function UnreadableOrgs({ inbox }: { inbox: Inbox | null }) {
  const orgs = unreadableOrgs(inbox);
  if (orgs.length === 0) return null;
  return (
    <div className={styles.notice}>
      okaybox can't read {listOrgs(orgs)}, so pull requests there may be missing.{" "}
      <button type="button" className={styles.noticeLink} onClick={() => settings.open("github")}>
        Fix in Settings
      </button>
    </div>
  );
}

export function InboxList({ now }: { now: number }) {
  const { inbox, refreshing, error } = useInboxView();
  const filter = useInboxFilter();
  const stale = staleNotice(inbox, now);
  const shown = { inbox, filter, refreshing, now };
  return (
    <div className={styles.inbox}>
      <Header {...shown} />
      <FilterChips inbox={inbox} filter={filter} />
      {/* The live region stays mounted so a new notice is announced. */}
      <div role="status">{stale ? <p className={styles.notice}>{stale}</p> : null}</div>
      {error ? (
        <p className={styles.notice} role="alert">
          {error}
        </p>
      ) : null}
      <div role="status">
        <UnreadableOrgs inbox={inbox} />
      </div>
      <Body {...shown} />
    </div>
  );
}
