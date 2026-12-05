// The app's one inbox model and its filters, bound to the real bridge.
import { useStore } from "../store.ts";
import { applyFilter, createFilterModel, isFiltered } from "./filter.ts";
import { createInboxModel } from "./inboxModel.ts";

export const inbox = createInboxModel(window.okaybox.inbox);

export const useInboxView = () => useStore(inbox.store);

export const filter = createFilterModel();

export const useInboxFilter = () => useStore(filter.store);

/** The inbox as the sidebar lists it: only the PRs the filters keep. */
export const filteredInbox = () => applyFilter(inbox.store.get().inbox, filter.store.get());

/** A filter is on: the repository shown, or one of the others. */
export const anyFilter = (): boolean =>
  isFiltered(filter.store.get()) || (inbox.store.get().inbox?.layout.only ?? null) !== null;

/** Turns every filter off, the repository shown too. */
export function clearFilters(): void {
  filter.clear();
  if (inbox.store.get().inbox?.layout.only) void inbox.showOnly(null);
}
