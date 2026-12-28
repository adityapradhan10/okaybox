import { cliFinder } from "@okaybox/reviewer-core";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { commandRunner, runCommand, searchPath } from "./runCommand.ts";

describe("searchPath", () => {
  it("appends the usual CLI install locations once", () => {
    expect(searchPath("/usr/bin:/usr/local/bin", "/home/u")).toBe(
      "/usr/bin:/usr/local/bin:/opt/homebrew/bin:/home/u/.local/bin",
    );
  });

  it("works without a PATH", () => {
    expect(searchPath(undefined, "/h")).toBe("/opt/homebrew/bin:/usr/local/bin:/h/.local/bin");
  });
});

describe("runCommand", () => {
  it("returns stdout and the exit code", async () => {
    expect(await runCommand("node", ["-e", "process.stdout.write('hi')"])).toEqual({
      code: 0,
      stdout: "hi",
    });
    expect(await runCommand("node", ["-e", "process.stdout.write('x'); process.exit(3)"])).toEqual({
      code: 3,
      stdout: "x",
    });
  });

  it("returns null when the command doesn't exist", async () => {
    // No SHELL, so this never runs the developer's own login shell and its rc files.
    const run = commandRunner(cliFinder({ PATH: process.env.PATH }));
    expect(await run("okaybox-no-such-command", [])).toBeNull();
  });
});

describe("commandRunner", () => {
  it("runs a CLI found only on the login shell's PATH", async () => {
    // Homebrew on Linux, say: a launcher's PATH lacks it, the user's profile adds it.
    const home = await mkdtemp(path.join(tmpdir(), "okaybox-run-"));
    try {
      const bin = path.join(home, "linuxbrew", "bin");
      await mkdir(bin, { recursive: true });
      await writeFile(path.join(bin, "okaybox-fake-gh"), "#!/bin/sh\nprintf signed-in\n", {
        mode: 0o755,
      });
      await writeFile(path.join(home, ".profile"), `export PATH="${bin}:$PATH"\n`);
      const run = commandRunner(cliFinder({ PATH: "/usr/bin:/bin", HOME: home, SHELL: "/bin/sh" }));
      expect(await run("okaybox-fake-gh", [])).toEqual({ code: 0, stdout: "signed-in" });
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });

  it("returns null when no PATH has the CLI", async () => {
    const run = commandRunner(async () => null);
    expect(await run("gh", [])).toBeNull();
  });
});
