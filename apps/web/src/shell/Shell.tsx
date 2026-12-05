// The one screen: the header across the top, which is also the title bar; the sidebar (inbox, then
// the account menu and Settings at the bottom); and the main area, which shows the open PR or the
// overview, with the palette, key sheet and full description over them. Settings opens in the same
// window: the sidebar becomes its sections and the main area the selected one. The diff opens in a
// panel on the right, and the sidebar hides to make room. The header's button hides and shows it
// either way.
import type { AuthState, Inbox, PullRequestRef } from "@okaybox/contracts";

import { useEffect } from "react";

import { DiffPanel } from "../diff/DiffPanel.tsx";
import { diffPanel, useDiffOpen } from "../diff/session.ts";
import { InboxList } from "../inbox/InboxList.tsx";
import { filter, inbox, useInboxView } from "../inbox/session.ts";
import { createDispatcher } from "../keyboard/dispatch.ts";
import { overlay } from "../keyboard/overlay.ts";
import { Overlays } from "../keyboard/Overlays.tsx";
import { bound, overlayActions, sheetActions } from "../keyboard/registry.ts";
import { bindings, mac, useBindings } from "../keyboard/session.ts";
import { keyOf } from "../pr/prModel.ts";
import { PullRequestScreen } from "../pr/PullRequestScreen.tsx";
import { isSheetOpen, post } from "../post/session.ts";
import { pullRequests, timelines, usePullRequestView } from "../pr/session.ts";
import { review } from "../review/session.ts";
import { settings, theme, useSettingsView } from "../settings/session.ts";
import { SettingsNav } from "../settings/SettingsNav.tsx";
import { SettingsPanel } from "../settings/SettingsPanel.tsx";
import { useNow } from "../useNow.ts";
import { AccountButton } from "./Account.tsx";
import { Header } from "./Header.tsx";
import { Overview } from "./Overview.tsx";
import { navigation, useFolded } from "./session.ts";
import { SettingsButton } from "./SettingsButton.tsx";
import styles from "./Shell.module.css";

interface Props {
  account: Extract<AuthState, { status: "signed-in" }>;
  busy: boolean;
}

/** The sidebar's bottom row: the account's menu, then Settings at the far end. */
function Footer({ account }: Pick<Props, "account">) {
  return (
    <div className={styles.footer}>
      <AccountButton account={account} />
      <SettingsButton />
    </div>
  );
}

/** Loads this viewer's key bindings and inbox, and forgets the previous viewer's PRs and open Settings. */
function useViewer(login: string) {
  useEffect(() => {
    pullRequests.reset();
    timelines.reset();
    diffPanel.reset();
    review.reset();
    post.reset();
    navigation.reset();
    filter.clear();
    void bindings.load();
    void theme.load();
    void inbox.load();
    return settings.close;
  }, [login]);
}

const itemFor = (current: Inbox | null, ref: PullRequestRef) =>
  current?.items.find((item) => keyOf(item.ref) === keyOf(ref)) ?? null;

function Main({ current, now }: { current: Inbox | null; now: number }) {
  const view = usePullRequestView();
  if (!view.open) return <Overview inbox={current} />;
  return (
    <PullRequestScreen
      view={{ ...view, open: view.open }}
      item={itemFor(current, view.open)}
      now={now}
    />
  );
}

/** Runs the registry's actions from the keyboard while the viewer is signed in. */
function useKeyboard() {
  useEffect(() => {
    const page = createDispatcher(() => bound(), mac);
    // Nothing runs behind an open dialog.
    const dialog = createDispatcher(
      () => bound(isSheetOpen() ? sheetActions : overlayActions),
      mac,
    );
    const onKey = (event: KeyboardEvent) => (overlay.isOpen() ? dialog : page)(event);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // A palette open at sign-out must not come back at the next sign-in.
      overlay.close();
    };
  }, []);
}

/** The PR whose diff shows. Settings covers it like the rest of the PR. */
function useShownDiff() {
  const open = useDiffOpen();
  const { pr } = usePullRequestView();
  const settingsOpen = useSettingsView().open;
  return open && !settingsOpen ? pr : null;
}

function Sidebar({ account, now }: Props & { now: number }) {
  const { open } = useSettingsView();
  return (
    <aside className={styles.sidebar}>
      {open ? <SettingsNav /> : <InboxList now={now} />}
      <Footer account={account} />
    </aside>
  );
}

export function Shell(props: Props) {
  useViewer(props.account.login);
  useKeyboard();
  // Every tooltip below reads the bindings, so a change re-renders the whole window.
  useBindings();
  const now = useNow(60_000);
  const { inbox: current } = useInboxView();
  const { open } = useSettingsView();
  const diff = useShownDiff();
  // Settings keeps its sections beside it.
  const folded = useFolded(diff !== null) && !open;
  return (
    <div className={styles.window} data-diff={diff !== null} data-folded={folded}>
      <Header folded={folded} canFold={!open} inbox={current} />
      {folded ? null : <Sidebar {...props} now={now} />}
      <main className={styles.panel}>
        {open ? <SettingsPanel {...props} /> : <Main current={current} now={now} />}
      </main>
      {diff ? <DiffPanel pr={diff} now={now} /> : null}
      <Overlays />
    </div>
  );
}
