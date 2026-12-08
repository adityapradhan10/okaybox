// The adapter against a fake `codex`: a Node script written per test that records how it was
// started and plays one scenario. Real runs spend the viewer's usage, so tests never make one.
import { FINDINGS_SCHEMA, type Cli } from "@okaybox/reviewer-core";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { codexArgs, createCodexReviewer } from "./adapter.ts";

const FAKE = `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
const scenario = process.env.FAKE_SCENARIO;
const say = (event) => process.stdout.write(JSON.stringify(event) + "\\n");
if (args[0] === "--version") {
  if (scenario === "broken") process.exit(127);
  console.log("codex-cli 0.174.0");
  process.exit(0);
}
if (args[0] === "login") {
  console.error(scenario === "signed_out" ? "Not logged in" : "Logged in using ChatGPT");
  process.exit(scenario === "signed_out" ? 1 : 0);
}
if (args[0] === "sandbox") {
  if (scenario !== "no_sandbox") process.exit(0);
  console.error("bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted");
  process.exit(1);
}
if (args[0] === "app-server") {
  if (scenario === "no_servers_answer") process.exit(1);
  if (scenario === "hang_listing") fs.writeFileSync(process.env.FAKE_LOG, "listing");
  // Like the real one, it quits when stdin closes.
  process.stdin.on("end", () => process.exit(0));
  require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
    const { id, method } = JSON.parse(line);
    if (scenario === "hang_listing") return;
    if (method === "config/read") {
      setTimeout(() => say({ id, result: { config: { mcp_servers: { "my.server": { command: "x" } } } } }), 20);
    } else if (method === "skills/list" && scenario === "no_skills_answer") {
      say({ id, error: { code: -32601, message: "unknown method" } });
    } else if (method === "skills/list") {
      const skills = [
        { name: "review", path: "/c/.agents/skills/review/SKILL.md", scope: "repo", enabled: true },
        { name: "mine", path: "/h/skills/mine/SKILL.md", scope: "user", enabled: true },
      ];
      setTimeout(() => say({ id, result: { data: [{ cwd: "/c", skills, errors: [] }] } }), 30);
    }
  });
  return;
}
const flag = (name) => args[args.indexOf(name) + 1];
const out = flag("-o");
let prompt = "";
process.stdin.on("data", (chunk) => (prompt += chunk));
process.stdin.on("end", () => {
  const schema = JSON.parse(fs.readFileSync(flag("--output-schema"), "utf8"));
  fs.writeFileSync(process.env.FAKE_LOG, JSON.stringify({ args, cwd: process.cwd(), prompt, schema }));
  fs.writeFileSync(out, "");
  say({ type: "thread.started", thread_id: "t" });
  say({ type: "turn.started" });
  if (scenario === "findings") {
    const command = "/bin/bash -lc 'sed -n 1,40p " + flag("-C") + "/src/a.ts'";
    say({ type: "item.started", item: { id: "item_0", type: "command_execution", command,
      aggregated_output: "", exit_code: null, status: "in_progress" } });
    const answer = { summary: "One bug.", findings: [{ file: "src/a.ts", line: 3, endLine: null,
      side: "RIGHT", severity: "high", category: "correctness", title: "Off by one",
      body: "Skips the last item.", suggestion: null }],
      gist: [{ text: "Retries a failed upload once.", files: ["src/a.ts"] }],
      diagram: "flowchart LR\\n  a --> b" };
    say({ type: "item.completed", item: { id: "item_1", type: "agent_message", text: JSON.stringify(answer) } });
    fs.writeFileSync(out, JSON.stringify(answer));
    say({ type: "turn.completed", usage: { input_tokens: 1, output_tokens: 1 } });
  } else if (scenario === "signed_out") {
    say({ type: "error", message: "Reconnecting... 1/5 (unexpected status 401 Unauthorized)" });
    say({ type: "turn.failed", error: { message: "unexpected status 401 Unauthorized" } });
    console.error("ERROR: unexpected status 401 Unauthorized");
    process.exit(1);
  } else if (scenario === "no_answer") {
    say({ type: "turn.completed", usage: { input_tokens: 1, output_tokens: 0 } });
  } else if (scenario === "hang") {
    setInterval(() => {}, 1000);
  }
});
`;

let dir: string;
let checkout: string;
let log: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "okaybox-codex-test-"));
  checkout = await realpath(await mkdtemp(path.join(dir, "checkout-")));
  await mkdir(path.join(checkout, "src"));
  log = path.join(dir, "log.json");
  await writeFile(path.join(dir, "codex"), FAKE);
  await chmod(path.join(dir, "codex"), 0o755);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const reviewer = (scenario: string, timeoutMs?: number) => {
  const cli: Cli = {
    file: path.join(dir, "codex"),
    env: { PATH: process.env.PATH, FAKE_SCENARIO: scenario, FAKE_LOG: log },
  };
  return createCodexReviewer({
    find: async (name) => (name === "codex" ? cli : null),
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

interface Started {
  args: string[];
  cwd: string;
  prompt: string;
  schema: unknown;
}

const started = async () => JSON.parse(await readFile(log, "utf8")) as Started;

/** The run's own temporary files, left in the system temp dir. */
const leftovers = async () =>
  (await readdir(tmpdir())).filter(
    (name) => name.startsWith("okaybox-codex-") && !name.includes("test"),
  );

describe("Codex adapter", () => {
  it("names the command that signs in, for the picker", () => {
    expect(createCodexReviewer({ find: async () => null }).signInCommand).toBe("codex login");
  });

  it("reports installed, a login and the version", async () => {
    expect(await reviewer("findings").detect()).toEqual({
      installed: true,
      signedIn: true,
      version: "0.174.0",
    });
    expect(await reviewer("signed_out").detect()).toEqual({
      installed: true,
      signedIn: false,
      version: "0.174.0",
    });
    expect(await reviewer("broken").detect()).toEqual({ installed: false, signedIn: false });
    const missing = createCodexReviewer({ find: async () => null });
    expect(await missing.detect()).toEqual({ installed: false, signedIn: false });
    expect(
      await missing.run({ prompt: "", checkout }, new AbortController().signal, () => {}),
    ).toMatchObject({ ok: false, error: { kind: "not_installed" } });
  });

  it("says Codex sees only the diff when its sandbox can't run a command", async () => {
    expect(await reviewer("no_sandbox").detect()).toMatchObject({
      installed: true,
      signedIn: true,
      limit: { label: "Diff only", message: expect.stringContaining("AppArmor") },
    });
  });

  it("runs read-only, without saving the session, with the prompt on stdin", () => {
    const args = codexArgs("/c", "/t/schema.json", "/t/output.json");
    expect(args.slice(0, 1)).toEqual(["exec"]);
    expect(args.slice(args.indexOf("--sandbox"), args.indexOf("--sandbox") + 2)).toEqual([
      "--sandbox",
      "read-only",
    ]);
    expect(args).toEqual(expect.arrayContaining(["--ephemeral", "--json"]));
    // Without these, the viewer's own config can let a command out of the sandbox.
    expect(args).toEqual(expect.arrayContaining(["--ignore-rules", 'approval_policy="never"']));
    expect(args).toEqual(
      expect.arrayContaining(['web_search="disabled"', "image_generation", "memories", "goals"]),
    );
    expect(args).not.toContain("--trust");
    // The PR's AGENTS.md is data, not instructions.
    expect(args).toContain("project_doc_max_bytes=0");
    expect(args.at(-1)).toBe("-");
  });

  it("runs in the checkout, streams progress and returns findings from the -o file", async () => {
    const before = await leftovers();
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
    expect(progress).toEqual(["Running sed -n 1,40p src/a.ts", "Writing up findings"]);
    const run = await started();
    expect(run).toMatchObject({ cwd: checkout, prompt: "Review this.", schema: FINDINGS_SCHEMA });
    expect(run.args[run.args.indexOf("-C") + 1]).toBe(checkout);
    expect(run.args).toContain('mcp_servers={"my.server"={enabled=false}}');
    expect(run.args).toContain(
      'skills.config=[{path="/c/.agents/skills/review/SKILL.md",enabled=false}]',
    );
    expect(await leftovers()).toEqual(before);
  });

  it("fails a signed-out run, and one that leaves the -o file empty", async () => {
    const signedOut = review("signed_out");
    expect(await signedOut.result).toMatchObject({ ok: false, error: { kind: "signed_out" } });
    expect(signedOut.progress).toEqual(["Waiting to retry the API"]);
    expect(await review("no_answer").result).toMatchObject({
      ok: false,
      error: { kind: "unreadable_output" },
    });
  });

  it("fails, without throwing, when it can't write its temporary files", async () => {
    vi.stubEnv("TMPDIR", path.join(dir, "missing"));
    try {
      expect(await review("findings").result).toMatchObject({
        ok: false,
        error: { kind: "crashed", message: expect.stringContaining("Codex couldn't start") },
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each(["no_servers_answer", "no_skills_answer"])(
    "doesn't start the review when it can't list the viewer's MCP servers and skills (%s)",
    async (scenario) => {
      expect(await review(scenario).result).toMatchObject({
        ok: false,
        error: { kind: "crashed", message: expect.stringContaining("the review didn't start") },
      });
      await expect(readFile(log, "utf8")).rejects.toThrow("ENOENT");
    },
  );

  it("stops while it's still listing MCP servers", async () => {
    const controller = new AbortController();
    const { result } = review("hang_listing", controller.signal);
    await expect.poll(() => readFile(log, "utf8").catch(() => "")).toBe("listing");
    controller.abort();
    expect(await result).toMatchObject({ ok: false, error: { kind: "stopped" } });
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
