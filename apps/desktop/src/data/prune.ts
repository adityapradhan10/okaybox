// Keeps a cache folder small: deletes all but its most recently written files.
import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";

export async function keepNewest(dir: string, keep: number): Promise<void> {
  const names = await readdir(dir);
  if (names.length <= keep) return;
  const files = await Promise.all(
    names.map(async (name) => {
      const file = path.join(dir, name);
      return { file, at: (await stat(file)).mtimeMs };
    }),
  );
  const old = files.toSorted((a, b) => b.at - a.at).slice(keep);
  await Promise.all(old.map(({ file }) => rm(file, { force: true })));
}
