import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setWritable } from "./fileModes.ts";
import { clearLocalData } from "./localData.ts";

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "okaybox-data-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("clearLocalData", () => {
  it("signs out, deletes okaybox's files and clears browser data, in that order", async () => {
    await writeFile(path.join(dir, "settings.json"), "{}");
    await writeFile(path.join(dir, "account.json"), "{}");
    await mkdir(path.join(dir, "drafts", "acme"), { recursive: true });
    await mkdir(path.join(dir, "cached"));
    await writeFile(path.join(dir, "cached", "inbox-octo.json"), "{}");
    await writeFile(path.join(dir, "Preferences"), "{}");
    const steps: string[] = [];
    await clearLocalData({
      userData: dir,
      signOut: async () => steps.push("sign out"),
      withoutWrites: async (remove) => {
        steps.push("hold writes");
        await remove();
      },
      clearBrowserData: async () => {
        steps.push(`browser data, files left: ${(await readdir(dir)).join(",")}`);
      },
    });
    expect(steps).toEqual(["sign out", "hold writes", "browser data, files left: Preferences"]);
  });

  it("deletes read-only checkouts too", async () => {
    const worktree = path.join(dir, "checkouts", "github.com", "acme", "app", "abc");
    await mkdir(worktree, { recursive: true });
    await writeFile(path.join(worktree, "a.txt"), "");
    await setWritable(path.join(dir, "checkouts"), false);
    await clearLocalData({
      userData: dir,
      signOut: async () => undefined,
      withoutWrites: (remove) => remove(),
      clearBrowserData: async () => undefined,
    });
    expect(await readdir(dir)).toEqual([]);
  });
});
