// "Clear local data": signs the viewer out, deletes everything okaybox wrote
// under userData, and clears the window's web storage and cache.
// See docs/internals/05_storage-and-privacy.md.
import path from "node:path";

import { removeTree } from "./fileModes.ts";

export interface LocalDataDeps {
  userData: string;
  /** Forgets the viewer and deletes a stored device-flow token. */
  signOut(): Promise<unknown>;
  /**
   * Runs `remove` while no inbox refresh, setting, diff or git work can write, and drops what
   * they hold.
   */
  withoutWrites(remove: () => Promise<void>): Promise<void>;
  /** Clears Chromium's storage and cache for the app window. */
  clearBrowserData(): Promise<void>;
}

/** Everything okaybox keeps under userData, from the storage layout. */
const OWNED = [
  "account.json",
  "auth",
  "settings.json",
  "cached",
  "reviews",
  "drafts",
  "gists",
  "discarded",
  "posting",
  "checkouts",
];

export async function clearLocalData(deps: LocalDataDeps): Promise<void> {
  await deps.signOut();
  await deps.withoutWrites(async () => {
    await Promise.all(OWNED.map((name) => removeTree(path.join(deps.userData, name))));
  });
  await deps.clearBrowserData();
}
