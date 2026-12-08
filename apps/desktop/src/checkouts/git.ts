// Runs git for checkouts. The environment is built from scratch for every child, so the
// viewer's git config, hooks, credential helpers and GIT_* variables never apply, and the
// GitHub token reaches only the one child that is given it, as a header in its environment:
// never in argv, a remote URL, a config file or a log. See docs/internals/03_reviewers.md#checkouts.
import { execFile } from "node:child_process";

import { searchPath } from "../auth/runCommand.ts";

export interface GitAuth {
  login: string;
  token: string;
}

export interface GitRun {
  args: string[];
  /** Given only to a git child that may reach github.com. */
  auth?: GitAuth | null;
  signal?: AbortSignal;
}

interface GitOutput {
  /** Null when git couldn't be started at all. */
  code: number | null;
  stdout: string;
  stderr: string;
}

export type RunGit = (run: GitRun) => Promise<GitOutput>;

/** Needed for GIT_CONFIG_COUNT. */
export const MIN_GIT = [2, 31] as const;

// Locale, temp dir, proxies and CA bundles; nothing that changes what git does.
const KEPT = [
  "HOME",
  "LANG",
  "LC_ALL",
  "TMPDIR",
  "http_proxy",
  "https_proxy",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "all_proxy",
  "ALL_PROXY",
  "no_proxy",
  "NO_PROXY",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
];

export function gitEnv(from: NodeJS.ProcessEnv, auth: GitAuth | null): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of KEPT) {
    const value = from[name];
    if (value !== undefined) env[name] = value;
  }
  env.PATH = searchPath(from.PATH, from.HOME ?? "");
  // Env config outranks the repo's own config, so a tampered repo can't turn these back on.
  const config: [string, string][] = [
    ["credential.helper", ""],
    ["core.hooksPath", "/dev/null"],
    ["core.fsmonitor", "false"],
    // An automatic gc runs inside this child, never as a process left behind.
    ["gc.autoDetach", "false"],
    ["maintenance.autoDetach", "false"],
  ];
  if (auth) {
    const basic = Buffer.from(`${auth.login}:${auth.token}`).toString("base64");
    config.push(["http.https://github.com/.extraheader", `Authorization: Basic ${basic}`]);
  }
  env.GIT_CONFIG_GLOBAL = "/dev/null";
  env.GIT_CONFIG_NOSYSTEM = "1";
  env.GIT_TERMINAL_PROMPT = "0";
  env.GIT_CONFIG_COUNT = String(config.length);
  config.forEach(([key, value], index) => {
    env[`GIT_CONFIG_KEY_${index}`] = key;
    env[`GIT_CONFIG_VALUE_${index}`] = value;
  });
  return env;
}

export const runGit: RunGit = ({ args, auth, signal }) =>
  new Promise((resolve) => {
    const options = {
      env: gitEnv(process.env, auth ?? null),
      signal,
      timeout: 10 * 60_000,
      maxBuffer: 16 * 1024 * 1024,
    };
    execFile("git", args, options, (error, stdout, stderr) => {
      if (!error) resolve({ code: 0, stdout, stderr });
      else if (typeof error.code === "number") resolve({ code: error.code, stdout, stderr });
      // Killed, timed out or not found. The message names the command, never the env.
      else resolve({ code: null, stdout, stderr: stderr || error.message });
    });
  });

/** The `[major, minor]` in `git --version` output, or null. */
export function gitVersion(output: string): [number, number] | null {
  const match = /git version (\d+)\.(\d+)/.exec(output);
  return match ? [Number(match[1]), Number(match[2])] : null;
}
