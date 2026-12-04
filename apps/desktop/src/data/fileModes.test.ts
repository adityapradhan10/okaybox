import { mkdir, mkdtemp, readdir, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { removeTree, setWritable } from "./fileModes.ts";

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "okaybox-modes-"));
});
afterEach(() => removeTree(dir));

describe("setWritable and removeTree", () => {
  it("makes a tree read-only, keeping execute bits, and deletes it anyway", async () => {
    const tree = path.join(dir, "tree");
    await mkdir(path.join(tree, "src"), { recursive: true });
    await writeFile(path.join(tree, "src", "run.sh"), "", { mode: 0o755 });
    await setWritable(tree, false);
    expect((await stat(path.join(tree, "src", "run.sh"))).mode & 0o777).toBe(0o555);
    expect((await stat(path.join(tree, "src"))).mode & 0o222).toBe(0);
    await expect(writeFile(path.join(tree, "src", "new"), "")).rejects.toThrow();
    await removeTree(tree);
    expect(await readdir(dir)).toEqual([]);
  });

  it("leaves a symlink's target alone", async () => {
    const target = path.join(dir, "target");
    await writeFile(target, "", { mode: 0o644 });
    await symlink(target, path.join(dir, "link"));
    await setWritable(path.join(dir, "link"), false);
    expect((await stat(target)).mode & 0o777).toBe(0o644);
  });

  it("is fine with a path that isn't there", async () => {
    await expect(removeTree(path.join(dir, "missing"))).resolves.toBeUndefined();
  });
});
