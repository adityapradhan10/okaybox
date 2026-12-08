// Finds a reviewer CLI. An app opened from the macOS Dock or a Linux launcher doesn't get the login
// shell's PATH, so a CLI in ~/.local/bin or an npm prefix goes missing. When the app's own PATH
// doesn't have it, ask the viewer's login shell for its PATH once and look there.
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import path from "node:path";

import { readCli, type Env } from "./process.ts";

/** A CLI found on disk, and the environment to run it with. */
export interface Cli {
  file: string;
  env: Env;
}

export type FindCli = (name: string) => Promise<Cli | null>;

const MARKER = "__okaybox_path__";

async function isExecutable(file: string): Promise<boolean> {
  try {
    await access(file, constants.X_OK);
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

async function findIn(name: string, searchPath: string | undefined): Promise<string | null> {
  for (const dir of (searchPath ?? "").split(path.delimiter)) {
    if (!path.isAbsolute(dir)) continue;
    const file = path.join(dir, name);
    if (await isExecutable(file)) return file;
  }
  return null;
}

/** The login shell's PATH. Interactive, since many setups add to PATH only in their rc file. */
async function loginPath(env: Env): Promise<string | null> {
  const shell = env.SHELL;
  if (shell === undefined || !path.isAbsolute(shell)) return null;
  // A fixed script, no input from anywhere: printed after a marker, since rc files may print too.
  const out = await readCli({
    file: shell,
    args: ["-ilc", `printf '${MARKER}%s' "$PATH"`],
    env,
    timeoutMs: 5_000,
    // An interactive shell would otherwise take over the terminal a dev run started from.
    detached: true,
  });
  const at = out.stdout.lastIndexOf(MARKER);
  return at === -1 ? null : out.stdout.slice(at + MARKER.length).trim();
}

/** A finder over `env`; it asks the login shell until it answers once. */
export function cliFinder(env: Env): FindCli {
  let login: Promise<string | null> | undefined;
  return async (name) => {
    const own = await findIn(name, env.PATH);
    if (own !== null) return { file: own, env };
    login ??= loginPath(env);
    const shellPath = await login;
    // A shell that timed out or printed nothing gets asked again next time.
    if (shellPath === null) login = undefined;
    const file = await findIn(name, shellPath ?? undefined);
    return file === null ? null : { file, env: { ...env, PATH: shellPath ?? "" } };
  };
}

/** Finds CLIs for this process. */
export const findCli: FindCli = cliFinder(process.env);
