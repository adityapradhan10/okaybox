// Runs a CLI without a shell and resolves with its exit code and stdout.
import { cliFinder, type FindCli } from "@okaybox/reviewer-core";
import type { RunCommand } from "@okaybox/source-control-github";
import { execFile } from "node:child_process";
import path from "node:path";

// An app opened from the macOS Dock or a Linux desktop launcher doesn't get the
// login shell's PATH, so CLIs installed by Homebrew or into ~/.local/bin go
// missing. Append the usual install locations; runCommand also asks the login
// shell, for everything else (Homebrew on Linux, Nix, version managers).
const extraDirs = (home: string): string[] => [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  path.join(home, ".local", "bin"),
];

export function searchPath(current: string | undefined, home: string): string {
  const dirs = (current ?? "").split(path.delimiter).filter(Boolean);
  for (const dir of extraDirs(home)) if (!dirs.includes(dir)) dirs.push(dir);
  return dirs.join(path.delimiter);
}

/** Runs CLIs that `find` locates; null when it can't find one, or it can't start. */
export const commandRunner =
  (find: FindCli): RunCommand =>
  async (file, args) => {
    const cli = await find(file);
    if (cli === null) return null;
    return new Promise((resolve) => {
      execFile(cli.file, args, { env: cli.env, timeout: 15_000 }, (error, stdout) => {
        if (error && typeof error.code !== "number") resolve(null);
        else resolve({ code: typeof error?.code === "number" ? error.code : 0, stdout });
      });
    });
  };

export const runCommand: RunCommand = commandRunner(
  cliFinder({ ...process.env, PATH: searchPath(process.env.PATH, process.env.HOME ?? "") }),
);
