// The adapter against a fake `claude`: a Node script written per test that records how it was
// started and plays one scenario. Real runs spend the viewer's usage, so tests never make one.
import { FINDINGS_SCHEMA, type Cli } from "@okaybox/reviewer-core";
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CLAUDE_ARGS, createClaudeReviewer } from "./adapter.ts";

const FAKE = `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
const scenario = process.env.FAKE_SCENARIO;
const say = (event) => process.stdout.write(JSON.stringify(event) + "\\n");
if (args[0] === "--version") {
  if (scenario === "broken") process.exit(127);
  console.log("2.1.336 (Claude Code)");
  process.exit(0);
}
if (args[0] === "auth") {
  const loggedIn = scenario !== "signed_out";
  console.log(JSON.stringify({ loggedIn, authMethod: "claude.ai", email: "someone@example.com" }));
  process.exit(loggedIn ? 0 : 1);
}
let prompt = "";
process.stdin.on("data", (chunk) => (prompt += chunk));
process.stdin.on("end", () => {
  fs.writeFileSync(process.env.FAKE_LOG, JSON.stringify({ args, cwd: process.cwd(), prompt }));
  say({ type: "system", subtype: "init" });
  if (scenario === "findings") {
    say({ type: "assistant", message: { content: [
      { type: "tool_use", name: "Read", input: { file_path: process.cwd() + "/src/a.ts" } },
    ] } });
    say({ type: "user", message: { content: [{ type: "tool_result", content: "x".repeat(200000) }] } });
    say({ type: "result", subtype: "success", is_error: false, structured_output: {
      summary: "One bug.",
      findings: [{ file: "src/a.ts", line: 3, endLine: null, side: "RIGHT", severity: "high",
        category: "correctness", title: "Off by one", body: "Skips the last item.", suggestion: null }],
      gist: [{ text: "Retries a failed upload once.", files: ["src/a.ts"] }],
      diagram: "flowchart LR\\n  a --> b",
    } });
  } else if (scenario === "signed_out") {
    say({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" });
    process.exit(1);
  } else if (scenario === "hang") {
    setInterval(() => {}, 1000);
  }
});
`;

let dir: string;
let checkout: string;
let log: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "okaybox-claude-"));
  checkout = await realpath(await mkdtemp(path.join(dir, "checkout-")));
  await mkdir(path.join(checkout, "src"));
  log = path.join(dir, "log.json");
  await writeFile(path.join(dir, "claude"), FAKE);
  await chmod(path.join(dir, "claude"), 0o755);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const reviewer = (scenario: string, timeoutMs?: number) => {
  const cli: Cli = {
    file: path.join(dir, "claude"),
    env: { PATH: process.env.PATH, FAKE_SCENARIO: scenario, FAKE_LOG: log },
  };
  return createClaudeReviewer({
    find: async (name) => (name === "claude" ? cli : null),
    ...(timeoutMs ? { timeoutMs } : {}),
  });
};

const review = (scenario: string, signal = new AbortController().signal, timeoutMs?: number) => {
  const progress: string[] = [];
  const result = reviewer(scenario, timeoutMs).run(
    { prompt: "Review this.", checkout },
    signal,
    (line) => progress.push(line),
  );
  return { result, progress };
};

const started = async () =>
  JSON.parse(await readFile(log, "utf8")) as { args: string[]; cwd: string; prompt: string };

describe("Claude Code adapter", () => {
  it("names the command that signs in, for the picker", () => {
    expect(createClaudeReviewer({ find: async () => null }).signInCommand).toBe(
      "claude auth login",
    );
  });

  it("reports installed, signed in and the version, and nothing else from auth status", async () => {
    expect(await reviewer("findings").detect()).toEqual({
      installed: true,
      signedIn: true,
      version: "2.1.336",
    });
    expect(await reviewer("signed_out").detect()).toEqual({
      installed: true,
      signedIn: false,
      version: "2.1.336",
    });
    expect(await reviewer("broken").detect()).toEqual({ installed: false, signedIn: false });
    const missing = createClaudeReviewer({ find: async () => null });
    expect(await missing.detect()).toEqual({ installed: false, signedIn: false });
    expect(
      await missing.run({ prompt: "", checkout }, new AbortController().signal, () => {}),
    ).toMatchObject({ ok: false, error: { kind: "not_installed" } });
  });

  it("keeps the PR's own hooks and MCP servers out, and gives only read tools", () => {
    // Without these, a PR's .claude/settings.json hooks and .mcp.json servers run on the viewer's
    // machine. The opt-in real check in hooks.real.test.ts shows a planted hook stays quiet.
    expect(CLAUDE_ARGS).toEqual(expect.arrayContaining(["--restricted", "--strict-mcp-config"]));
    expect(
      CLAUDE_ARGS.slice(CLAUDE_ARGS.indexOf("--tools"), CLAUDE_ARGS.indexOf("--tools") + 2),
    ).toEqual(["--tools", "Read,Grep,Glob"]);
    expect(CLAUDE_ARGS).toContain("--no-session-persistence");
    expect(CLAUDE_ARGS.at(-1)).toBe(JSON.stringify(FINDINGS_SCHEMA));
  });

  it("runs in the checkout with the prompt on stdin, streams progress and returns findings", async () => {
    const { result, progress } = review("findings");
    expect(await result).toEqual({
      ok: true,
      value: {
        summary: "One bug.",
        findings: [
          {
            file: "src/a.ts",
            line: 3,
            side: "RIGHT",
            severity: "high",
            category: "correctness",
            title: "Off by one",
            body: "Skips the last item.",
          },
        ],
        gist: [{ text: "Retries a failed upload once.", files: ["src/a.ts"] }],
        diagram: "flowchart LR\n  a --> b",
      },
    });
    expect(progress).toEqual(["Reading src/a.ts"]);
    expect(await started()).toEqual({ args: CLAUDE_ARGS, cwd: checkout, prompt: "Review this." });
  });

  it("fails a signed-out run, whose subtype still says success", async () => {
    expect(await review("signed_out").result).toMatchObject({
      ok: false,
      error: { kind: "signed_out" },
    });
  });

  it("stops the run when asked", async () => {
    const controller = new AbortController();
    const { result } = review("hang", controller.signal);
    await expect.poll(() => readFile(log, "utf8").catch(() => "")).not.toBe("");
    controller.abort();
    expect(await result).toEqual({ ok: false, error: { kind: "stopped", message: "Stopped." } });
  });

  it("stops a run that takes too long", async () => {
    const { result } = review("hang", undefined, 500);
    expect(await result).toMatchObject({ ok: false, error: { kind: "timed_out" } });
  });
});
