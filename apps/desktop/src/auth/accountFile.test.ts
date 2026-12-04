import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { accountFile } from "./accountFile.ts";

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "okaybox-account-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const account = { source: "gh-cli" as const, login: "octo", avatarUrl: "https://avatars/octo" };

describe("accountFile", () => {
  it("round-trips the account, readable only by the user", async () => {
    const file = path.join(dir, "account.json");
    await accountFile(file).write(account);
    expect(await accountFile(file).read()).toEqual(account);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it("round-trips a device sign-in", async () => {
    const file = path.join(dir, "account.json");
    await accountFile(file).write({ ...account, source: "device-flow" });
    expect(await accountFile(file).read()).toEqual({ ...account, source: "device-flow" });
  });

  it("deletes the file when the account is cleared", async () => {
    const file = path.join(dir, "account.json");
    await accountFile(file).write(account);
    await accountFile(file).write(null);
    await expect(readFile(file)).rejects.toThrow();
  });

  it.each([
    ["missing", null],
    ["not JSON", "{"],
    ["the wrong shape", JSON.stringify({ source: "token", login: "octo", avatarUrl: "x" })],
    ["null", "null"],
  ])("reads nothing when the file is %s", async (_case, text) => {
    const file = path.join(dir, "account.json");
    if (text !== null) await writeFile(file, text);
    expect(await accountFile(file).read()).toBeNull();
  });
});
