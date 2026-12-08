// The AI review section's actions, part of the registry. Listed before the diff's, so Enter and Esc
// act on an open picker or a draft being edited first. A reviewer's actions go by its place in the
// list, never by name: their titles say the name once it's known.
import { canShowInDiff, moveDraft, showInDiff } from "../review/diffDrafts.ts";
import { review } from "../review/session.ts";
import {
  approvableIn,
  canChoose,
  decidableIn,
  detailsOf,
  hiddenIn,
  installedIn,
  neighbourIn,
  outdatedIn,
  restorableIn,
  runningIn,
} from "../review/view.ts";
import { pullRequests } from "../pr/session.ts";
import { showTab } from "../pr/tabs.ts";
import { compareActions } from "./compareActions.ts";
import type { Action } from "./dispatch.ts";

const view = () => review.store.get();
const picking = () => view().picker !== null;

/** How many reviewers get their own key and palette entries. Tab and Space reach any others. */
const SLOTS = [0, 1, 2];

const slotName = (slot: number, label: string | undefined) => label ?? `reviewer ${slot + 1}`;

const pickerRow = (slot: number) => {
  const reviewer = picking() ? installedIn(view())[slot] : undefined;
  return reviewer && canChoose(view(), reviewer) ? reviewer : undefined;
};

const slotActions = SLOTS.flatMap((slot): Action[] => {
  const run = () => view().runs[slot];
  return [
    {
      id: `reviewers.choose.${slot + 1}`,
      get title() {
        return `Choose ${slotName(slot, installedIn(view())[slot]?.label)}, or leave it out`;
      },
      scope: "pr",
      keys: [String(slot + 1)],
      when: () => pickerRow(slot) !== undefined,
      run: () => {
        const reviewer = pickerRow(slot);
        if (reviewer) review.toggleReviewer(reviewer.id);
      },
    },
    {
      id: `reviewers.stop.${slot + 1}`,
      get title() {
        return `Stop ${slotName(slot, run()?.label)}`;
      },
      scope: "pr",
      when: () => run()?.status === "running",
      run: () => void review.stop(run()?.id ?? ""),
    },
    {
      id: `reviewers.details.${slot + 1}`,
      get title() {
        return `Show or hide the files or output of ${slotName(slot, run()?.label)}'s run`;
      },
      scope: "pr",
      when: () => {
        const shown = run();
        return shown !== undefined && detailsOf(shown) !== null;
      },
      run: () => review.toggleDetails(run()?.id ?? ""),
    },
  ];
});

/** Focus is in the comment being written. */
const inComposer = () => document.activeElement?.closest("[data-part=composer]") != null;

/** The draft whose row in the list has focus, if the diff can show it. */
function focusedInList() {
  const row = document.activeElement?.closest<HTMLElement>("[data-place=list][data-draft]");
  const draft = view().drafts?.find(({ id }) => id === row?.dataset.draft);
  return draft && canShowInDiff(draft) ? draft : undefined;
}

const editorActions: readonly Action[] = [
  {
    id: "comment.save",
    title: "Add your comment as a draft",
    scope: "editor",
    keys: ["$mod+Enter"],
    when: inComposer,
    run: () => void review.saveComment(),
  },
  {
    id: "comment.cancel",
    title: "Cancel your comment",
    scope: "editor",
    keys: ["Escape"],
    when: inComposer,
    run: review.cancelComment,
  },
  {
    id: "drafts.saveEdit",
    title: "Save the draft's text",
    scope: "editor",
    keys: ["$mod+Enter"],
    run: () => void review.saveEdit(),
  },
  {
    id: "drafts.cancelEdit",
    title: "Cancel editing the draft",
    scope: "editor",
    keys: ["Escape"],
    run: review.cancelEdit,
  },
];

/** A draft behind the open picker never changes from the keyboard. */
const decidable = () => !picking() && decidableIn(view()) !== undefined;

const draftActions: readonly Action[] = [
  {
    id: "drafts.next",
    title: "Next draft",
    scope: "drafts",
    keys: ["f"],
    when: () => !picking() && neighbourIn(view(), 1) !== undefined,
    run: () => moveDraft(1),
  },
  {
    id: "drafts.previous",
    title: "Previous draft",
    scope: "drafts",
    keys: ["F"],
    when: () => !picking() && neighbourIn(view(), -1) !== undefined,
    run: () => moveDraft(-1),
  },
  {
    // Before diff.open: Enter on a draft opens the diff at its lines.
    id: "drafts.showInDiff",
    title: "Show the draft in the diff",
    scope: "drafts",
    keys: ["Enter"],
    when: () => !picking() && focusedInList() !== undefined,
    run: () => {
      const draft = focusedInList();
      if (draft) showInDiff(draft);
    },
  },
  {
    id: "drafts.edit",
    title: "Edit the draft",
    scope: "drafts",
    keys: ["e"],
    when: decidable,
    run: review.edit,
  },
  {
    id: "drafts.approve",
    title: "Approve the draft, or take the approval back",
    scope: "drafts",
    keys: ["y"],
    when: () => !picking() && approvableIn(view()) !== undefined,
    run: () => void review.approve(),
  },
  {
    id: "drafts.discard",
    title: "Discard the draft",
    scope: "drafts",
    keys: ["d"],
    when: decidable,
    run: () => void review.discard(),
  },
  {
    id: "drafts.restore",
    title: "Restore the hidden draft, or the last one discarded",
    scope: "drafts",
    keys: ["u"],
    when: () => !picking() && restorableIn(view()) !== undefined,
    run: () => void review.restore(),
  },
  {
    id: "drafts.toggleHidden",
    title: "Show or hide the hidden drafts",
    scope: "drafts",
    keys: ["h"],
    when: () => !picking() && hiddenIn(view()).length > 0,
    run: review.toggleHidden,
  },
  {
    id: "drafts.toggleOutdated",
    title: "Show or hide the outdated drafts",
    scope: "drafts",
    keys: ["O"],
    when: () => !picking() && outdatedIn(view()).length > 0,
    run: review.toggleOutdated,
  },
];

export const reviewActions: readonly Action[] = [
  {
    id: "reviewers.start",
    title: "Run the chosen reviewers",
    scope: "pr",
    keys: ["Enter"],
    when: picking,
    run: () => void review.run(),
  },
  {
    id: "reviewers.closePicker",
    title: "Close the reviewer picker",
    scope: "pr",
    keys: ["Escape"],
    when: picking,
    run: review.closePicker,
  },
  {
    id: "reviewers.pick",
    title: "Run reviewers",
    scope: "pr",
    keys: ["r"],
    when: () => pullRequests.store.get().pr !== null,
    // The picker opens on the Overview, with the AI review.
    run: () => {
      if (picking()) return review.closePicker();
      showTab("overview");
      void review.openPicker();
    },
  },
  {
    id: "reviewers.stopAll",
    title: "Stop all reviewers",
    scope: "pr",
    keys: ["S"],
    when: () => runningIn(view()).length > 0,
    run: () => void review.stopAll(),
  },
  ...slotActions,
  ...editorActions,
  // Before the drafts': Enter shows the wording in the compare view, not the diff.
  ...compareActions,
  ...draftActions,
];
