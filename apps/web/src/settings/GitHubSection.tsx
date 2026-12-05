// Settings → GitHub: the signed-in account, sign out, whether the viewer's own
// pull requests are listed, and each org with its status, its fix, and hide or
// show its pull requests.
import type { AuthState, Inbox, OrgStatus } from "@okaybox/contracts";
import { proxiedImage } from "@okaybox/shared";

import { session } from "../auth/session.ts";
import { inbox as model, useInboxView } from "../inbox/session.ts";
import { via } from "../shell/Account.tsx";
import { Button } from "../ui/Button.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { LinkButton } from "../ui/LinkButton.tsx";
import { SectionHeader } from "../ui/SectionHeader.tsx";
import { Switch } from "../ui/Switch.tsx";
import { describeOrg, orgDetail } from "./orgs.ts";
import styles from "./Settings.module.css";
import { tip } from "../ui/tip.ts";

type Account = Extract<AuthState, { status: "signed-in" }>;

function FixLink({ org, account }: { org: OrgStatus; account: Account }) {
  const { fix } = describeOrg(org, account.source);
  if (!org.fixUrl || !fix) return null;
  return (
    <LinkButton href={org.fixUrl} external>
      {fix}
    </LinkButton>
  );
}

function OrgRow({ org, account }: { org: OrgStatus; account: Account }) {
  return (
    <li className={styles.row} data-hidden={org.hidden}>
      <div className={styles.rowText}>
        <span className={styles.rowTitle}>{org.login}</span>
        <span className={styles.rowDetail} data-access={org.hidden ? "ok" : org.access}>
          {orgDetail(org, account.source)}
        </span>
      </div>
      <FixLink org={org} account={account} />
      <Button
        aria-pressed={org.hidden}
        onClick={() => void model.setOrgHidden(org.login, !org.hidden)}
      >
        {org.hidden ? "Show PRs" : "Hide PRs"}
      </Button>
    </li>
  );
}

function Orgs({ inbox, account }: { inbox: Inbox | null; account: Account }) {
  if (!inbox || (inbox.refreshedAt === null && !inbox.problem)) {
    return <p className={styles.note}>Loading orgs…</p>;
  }
  if (inbox.orgs.length === 0) {
    return <EmptyState icon="building" title="No organizations found." />;
  }
  return (
    <ul className={styles.list}>
      {inbox.orgs.map((org) => (
        <OrgRow key={org.login} org={org} account={account} />
      ))}
    </ul>
  );
}

function AccountList({ account, busy }: { account: Account; busy: boolean }) {
  return (
    <>
      <SectionHeader flush title="Account" />
      <ul className={styles.list}>
        <li className={styles.row}>
          <img
            className={styles.avatar}
            src={proxiedImage(account.avatarUrl) ?? undefined}
            alt=""
            width={28}
            height={28}
          />
          <div className={styles.rowText}>
            <span className={styles.rowTitle}>{account.login}</span>
            <span className={styles.rowDetail} {...tip(via(account).warning)}>
              {via(account).label}
            </span>
          </div>
          <Button disabled={busy} onClick={() => void session.signOut()}>
            Sign out
          </Button>
        </li>
      </ul>
    </>
  );
}

/** The viewer's own open PRs, listed beside their review requests unless turned off. */
function OwnPullRequests({ inbox }: { inbox: Inbox | null }) {
  const on = inbox?.layout.showOwn ?? true;
  return (
    <>
      <SectionHeader flush title="Pull requests" />
      <ul className={styles.list}>
        <li className={styles.row} data-hidden={!on}>
          <div className={styles.rowText}>
            <span className={styles.rowTitle}>Show your own pull requests</span>
            <span className={styles.rowDetail}>
              Your open pull requests, beside the reviews requested from you. You can comment on
              them, but GitHub doesn&apos;t let you approve your own.
            </span>
          </div>
          <Switch
            checked={on}
            label="Show your own pull requests"
            disabled={!inbox}
            onChange={(next) => void model.setShowOwn(next)}
          />
        </li>
      </ul>
    </>
  );
}

/** Why the last check failed: the inbox's own notice isn't on screen while Settings is open. */
function Problem({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p className={styles.note} role="alert">
      {message}
    </p>
  );
}

export function GitHubSection({ account, busy }: { account: Account; busy: boolean }) {
  const { inbox, refreshing, error } = useInboxView();
  return (
    <>
      <AccountList account={account} busy={busy} />
      <OwnPullRequests inbox={inbox} />
      <SectionHeader
        flush
        title="Organizations"
        actions={
          <Button disabled={refreshing} onClick={() => void model.refresh()}>
            {refreshing ? "Checking" : "Check again"}
          </Button>
        }
      />
      <p className={styles.note}>
        Orgs can restrict third-party apps or require single sign-on, and then okaybox can't see
        their pull requests. Hiding an org leaves its pull requests out of your inbox.
      </p>
      <Problem message={error ?? inbox?.problem?.message} />
      <Orgs inbox={inbox} account={account} />
    </>
  );
}
