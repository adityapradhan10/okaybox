// The PR screen's tabs, header and merge box, part of the registry: go to a tab, show the line
// breakdown, open the checks, copy the branch or the head commit.
import { copyText } from "../pr/copy.ts";
import { pullRequests } from "../pr/session.ts";
import { PR_TABS, prScreen, showLines, showTab, toggleChecks } from "../pr/tabs.ts";
import { gists } from "../review/session.ts";
import type { Action } from "./dispatch.ts";

const shownPr = () => pullRequests.store.get().pr;

const tabs = PR_TABS.map(({ value, label, key }): Action => ({
  id: `pr.tab.${value}`,
  title: `Go to ${label}`,
  scope: "pr",
  keys: [key],
  run: () => showTab(value),
}));

export const prScreenActions: readonly Action[] = [
  ...tabs,
  {
    id: "pr.lineBreakdown",
    title: "Show line breakdown",
    scope: "pr",
    keys: ["L"],
    when: () => shownPr() !== null,
    run: () => showLines(!prScreen.get().linesOpen),
  },
  {
    // Before pr.close, which shares Esc.
    id: "pr.lineBreakdown.hide",
    title: "Hide line breakdown",
    scope: "pr",
    keys: ["Escape"],
    when: () => prScreen.get().linesOpen,
    run: () => showLines(false),
  },
  {
    id: "pr.toggleChecks",
    title: "Show or hide every check",
    scope: "pr",
    keys: ["C"],
    when: () => (shownPr()?.merge.checkRuns.length ?? 0) > 0,
    run: toggleChecks,
  },
  {
    id: "pr.copyBranch",
    title: "Copy the branch name",
    scope: "pr",
    keys: ["b"],
    when: () => shownPr() !== null,
    run: () => void copyText(shownPr()?.headRef ?? ""),
  },
  {
    id: "pr.copyHead",
    title: "Copy the head commit's SHA",
    scope: "pr",
    keys: ["B"],
    when: () => shownPr() !== null,
    run: () => void copyText(shownPr()?.headSha ?? ""),
  },
  {
    id: "gist.switch",
    title: "Show the other reviewer's summary",
    scope: "pr",
    keys: ["g g"],
    when: () => gists.store.get().gists.length > 1,
    run: gists.switch,
  },
];
