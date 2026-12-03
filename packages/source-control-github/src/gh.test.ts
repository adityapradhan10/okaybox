import { describe, expect, it } from "vitest";

import { isGitHubLogin, listGhLogins, readGhToken, type RunCommand } from "./gh.ts";

const status = (accounts: object[], host = "github.com") =>
  JSON.stringify({ hosts: { [host]: accounts } });

const runner =
  (out: { code: number; stdout: string } | null, calls: string[][] = []): RunCommand =>
  async (file, args) => {
    calls.push([file, ...args]);
    return out;
  };

// gh before 2.81 rejects `--json` on `gh auth status`: exit 1, nothing on stdout.
const byArgs =
  (version: string | null): RunCommand =>
  async (_file, args) =>
    args[0] === "--version"
      ? version === null
        ? null
        : { code: 0, stdout: `gh version ${version} (2024-01-01)\n` }
      : { code: 1, stdout: "" };

describe("listGhLogins", () => {
  it("lists github.com accounts with the active one first", async () => {
    const stdout = status([
      { login: "second", active: false, state: "success" },
      { login: "first", active: true, state: "success" },
    ]);
    expect(await listGhLogins(runner({ code: 0, stdout }))).toEqual({
      logins: ["first", "second"],
    });
  });

  it("keeps accounts gh couldn't check, since gh exits non-zero then", async () => {
    const stdout = status([{ login: "offline", active: true, state: "error" }]);
    expect(await listGhLogins(runner({ code: 1, stdout }))).toEqual({ logins: ["offline"] });
  });

  it("never asks gh for tokens", async () => {
    const calls: string[][] = [];
    await listGhLogins(runner({ code: 0, stdout: "{}" }, calls));
    expect(calls.flat()).not.toContain("--show-token");
  });

  it.each([
    ["gh is missing", null],
    [
      "only an enterprise host",
      { code: 0, stdout: status([{ login: "e", active: true }], "ghe.example.com") },
    ],
    ["hosts is null", { code: 0, stdout: "null" }],
  ])("is empty when %s", async (_case, out) => {
    expect(await listGhLogins(runner(out))).toEqual({ logins: [] });
  });

  it("drops malformed and duplicate logins", async () => {
    const stdout = status([{ login: "a" }, { login: "-flag" }, { login: 7 }, { login: "a" }]);
    expect(await listGhLogins(runner({ code: 0, stdout }))).toEqual({ logins: ["a"] });
  });

  it.each([
    ["2.45.0", "2.45.0"],
    ["1.99.9", "1.99.9"],
    ["2.80.9", "2.80.9"],
  ])("reports gh %s as too old to read", async (version, outdated) => {
    expect(await listGhLogins(byArgs(version))).toEqual({ logins: [], outdated });
  });

  it.each([["2.81.0"], ["2.103.3"], ["3.0.0"]])(
    "doesn't blame gh %s when its output isn't JSON",
    async (version) => {
      expect(await listGhLogins(byArgs(version))).toEqual({ logins: [] });
    },
  );

  it("is empty when the output isn't JSON and the version can't be read", async () => {
    expect(await listGhLogins(byArgs(null))).toEqual({ logins: [] });
  });
});

describe("readGhToken", () => {
  it("reads the token for that user on github.com", async () => {
    const calls: string[][] = [];
    const token = await readGhToken(runner({ code: 0, stdout: "gho_abc\n" }, calls), "octo");
    expect(token).toBe("gho_abc");
    expect(calls[0]).toEqual(["gh", "auth", "token", "--hostname", "github.com", "--user", "octo"]);
  });

  it.each([
    ["gh has no token for the user", { code: 1, stdout: "" }],
    ["gh is missing", null],
    ["the output is empty", { code: 0, stdout: "  \n" }],
  ])("is null when %s", async (_case, out) => {
    expect(await readGhToken(runner(out), "octo")).toBeNull();
  });

  it("refuses something that isn't a login without running gh", async () => {
    const calls: string[][] = [];
    expect(await readGhToken(runner({ code: 0, stdout: "x" }, calls), "--help")).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe("isGitHubLogin", () => {
  it.each(["octo", "octo-cat", "a1", "user_shortcode"])("accepts %s", (login) => {
    expect(isGitHubLogin(login)).toBe(true);
  });
  it.each(["", "-x", "a b", "a;b", 42, null])("rejects %s", (login) => {
    expect(isGitHubLogin(login)).toBe(false);
  });
});
