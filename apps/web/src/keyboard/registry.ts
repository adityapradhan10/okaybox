// Every user action, registered once. Key bindings, the command palette, the `?`
// sheet and the controls' tooltips all read from this list. Keymap: docs/product/06_keyboard.md.
import type { InboxItem } from "@okaybox/contracts";
import { formatBinding, type Scope } from "@okaybox/shared";

import { session } from "../auth/session.ts";
import { diffPanel, reloadPullRequest } from "../diff/session.ts";
import { filteredInbox, inbox } from "../inbox/session.ts";
import { hasNewCommits } from "../pr/format.ts";
import { neighbour } from "../pr/neighbour.ts";
import { keyOf } from "../pr/prModel.ts";
import { pullRequests } from "../pr/session.ts";
import { post } from "../post/session.ts";
import { review } from "../review/session.ts";
import { foundNewCommits } from "../review/view.ts";
import { settings } from "../settings/session.ts";
import { SECTIONS } from "../settings/settingsModel.ts";
import { withKeys } from "./bindings.ts";
import { devActions } from "./devActions.ts";
import { diffActions } from "./diffActions.ts";
import { inboxActions } from "./inboxActions.ts";
import { headerActions } from "./headerActions.ts";
import type { Action } from "./dispatch.ts";
import { overlay } from "./overlay.ts";
import { postActions } from "./postActions.ts";
import { prScreenActions } from "./prScreenActions.ts";
import { reviewActions } from "./reviewActions.ts";
import { inSettings, reviewerSettingsActions, themeActions } from "./settingsActions.ts";
import { bindings, mac } from "./session.ts";

/** None while Settings covers the inbox. */
const nextPr = (step: 1 | -1) =>
  inSettings() ? null : neighbour(filteredInbox(), pullRequests.store.get().open, step);

const openNextPr = (step: 1 | -1) => {
  const next = nextPr(step);
  if (next) void pullRequests.open(next.ref);
};

/**
 * The open PR's page on GitHub, from the inbox until its detail arrives. While the notice of a
 * posted review shows, that review.
 */
const prUrl = () => {
  const { posted } = post.store.get();
  if (posted?.url) return posted.url;
  const { open, pr } = pullRequests.store.get();
  const listed = (item: InboxItem) => open !== null && keyOf(item.ref) === keyOf(open);
  return pr?.url ?? inbox.store.get().inbox?.items.find(listed)?.url;
};

/** New commits are waiting, a reviewer found some, or the PR or its diff failed to load. */
const canReload = () => {
  if (foundNewCommits(review.store.get())) return true;
  const { pr, latestHead, error } = pullRequests.store.get();
  return error !== null || diffPanel.store.get().error !== null || hasNewCommits(pr, latestHead);
};

/** The dialogs' own actions: the only ones whose keys work while a dialog is open. */
export const overlayActions: readonly Action[] = [
  {
    id: "palette.toggle",
    title: "Command palette",
    scope: "global",
    keys: ["$mod+k"],
    run: () => overlay.toggle("palette"),
  },
  {
    id: "keys.toggle",
    title: "Show key bindings",
    scope: "global",
    keys: ["?"],
    run: () => overlay.toggle("keys"),
  },
  {
    id: "overlay.close",
    title: "Close the topmost panel or dialog",
    scope: "global",
    keys: ["Escape"],
    when: overlay.isOpen,
    run: overlay.close,
  },
];

/** Before the PR's actions: Esc closes Settings first, and the PR behind it stays open. */
const settingsActions: readonly Action[] = [
  {
    id: "settings.open",
    title: "Open settings",
    scope: "global",
    keys: ["$mod+,"],
    when: () => !inSettings(),
    run: () => settings.open(),
  },
  {
    id: "settings.cancelClear",
    title: "Cancel clearing local data",
    scope: "global",
    keys: ["Escape"],
    when: settings.isAsking,
    run: settings.cancelClear,
  },
  {
    id: "settings.close",
    title: "Close settings",
    scope: "global",
    keys: ["Escape"],
    when: inSettings,
    run: settings.close,
  },
  {
    id: "settings.next",
    title: "Next settings section",
    scope: "settings",
    keys: ["ArrowDown"],
    run: () => settings.step(1),
  },
  {
    id: "settings.previous",
    title: "Previous settings section",
    scope: "settings",
    keys: ["ArrowUp"],
    run: () => settings.step(-1),
  },
  ...SECTIONS.map(({ id, label }): Action => ({
    id: `settings.open.${id}`,
    title: `Settings: ${label}`,
    scope: "global",
    run: () => settings.open(id),
  })),
  ...reviewerSettingsActions,
  ...themeActions,
  {
    id: "settings.clearData",
    title: "Clear local data",
    scope: "global",
    run: settings.askToClear,
  },
  {
    id: "keys.resetAll",
    title: "Reset all key bindings",
    scope: "global",
    when: () => Object.keys(bindings.store.get().changed).length > 0,
    run: () => {
      settings.open("keyboard"); // where the result shows
      void bindings.resetAll();
    },
  },
];

const openOnGitHub: Action = {
  id: "pr.openOnGitHub",
  title: "Open the PR on GitHub",
  scope: "pr",
  keys: ["o"],
  when: () => prUrl() !== undefined,
  run: () => window.open(prUrl(), "_blank"),
};

/** What works while the post sheet is open: its own keys, the dialogs', and `o`. */
export const sheetActions: readonly Action[] = [...overlayActions, ...postActions, openOnGitHub];

/**
 * Every action with its default keys; `bound` gives the viewer's. When two live actions share a
 * key, the first one listed runs.
 */
export const actions: readonly Action[] = [
  ...overlayActions,
  ...headerActions,
  ...settingsActions,
  ...postActions,
  ...reviewActions,
  ...diffActions,
  {
    id: "pr.next",
    title: "Next PR in the inbox",
    scope: "global",
    keys: ["J"],
    when: () => nextPr(1) !== null,
    run: () => openNextPr(1),
  },
  {
    id: "pr.previous",
    title: "Previous PR in the inbox",
    scope: "global",
    keys: ["K"],
    when: () => nextPr(-1) !== null,
    run: () => openNextPr(-1),
  },
  {
    // Before inbox.refresh: while the PR has something to reload, `R` does that instead.
    id: "pr.reload",
    title: "Reload the PR",
    scope: "pr",
    keys: ["R"],
    when: canReload,
    run: () => void reloadPullRequest(),
  },
  openOnGitHub,
  ...prScreenActions,
  {
    id: "pr.close",
    title: "Close the PR",
    scope: "pr",
    keys: ["Escape"],
    run: pullRequests.close,
  },
  {
    id: "inbox.refresh",
    title: "Refresh the inbox",
    scope: "global",
    keys: ["R"],
    run: () => void inbox.refresh(),
  },
  ...inboxActions,
  {
    id: "account.menu",
    title: "Account menu",
    scope: "global",
    run: () => overlay.open("account"),
  },
  { id: "session.signOut", title: "Sign out", scope: "global", run: () => void session.signOut() },
  ...devActions,
];

/** The actions with the keys they have now. */
export const bound = (list: readonly Action[] = actions): Action[] =>
  withKeys(list, bindings.store.get().changed);

/** An action's first binding, e.g. "$mod+k", if it has one. */
export const bindingOf = (id: string): string | undefined =>
  bound().find((action) => action.id === id)?.keys?.[0];

/** A binding as shown to the viewer, e.g. "⌘K" or "g i". */
export const labelOf = (binding: string): string => formatBinding(binding, mac).join(" ");

const SCOPES: Record<Scope, string> = {
  global: "Global",
  pr: "Pull request",
  diff: "Diff",
  thread: "Focused GitHub thread",
  drafts: "Drafts",
  editor: "Editing a draft",
  settings: "Settings sections",
};

/** The actions under their scope's name, leaving out empty scopes. */
export const byScope = (list: readonly Action[]) =>
  (Object.keys(SCOPES) as Scope[])
    .map((scope) => ({
      name: SCOPES[scope],
      actions: list.filter((action) => action.scope === scope),
    }))
    .filter((group) => group.actions.length > 0);
