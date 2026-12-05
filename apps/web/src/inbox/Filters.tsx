// The sidebar's filter button, a menu of repository, author, reviewer and assignee, and the filters
// that are on, as chips under the header. Each chip removes its filter; Clear removes them all.
import type { Inbox } from "@okaybox/contracts";

import { bindingOf } from "../keyboard/registry.ts";
import { Chip } from "../ui/Chip.tsx";
import { IconButton } from "../ui/IconButton.tsx";
import { Menu, SEPARATOR, type Entry } from "../ui/Menu.tsx";
import { FILTER_NAMES, valueLabel, type FilterKey, type InboxFilter } from "./filter.ts";
import { choices, SECTION_NAMES, viewerLogin, type Section } from "./filterChoices.ts";
import styles from "./Inbox.module.css";
import { anyFilter, clearFilters, filter as model, inbox as inboxModel } from "./session.ts";

const SECTIONS: readonly Section[] = ["repo", "author", "reviewer", "assignee"];

function entries(inbox: Inbox | null, filter: InboxFilter): Entry[] {
  const all = choices(inbox, filter);
  const sections = SECTIONS.filter((section) => all[section].length > 0).map((section): Entry => ({
    label: SECTION_NAMES[section],
    detail: all[section].find((choice) => choice.checked)?.label,
    items: all[section].map((choice) => ({
      label: choice.label,
      checked: choice.checked,
      onSelect: choice.pick,
    })),
  }));
  const clear: Entry = {
    label: "Clear filters",
    binding: bindingOf("inbox.clearFilters"),
    disabled: !anyFilter(),
    onSelect: clearFilters,
  };
  return [...sections, SEPARATOR, clear];
}

export function FilterMenu({ inbox, filter }: { inbox: Inbox | null; filter: InboxFilter }) {
  return (
    <Menu
      align="end"
      trigger={
        <IconButton
          icon="filter"
          label="Filter"
          action="inbox.filter"
          disabled={(inbox?.items.length ?? 0) === 0}
        />
      }
      items={entries(inbox, filter)}
    />
  );
}

const KEYS: readonly FilterKey[] = ["author", "reviewer", "assignee"];

interface On {
  name: string;
  value: string;
  remove(): void;
}

/** The filters that are on, the repository first. */
function filtersOn(inbox: Inbox | null, filter: InboxFilter): On[] {
  const only = inbox?.layout.only;
  const viewer = viewerLogin();
  const repo: On[] = only
    ? [{ name: "Repository", value: only, remove: () => void inboxModel.showOnly(null) }]
    : [];
  const rest = KEYS.flatMap((key): On[] => {
    const value = filter[key];
    if (value === null) return [];
    return [
      {
        name: FILTER_NAMES[key],
        value: valueLabel(value, viewer),
        remove: () => model.toggle(key, null),
      },
    ];
  });
  return [...repo, ...rest];
}

export function FilterChips({ inbox, filter }: { inbox: Inbox | null; filter: InboxFilter }) {
  const on = filtersOn(inbox, filter);
  if (on.length === 0) return null;
  return (
    <div className={styles.chips} role="group" aria-label="Filters">
      {on.map((chip) => (
        <Chip key={chip.name} name={chip.name} value={chip.value} onRemove={chip.remove} />
      ))}
      <button type="button" className={styles.clear} onClick={clearFilters}>
        Clear
      </button>
    </div>
  );
}
