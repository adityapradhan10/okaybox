import type { CliExit } from "@okaybox/reviewer-core";
import { describe, expect, it } from "vitest";

import { outcome } from "./outcome.ts";
import type { ResultEvent } from "./stream.ts";

const FINDINGS = { summary: "Nothing wrong.", findings: [] };
/** What the reviewer prints: every field of the schema, the optional ones null. */
const OUTPUT = { ...FINDINGS, gist: null, diagram: null };

const exit = (code: number | null, more: Partial<CliExit> = {}): CliExit => ({
  code,
  stderr: "",
  ...more,
});

const run = (cliExit: CliExit, result?: ResultEvent, rateLimited = false) =>
  outcome(cliExit, { rateLimited, ...(result ? { result } : {}) }, 20 * 60_000);

const kind = (result: ReturnType<typeof run>) => (result.ok ? "ok" : result.error.kind);

describe("outcome", () => {
  it("succeeds only when the exit code, is_error and structured_output all agree", () => {
    const good = { subtype: "success", is_error: false, structured_output: OUTPUT };
    expect(run(exit(0), good)).toEqual({ ok: true, value: FINDINGS });
    expect(kind(run(exit(1), good))).not.toBe("ok");
    expect(kind(run(exit(0), { ...good, is_error: true }))).not.toBe("ok");
  });

  it("reads a signed-out run as signed out, though its subtype says success", () => {
    const result = {
      subtype: "success",
      is_error: true,
      result: "Not logged in · Please run /login",
    };
    expect(run(exit(1), result)).toEqual({
      ok: false,
      error: {
        kind: "signed_out",
        message: "Signed out of Claude Code. Run `claude auth login` in a terminal.",
      },
    });
    expect(kind(run(exit(1), { is_error: true, api_error_status: 401 }))).toBe("signed_out");
  });

  it("tells the usage limit and a too-large PR apart from a crash", () => {
    const failed = (text: string, status?: number) =>
      kind(run(exit(1), { is_error: true, result: text, api_error_status: status ?? null }));
    expect(failed("You've hit your usage limit · resets 3pm")).toBe("usage_limit");
    expect(failed("API Error", 429)).toBe("usage_limit");
    expect(failed("Prompt is too long")).toBe("too_large");
    expect(failed("API Error", 413)).toBe("too_large");
    expect(failed("API Error: 500 Internal server error")).toBe("crashed");
    expect(kind(run(exit(1), { is_error: true, result: "API Error" }, true))).toBe("usage_limit");
    expect(kind(run(exit(1, { stderr: "Error: Invalid API key" })))).toBe("signed_out");
  });

  it("keeps output that doesn't fit the schema", () => {
    const bad = { summary: "x", findings: [{ file: "a.ts" }] };
    const result = run(exit(0), { is_error: false, structured_output: bad });
    expect(result).toMatchObject({
      ok: false,
      error: { kind: "unreadable_output", output: JSON.stringify(bad, null, 2) },
    });
  });

  it("reads a clean finish without structured output as unreadable, whatever its text says", () => {
    const result = run(exit(0), { is_error: false, result: "The rate limit check looks fine." });
    expect(result).toMatchObject({
      ok: false,
      error: { kind: "unreadable_output", output: "The rate limit check looks fine." },
    });
    expect(run(exit(0), { is_error: false })).toMatchObject({
      error: { kind: "unreadable_output", output: '{"is_error":false}' },
    });
    expect(kind(run(exit(0)))).toBe("crashed");
  });

  it("names what a crash printed", () => {
    expect(run(exit(2, { stderr: "at x\nTypeError: boom\n" }))).toEqual({
      ok: false,
      error: {
        kind: "crashed",
        message: "Claude Code failed: TypeError: boom",
        output: "at x\nTypeError: boom\n",
      },
    });
    expect(run(exit(1), { is_error: true, result: "Something broke" })).toMatchObject({
      error: { kind: "crashed", message: "Claude Code failed: Something broke" },
    });
    expect(run(exit(1))).toMatchObject({ error: { message: "Claude Code exited with code 1." } });
    expect(run(exit(null))).toMatchObject({ error: { message: "Claude Code was killed." } });
  });

  it("reports stopped, timed-out and unstartable runs before reading any output", () => {
    const good = { is_error: false, structured_output: OUTPUT };
    expect(kind(run(exit(null, { stopped: "stopped" }), good))).toBe("stopped");
    expect(run(exit(null, { stopped: "timed_out" }))).toMatchObject({
      error: { kind: "timed_out", message: "Claude Code took longer than 20 min." },
    });
    expect(kind(run(exit(null, { startError: "ENOENT" })))).toBe("not_installed");
    expect(run(exit(null, { startError: "EACCES" }))).toMatchObject({
      error: { kind: "crashed", message: "Claude Code couldn't start: EACCES." },
    });
  });
});
