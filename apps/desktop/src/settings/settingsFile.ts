// settings.json under userData: the viewer's choices.
// See docs/internals/05_storage-and-privacy.md.
import { THEMES, type InboxLayout, type KeyBindings, type Theme } from "@okaybox/contracts";
import { readFile, writeFile } from "node:fs/promises";

export interface Settings {
  /** Org logins whose pull requests stay out of the inbox. */
  hiddenOrgs: string[];
  /** The key bindings the viewer changed. */
  keys: KeyBindings;
  /** Ids of the reviewers the viewer turned off. */
  reviewersOff: string[];
  /** The sidebar's layout. */
  inbox: InboxLayout;
  /** The window's colours. */
  theme: Theme;
}

export interface SettingsStore {
  read(): Promise<Settings>;
  write(settings: Settings): Promise<void>;
}

export const DEFAULT_LAYOUT: InboxLayout = { showOwn: true, collapsed: [], only: null };

const DEFAULTS: Settings = {
  hiddenOrgs: [],
  keys: {},
  reviewersOff: [],
  inbox: DEFAULT_LAYOUT,
  theme: "system",
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isKey = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && value.length > 0 && value.length <= 64);

/** Whether a value from the renderer is safe to save as the viewer's key bindings. */
export const isKeyBindings = (value: unknown): value is KeyBindings =>
  isObject(value) && Object.keys(value).length <= 500 && Object.values(value).every(isKey);

/** `owner/repo`, as GitHub spells it. */
const isRepo = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 201 && /^[\w.-]+\/[\w.-]+$/.test(value);

const isRepos = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= 500 && value.every(isRepo);

/** Whether a value from the renderer is a change to the sidebar's layout. */
export function isLayoutChange(value: unknown): value is Partial<InboxLayout> {
  if (!isObject(value)) return false;
  const { showOwn, collapsed, only, ...rest } = value;
  return (
    Object.keys(rest).length === 0 &&
    (showOwn === undefined || typeof showOwn === "boolean") &&
    (collapsed === undefined || isRepos(collapsed)) &&
    (only === undefined || only === null || isRepo(only))
  );
}

const parseLayout = (layout: unknown): InboxLayout => {
  if (!isObject(layout)) return DEFAULT_LAYOUT;
  const { showOwn, collapsed, only } = layout;
  return {
    showOwn: typeof showOwn === "boolean" ? showOwn : DEFAULT_LAYOUT.showOwn,
    collapsed: Array.isArray(collapsed) ? collapsed.filter(isRepo) : [],
    only: isRepo(only) ? only : null,
  };
};
/** Whether a value from the renderer is one of the themes. */
export const isTheme = (value: unknown): value is Theme => THEMES.some((theme) => theme === value);

const parseStrings = (list: unknown): string[] =>
  Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : [];

const parseKeys = (keys: unknown): KeyBindings =>
  isObject(keys)
    ? Object.fromEntries(
        Object.entries(keys).filter((entry): entry is [string, string | null] => isKey(entry[1])),
      )
    : {};

const parse = (text: string): Settings => {
  const { hiddenOrgs, keys, reviewersOff, inbox, theme } = (JSON.parse(text) ?? {}) as Record<
    string,
    unknown
  >;
  return {
    hiddenOrgs: parseStrings(hiddenOrgs),
    keys: parseKeys(keys),
    reviewersOff: parseStrings(reviewersOff),
    inbox: parseLayout(inbox),
    theme: isTheme(theme) ? theme : "system",
  };
};

export function settingsFile(file: string): SettingsStore {
  return {
    async read() {
      try {
        return parse(await readFile(file, "utf8"));
      } catch {
        return DEFAULTS;
      }
    },
    async write(settings) {
      await writeFile(file, JSON.stringify(settings), { mode: 0o600 });
    },
  };
}
