// Who the viewer signed in as, and how: the `gh` login they chose, or a device
// sign-in whose token is in the token store. Plus the avatar, so the next launch
// can show it before GitHub answers. Never a token.
// See docs/internals/05_storage-and-privacy.md.
import type { AuthSource } from "@okaybox/contracts";
import { readFile, rm, writeFile } from "node:fs/promises";

export interface RememberedAccount {
  source: AuthSource;
  login: string;
  avatarUrl: string;
}

export interface AccountStore {
  read(): Promise<RememberedAccount | null>;
  write(account: RememberedAccount | null): Promise<void>;
}

const SOURCES: readonly unknown[] = ["gh-cli", "device-flow"] satisfies AuthSource[];

const parse = (text: string): RememberedAccount | null => {
  const value = JSON.parse(text) as Partial<Record<keyof RememberedAccount, unknown>> | null;
  const { source, login, avatarUrl } = value ?? {};
  return SOURCES.includes(source) && typeof login === "string" && typeof avatarUrl === "string"
    ? { source: source as AuthSource, login, avatarUrl }
    : null;
};

export function accountFile(file: string): AccountStore {
  return {
    async read() {
      try {
        return parse(await readFile(file, "utf8"));
      } catch {
        return null;
      }
    },
    async write(account) {
      if (account) await writeFile(file, JSON.stringify(account), { mode: 0o600 });
      else await rm(file, { force: true });
    },
  };
}
