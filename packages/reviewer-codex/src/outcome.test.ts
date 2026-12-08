import type { CliExit } from "@okaybox/reviewer-core";
import { describe, expect, it } from "vitest";

import { outcome } from "./outcome.ts";

const FINDINGS = { summary: "Nothing wrong.", findings: [] };
/** What the reviewer prints: every field of the schema, the optional ones null. */
const OUTPUT = { ...FINDINGS, gist: null, diagram: null };

const exit = (code: number | null, more: Partial<CliExit> = {}): CliExit => ({
  code,
  stderr: "",
  ...more,
});

const run = (cliExit: CliExit, output: string | null, errors: string[] = []) =>
  outcome(cliExit, { errors, output }, 20 * 60_000);

const kind = (result: ReturnType<typeof run>) => (result.ok ? "ok" : result.error.kind);

const failed = (message: string) => kind(run(exit(1), "", [message]));

describe("outcome", () => {
  it("succeeds only on exit 0 with an answer in the -o file", () => {
    expect(run(exit(0), JSON.stringify(OUTPUT))).toEqual({ ok: true, value: FINDINGS });
    expect(run(exit(0), `${JSON.stringify(OUTPUT)}\n`)).toEqual({ ok: true, value: FINDINGS });
    expect(kind(run(exit(1), JSON.stringify(OUTPUT)))).not.toBe("ok");
  });

  it("reads an empty or missing -o file as a failed run", () => {
    expect(run(exit(0), "")).toEqual({
      ok: false,
      error: { kind: "unreadable_output", message: "Codex finished without findings." },
    });
    expect(kind(run(exit(0), null))).toBe("unreadable_output");
    expect(kind(run(exit(0), "  \n"))).toBe("unreadable_output");
  });

  it("reads a signed-out run as signed out", () => {
    const signedOut = exit(1, {
      stderr: "ERROR: unexpected status 401 Unauthorized: Missing bearer",
    });
    expect(run(signedOut, "")).toEqual({
      ok: false,
      error: {
        kind: "signed_out",
        message: "Signed out of Codex. Run `codex login` in a terminal.",
      },
    });
    const refresh = "Your access token could not be refreshed. Please log in again.";
    expect(kind(run(exit(1), "", [refresh]))).toBe("signed_out");
  });

  it("tells the usage limit and a too-large PR apart from a crash", () => {
    expect(failed("You've hit your usage limit. Try again at 3:00 PM.")).toBe("usage_limit");
    expect(failed("exceeded retry limit, last status: 429 Too Many Requests")).toBe("usage_limit");
    expect(failed("Codex ran out of room in the model's context window.")).toBe("too_large");
    expect(failed("stream disconnected before completion")).toBe("crashed");
  });

  it("keeps output that doesn't fit the schema", () => {
    const bad = JSON.stringify({ summary: "x", findings: [{ file: "a.ts" }] });
    expect(run(exit(0), bad)).toMatchObject({
      ok: false,
      error: { kind: "unreadable_output", output: bad },
    });
    expect(run(exit(0), "Use i < items.length.")).toMatchObject({
      error: { kind: "unreadable_output", message: expect.stringContaining("isn't JSON") },
    });
  });

  it("doesn't search the model's answer for errors", () => {
    const answer = "The 401 Unauthorized handling and the rate limit check look fine.";
    expect(kind(run(exit(0), answer))).toBe("unreadable_output");
  });

  it("names what a crash printed", () => {
    expect(run(exit(2, { stderr: "thread panicked\nError: boom\n" }), null)).toEqual({
      ok: false,
      error: {
        kind: "crashed",
        message: "Codex failed: Error: boom",
        output: "thread panicked\nError: boom\n",
      },
    });
    expect(run(exit(1), "", ["first", "stream disconnected"])).toMatchObject({
      error: { message: "Codex failed: stream disconnected" },
    });
    expect(run(exit(1), null)).toMatchObject({ error: { message: "Codex exited with code 1." } });
    expect(run(exit(null), null)).toMatchObject({ error: { message: "Codex was killed." } });
  });

  it("reports stopped, timed-out and unstartable runs before reading any output", () => {
    const good = JSON.stringify(OUTPUT);
    expect(kind(run(exit(null, { stopped: "stopped" }), good))).toBe("stopped");
    expect(run(exit(null, { stopped: "timed_out" }), null)).toMatchObject({
      error: { kind: "timed_out", message: "Codex took longer than 20 min." },
    });
    expect(kind(run(exit(null, { startError: "ENOENT" }), null))).toBe("not_installed");
    expect(run(exit(null, { startError: "EACCES" }), null)).toMatchObject({
      error: { kind: "crashed", message: "Codex couldn't start: EACCES." },
    });
  });
});
