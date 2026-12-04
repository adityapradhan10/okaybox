// The last inbox per viewer, on disk under userData/cached, so launch can show
// it before any network call. Safe to delete at any time.
// See docs/internals/05_storage-and-privacy.md.
import type { InboxItem } from "@okaybox/contracts";
import { isGitHubLogin, type OrgAccessEntry } from "@okaybox/source-control-github";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export interface CachedInbox {
  /** Before hidden orgs are left out. */
  items: InboxItem[];
  orgs: OrgAccessEntry[];
  /** When the items were fetched from GitHub. */
  refreshedAt: number;
}

export interface InboxCache {
  read(login: string): Promise<CachedInbox | null>;
  write(login: string, inbox: CachedInbox): Promise<void>;
}

/** Bump when the stored shape changes; older files are ignored and replaced. */
const VERSION = 3;

const isItem = (value: unknown): value is InboxItem => {
  const item = value as Partial<InboxItem> | null;
  return (
    typeof item?.ref?.number === "number" &&
    typeof item.requestedAt === "string" &&
    Array.isArray(item.reviewers) &&
    Array.isArray(item.assignees)
  );
};

const ACCESS: readonly unknown[] = ["ok", "needs-approval", "needs-sso"];

const isOrg = (value: unknown): value is OrgAccessEntry => {
  const org = value as Partial<OrgAccessEntry> | null;
  return typeof org?.login === "string" && ACCESS.includes(org.access);
};

const listOf = <T>(value: unknown, is: (entry: unknown) => entry is T): value is T[] =>
  Array.isArray(value) && value.every(is);

const parse = (text: string, login: string): CachedInbox | null => {
  const value = JSON.parse(text) as Record<string, unknown> | null;
  if (value?.version !== VERSION || value.login !== login) return null;
  const { items, orgs, refreshedAt } = value;
  return listOf(items, isItem) && listOf(orgs, isOrg) && typeof refreshedAt === "number"
    ? { items, orgs, refreshedAt }
    : null;
};

export function inboxCache(dir: string): InboxCache {
  // Logins are checked so a name can never point outside the cache directory.
  const fileOf = (login: string) =>
    isGitHubLogin(login) ? path.join(dir, `inbox-${login}.json`) : null;
  return {
    async read(login) {
      const file = fileOf(login);
      if (!file) return null;
      try {
        return parse(await readFile(file, "utf8"), login);
      } catch {
        return null;
      }
    },
    async write(login, inbox) {
      const file = fileOf(login);
      if (!file) return;
      await mkdir(dir, { recursive: true, mode: 0o700 });
      // Write then rename, so a crash mid-write never leaves half a file.
      const temp = `${file}.tmp`;
      await writeFile(temp, JSON.stringify({ version: VERSION, login, ...inbox }), { mode: 0o600 });
      await rename(temp, file);
    },
  };
}
