// The header's actions, which its buttons run too.
import { settings } from "../settings/session.ts";
import { canGo } from "../shell/navigation.ts";
import { diffShown, fold, navigation } from "../shell/session.ts";
import type { Action } from "./dispatch.ts";

/** The header's buttons: hide or show the sidebar, and back and forward through the places the viewer went. */
export const headerActions: readonly Action[] = [
  {
    id: "sidebar.toggle",
    title: "Hide or show the sidebar",
    scope: "global",
    keys: ["$mod+b"],
    when: () => !settings.store.get().open,
    run: () => fold.toggle(diffShown()),
  },
  {
    id: "history.back",
    title: "Go back",
    scope: "global",
    keys: ["$mod+["],
    when: () => canGo(navigation.store.get(), -1),
    run: () => navigation.go(-1),
  },
  {
    id: "history.forward",
    title: "Go forward",
    scope: "global",
    keys: ["$mod+]"],
    when: () => canGo(navigation.store.get(), 1),
    run: () => navigation.go(1),
  },
];
