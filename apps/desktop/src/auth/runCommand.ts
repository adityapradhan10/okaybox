// Runs a CLI without a shell and resolves with its exit code and stdout.
import type { RunCommand } from "@okaybox/source-control-github";
import { execFile } from "node:child_process";
import path from "node:path";

// An app opened from the macOS Dock or a Linux desktop launcher doesn't get the
// login shell's PATH, so CLIs installed by Homebrew or into ~/.local/bin go
// missing. Append the usual install locations.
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

export const runCommand: RunCommand = (file, args) =>
  new Promise((resolve) => {
    const env = { ...process.env, PATH: searchPath(process.env.PATH, process.env.HOME ?? "") };
    execFile(file, args, { env, timeout: 15_000 }, (error, stdout) => {
      if (error && typeof error.code !== "number") resolve(null);
      else resolve({ code: typeof error?.code === "number" ? error.code : 0, stdout });
    });
  });
