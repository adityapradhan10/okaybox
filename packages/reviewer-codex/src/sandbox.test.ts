// Reading the sandbox probe's exit. The probe itself runs against the fake `codex` in
// adapter.test.ts.
import { describe, expect, it } from "vitest";

import { limitOf, PROBE_ARGS } from "./sandbox.ts";

const exit = (code: number | null, stderr = "", more = {}) => ({ code, stderr, ...more });

describe("Codex sandbox probe", () => {
  it("runs one read-only command, nothing else", () => {
    expect(PROBE_ARGS.slice(0, 4)).toEqual(["sandbox", "-c", 'sandbox_mode="read-only"', "--"]);
    expect(PROBE_ARGS).not.toContain("exec");
  });

  it("sets no limit when the command runs", () => {
    expect(limitOf(exit(0))).toBeNull();
  });

  it("points at AppArmor when bubblewrap can't set up", () => {
    const limit = limitOf(exit(1, "bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted"));
    expect(limit?.message).toContain("AppArmor profile for bubblewrap");
    expect(limit?.helpUrl).toMatch(/^https:\/\//);
  });

  it("says the sandbox fails, without naming a cause, for any other failure", () => {
    const limit = limitOf(exit(1, "sandbox-exec: sandbox_apply: Operation not permitted"));
    expect(limit?.label).toBe("Diff only");
    expect(limit?.message).not.toContain("AppArmor");
  });

  it("says nothing when the probe proves nothing", () => {
    expect(limitOf(exit(null, "", { stopped: "timed_out" }))).toBeNull();
    expect(limitOf(exit(null, "", { startError: "ENOENT" }))).toBeNull();
    expect(
      limitOf(exit(2, "error: unrecognized subcommand 'sandbox'\n\nUsage: codex [OPTIONS]")),
    ).toBeNull();
  });
});
