// The app's header, which is also the window's title bar: hide the sidebar, go back or forward, and
// where you are. It drags the window and a double-click maximises it; its buttons don't drag. On
// macOS the traffic lights sit at its left end, and on Linux the window controls at its right.
import type { Inbox, PullRequest, PullRequestRef } from "@okaybox/contracts";

import { mac } from "../keyboard/session.ts";
import { Mark } from "../Mark.tsx";
import { keyOf } from "../pr/prModel.ts";
import { usePullRequestView } from "../pr/session.ts";
import { useSettingsView } from "../settings/session.ts";
import { SECTIONS } from "../settings/settingsModel.ts";
import { IconButton } from "../ui/IconButton.tsx";
import type { IconName } from "../ui/Icon.tsx";
import { canGo } from "./navigation.ts";
import { diffShown, fold, navigation, useHistoryView } from "./session.ts";
import styles from "./Shell.module.css";
import { tip } from "../ui/tip.ts";

interface ButtonProps {
  label: string;
  action: string;
  icon: IconName;
  disabled?: boolean;
  onClick(): void;
}

function HeaderButton({ label, action, icon, disabled = false, onClick }: ButtonProps) {
  return (
    <IconButton
      className={styles.headerButton}
      icon={icon}
      label={label}
      action={action}
      disabled={disabled}
      onClick={onClick}
    />
  );
}

type Where = [string, string] | [string];

const sectionLabel = (id: string): string =>
  SECTIONS.find((section) => section.id === id)?.label ?? "";

/** The PR's title from its detail, else the inbox, else its number. */
function prTitle(open: PullRequestRef, pr: PullRequest | null, inbox: Inbox | null): string {
  if (pr) return pr.title;
  const listed = inbox?.items.find((item) => keyOf(item.ref) === keyOf(open));
  return listed ? listed.title : `#${open.number}`;
}

/** Where the viewer is: the inbox, a PR's repo and title, or a Settings section. */
function useWhere(inbox: Inbox | null): Where {
  const settings = useSettingsView();
  const { open, pr } = usePullRequestView();
  if (settings.open) return ["Settings", sectionLabel(settings.section)];
  return open ? [open.repo, prTitle(open, pr, inbox)] : ["Inbox"];
}

function Where({ inbox }: { inbox: Inbox | null }) {
  const [place, detail] = useWhere(inbox);
  return (
    <div className={styles.where}>
      <span className={detail === undefined ? styles.here : styles.place}>{place}</span>
      {detail === undefined ? null : (
        <>
          <span className={styles.slash} aria-hidden="true">
            /
          </span>
          <span className={styles.here} {...tip(detail)}>
            {detail}
          </span>
        </>
      )}
    </div>
  );
}

interface Props {
  folded: boolean;
  /** False in Settings, whose sections always show. */
  canFold: boolean;
  inbox: Inbox | null;
}

export function Header({ folded, canFold, inbox }: Props) {
  const history = useHistoryView();
  return (
    <header className={styles.header} data-mac={mac}>
      <div className={styles.lead} data-folded={folded}>
        <HeaderButton
          label={folded ? "Show the sidebar" : "Hide the sidebar"}
          action="sidebar.toggle"
          icon="sidebar"
          disabled={!canFold}
          onClick={() => fold.toggle(diffShown())}
        />
        {folded ? null : (
          <span className={styles.brand}>
            <Mark />
            okaybox
          </span>
        )}
        <HeaderButton
          label="Go back"
          action="history.back"
          icon="arrowLeft"
          disabled={!canGo(history, -1)}
          onClick={() => navigation.go(-1)}
        />
        <HeaderButton
          label="Go forward"
          action="history.forward"
          icon="arrowRight"
          disabled={!canGo(history, 1)}
          onClick={() => navigation.go(1)}
        />
      </div>
      <Where inbox={inbox} />
    </header>
  );
}
