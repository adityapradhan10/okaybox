// The inbox for the UI: the latest inbox from main, whether a refresh is
// running (ours or main's own background one), and an error from a refresh
// call that the inbox itself doesn't already explain. Main owns the data; this
// only mirrors it.
import type {
  BridgeErrorCode,
  DesktopBridge,
  Inbox,
  InboxLayout,
  Result,
} from "@okaybox/contracts";

import { createStore, type Store } from "../store.ts";
import { toggled } from "./groups.ts";

interface InboxView {
  /** Null until main first answers. */
  inbox: Inbox | null;
  refreshing: boolean;
  error: string | null;
}

export interface InboxModel {
  store: Store<InboxView>;
  /** Subscribes to pushed inboxes. Call once. */
  start(): void;
  /** Shows main's cached inbox, then refreshes it from GitHub. Call when a viewer signs in. */
  load(): Promise<void>;
  refresh(): Promise<void>;
  setOrgHidden(org: string, hidden: boolean): Promise<void>;
  /** Lists the viewer's own open PRs, or leaves them out. */
  setShowOwn(show: boolean): Promise<void>;
  /** Collapses a repository's folder, or expands it. */
  toggleFolder(repo: string): Promise<void>;
  /** Shows only `repo`, or every repository with null. */
  showOnly(repo: string | null): Promise<void>;
}

/** Failures main reports in `inbox.problem`, or that move the app to the sign-in screen. */
const SHOWN_ELSEWHERE: readonly BridgeErrorCode[] = ["github_error", "rate_limited", "signed_out"];

export function createInboxModel(bridge: DesktopBridge["inbox"]): InboxModel {
  const store = createStore<InboxView>({ inbox: null, refreshing: false, error: null });
  let calls = 0;
  // The layout the viewer just chose, shown at once and over any inbox main sends until main has
  // saved every change, so a second quick change starts from the first.
  let chosen: { layout: InboxLayout; saving: number } | null = null;
  // The last inbox main sent, under the layout just chosen.
  let fromMain: Inbox | null = null;
  const show = (change: Partial<InboxView>) => {
    fromMain = change.inbox === undefined ? (fromMain ?? store.get().inbox) : change.inbox;
    const inbox = fromMain && chosen ? { ...fromMain, layout: chosen.layout } : fromMain;
    const next = { ...store.get(), ...change, inbox };
    store.set({ ...next, refreshing: calls > 0 || inbox?.refreshing === true });
  };

  const refresh = async () => {
    calls += 1;
    show({ error: null });
    const result = await bridge.refresh();
    calls -= 1;
    const shown = result.ok || SHOWN_ELSEWHERE.includes(result.error.code);
    show({ error: shown ? null : result.error.message });
  };

  /** Shows the inbox main answers with, or why it couldn't change. */
  const applied = async (call: Promise<Result<Inbox>>) => {
    const result = await call;
    show(result.ok ? { inbox: result.value, error: null } : { error: result.error.message });
  };
  /** Shows the new layout at once; if main can't save it, main's last one comes back. */
  const setLayout = async (change: Partial<InboxLayout>) => {
    const { inbox } = store.get();
    if (!inbox) return;
    chosen = { layout: { ...inbox.layout, ...change }, saving: (chosen?.saving ?? 0) + 1 };
    show({});
    const call = bridge.setLayout(change);
    await call;
    if (chosen && --chosen.saving === 0) chosen = null;
    await applied(call);
  };

  return {
    store,
    start() {
      bridge.onChange((inbox) => show({ inbox }));
    },
    async load() {
      chosen = null;
      show({ inbox: null, error: null });
      const result = await bridge.get();
      if (result.ok) show({ inbox: result.value });
      await refresh();
    },
    refresh,
    setOrgHidden: (org, hidden) => applied(bridge.setOrgHidden(org, hidden)),
    setShowOwn: (showOwn) => setLayout({ showOwn }),
    toggleFolder: (repo) =>
      setLayout({ collapsed: toggled(store.get().inbox?.layout.collapsed ?? [], repo) }),
    showOnly: (only) => setLayout({ only }),
  };
}
