// Write bits on a whole tree. Checkouts are made read-only as a guard against accidents, so
// anything that deletes under userData makes the tree writable first: Node's recursive rm
// can't empty a directory without its write bit.
import { chmod, lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";

/** Adds the owner's write bit, or removes every write bit, on `root` and everything in it. */
export async function setWritable(root: string, writable: boolean): Promise<void> {
  // chmod follows a symlink, which would change a file outside the tree.
  if ((await lstat(root)).isSymbolicLink()) return;
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  const paths = entries
    .filter((entry) => !entry.isSymbolicLink())
    .map((entry) => path.join(entry.parentPath, entry.name));
  await Promise.all(
    [root, ...paths].map(async (file) => {
      const { mode } = await lstat(file);
      await chmod(file, writable ? mode | 0o200 : mode & ~0o222);
    }),
  );
}

/** Deletes a file or tree, read-only parts included. Missing is fine. */
export async function removeTree(target: string): Promise<void> {
  await setWritable(target, true).catch(() => undefined);
  await rm(target, { recursive: true, force: true });
}
