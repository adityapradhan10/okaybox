// The app's one history of places and sidebar fold, bound to the real PR and Settings models.
import { diffPanel } from "../diff/session.ts";
import { pullRequests } from "../pr/session.ts";
import { settings } from "../settings/session.ts";
import { useStore } from "../store.ts";
import { createFold, isFolded } from "./fold.ts";
import { createNavigation } from "./navigation.ts";

export const navigation = createNavigation({ pr: pullRequests, settings });

export const useHistoryView = () => useStore(navigation.store);

export const fold = createFold();

/** The diff shows beside the open PR, unless Settings covers both. */
export const diffShown = (): boolean =>
  diffPanel.store.get().open && pullRequests.store.get().pr !== null && !settings.store.get().open;

/** Whether the sidebar is hidden, given whether the diff shows. */
export const useFolded = (diff: boolean): boolean => isFolded(useStore(fold.store), diff);
