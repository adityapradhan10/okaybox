import { describe, expect, it } from "vitest";

import { runCommand, searchPath } from "./runCommand.ts";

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
    expect(await runCommand("okaybox-no-such-command", [])).toBeNull();
  });
});
