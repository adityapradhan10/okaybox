import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { cliFinder } from "./cli.ts";

let home: string;

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "okaybox-cli-"));
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

/** Puts a file named `name` in `dir` under the temp home. */
async function place(dir: string, name: string, mode = 0o755): Promise<string> {
  const folder = path.join(home, dir);
  await mkdir(folder, { recursive: true });
  const file = path.join(folder, name);
  await writeFile(file, "#!/bin/sh\n");
  await chmod(file, mode);
  return folder;
}

describe("cliFinder", () => {
  it("finds a CLI on the app's own PATH and runs it with the app's environment", async () => {
    const bin = await place("bin", "claude");
    const env = { PATH: `relative/bin${path.delimiter}${bin}`, HOME: home };
    expect(await cliFinder(env)("claude")).toEqual({ file: path.join(bin, "claude"), env });
  });

  it("skips files that aren't executable, and directories", async () => {
    const plain = await place("plain", "claude", 0o644);
    await mkdir(path.join(home, "dir", "claude"), { recursive: true });
    const env = { PATH: [plain, path.join(home, "dir")].join(path.delimiter) };
    expect(await cliFinder(env)("claude")).toBeNull();
  });

  it("asks the login shell for its PATH once, and runs the CLI with it", async () => {
    const bin = await place("local/bin", "claude");
    // A login shell reads ~/.profile; count how often it does.
    await writeFile(
      path.join(home, ".profile"),
      `echo read >> "$HOME/reads"\necho noise\nexport PATH="${bin}:$PATH"\n`,
    );
    const find = cliFinder({ PATH: "/usr/bin:/bin", HOME: home, SHELL: "/bin/sh" });

    const found = await find("claude");
    expect(found?.file).toBe(path.join(bin, "claude"));
    expect(found?.env.PATH?.split(path.delimiter)[0]).toBe(bin);
    expect(found?.env.HOME).toBe(home);

    expect(await find("codex")).toBeNull();
    expect(await readFile(path.join(home, "reads"), "utf8")).toBe("read\n");
  });

  it("asks the login shell again when it gave no PATH", async () => {
    await writeFile(path.join(home, ".profile"), `echo read >> "$HOME/reads"\nexit 1\n`);
    const find = cliFinder({ PATH: "/usr/bin:/bin", HOME: home, SHELL: "/bin/sh" });
    expect(await find("claude")).toBeNull();
    expect(await find("claude")).toBeNull();
    expect(await readFile(path.join(home, "reads"), "utf8")).toBe("read\nread\n");
  });

  it("finds nothing without a usable shell", async () => {
    expect(await cliFinder({ PATH: "/nowhere" })("claude")).toBeNull();
    expect(await cliFinder({ PATH: "/nowhere", SHELL: "sh" })("claude")).toBeNull();
  });
});
