import { describe, expect, it } from "vitest";

import { gitEnv, gitVersion, runGit } from "./git.ts";

const config = (env: Record<string, string>) =>
  Object.fromEntries(
    Array.from({ length: Number(env.GIT_CONFIG_COUNT) }, (_, i) => [
      env[`GIT_CONFIG_KEY_${i}`],
      env[`GIT_CONFIG_VALUE_${i}`],
    ]),
  );

describe("gitEnv", () => {
  const from = {
    PATH: "/usr/bin",
    HOME: "/home/octo",
    LANG: "en_US.UTF-8",
    HTTPS_PROXY: "http://proxy:3128",
    GIT_DIR: "/somewhere/else",
    GIT_ASKPASS: "/usr/bin/helper",
    SSH_AUTH_SOCK: "/tmp/agent",
    GH_TOKEN: "secret",
  };

  it("starts from scratch, keeping only what doesn't change what git does", () => {
    const env = gitEnv(from, null);
    expect(env.HOME).toBe("/home/octo");
    expect(env.HTTPS_PROXY).toBe("http://proxy:3128");
    expect(env.PATH?.split(":")[0]).toBe("/usr/bin");
    for (const name of ["GIT_DIR", "GIT_ASKPASS", "SSH_AUTH_SOCK", "GH_TOKEN"]) {
      expect(env).not.toHaveProperty(name);
    }
  });

  it("switches off the viewer's config, prompts, credential helpers, hooks and fsmonitor", () => {
    const env = gitEnv(from, null);
    expect(env).toMatchObject({
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0",
    });
    expect(config(env)).toEqual({
      "credential.helper": "",
      "core.hooksPath": "/dev/null",
      "core.fsmonitor": "false",
      "gc.autoDetach": "false",
      "maintenance.autoDetach": "false",
    });
  });

  it("sends the token only as a header scoped to github.com", () => {
    const env = gitEnv(from, { login: "octo", token: "gho_abc" });
    const basic = Buffer.from("octo:gho_abc").toString("base64");
    expect(config(env)["http.https://github.com/.extraheader"]).toBe(
      `Authorization: Basic ${basic}`,
    );
    expect(Object.values(env).filter((value) => value.includes("gho_abc"))).toEqual([]);
  });
});

describe("gitVersion", () => {
  it("reads the major and minor version", () => {
    expect(gitVersion("git version 2.43.0\n")).toEqual([2, 43]);
    expect(gitVersion("git version 2.39.5 (Apple Git-154)\n")).toEqual([2, 39]);
    expect(gitVersion("")).toBeNull();
  });
});

describe("runGit", () => {
  it("resolves with the exit code and output, never rejecting", async () => {
    expect(await runGit({ args: ["--version"] })).toMatchObject({ code: 0 });
    expect((await runGit({ args: ["no-such-command"] })).code).toBeGreaterThan(0);
    const stopped = await runGit({ args: ["--version"], signal: AbortSignal.abort() });
    expect(stopped.code).toBeNull();
  });
});
