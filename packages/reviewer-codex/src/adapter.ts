// The Codex reviewer: `codex exec` in the PR's read-only checkout. See
// docs/internals/03_reviewers.md#codex.
import {
  detectCli,
  fail,
  FINDINGS_SCHEMA,
  findCli,
  runReview,
  type Cli,
  type FindCli,
  type ReviewerAdapter,
  type ReviewRun,
  type RunResult,
} from "@okaybox/reviewer-core";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { readLine, type EventState } from "./events.ts";
import { outcome } from "./outcome.ts";
import { sandboxLimit } from "./sandbox.ts";
import { configFlags, disable } from "./servers.ts";

/**
 * The read-only sandbox lets commands read but not write or reach the network. `--ignore-rules` and
 * `approval_policy="never"` keep them in it: the viewer's saved "always allow" rules, or an
 * automatic approval from their config, would run a command outside it. Web search and the tools
 * Codex runs in its own process, outside the sandbox, are off. A PR's own
 * `.codex/config.toml` is ignored because the checkout is never a trusted project, and
 * `project_doc_max_bytes=0` keeps its `AGENTS.md` out: the PR's files are data, not instructions.
 * `--json` streams events for progress; the answer goes to the `-o` file. The prompt comes on
 * stdin (`-`).
 */
export function codexArgs(checkout: string, schemaFile: string, outputFile: string): string[] {
  return [
    "exec",
    "--sandbox",
    "read-only",
    "--ignore-rules",
    "-c",
    'approval_policy="never"',
    "-c",
    'web_search="disabled"',
    "-c",
    "project_doc_max_bytes=0",
    ...disable("image_generation", "memories", "goals"),
    "--ephemeral",
    "--json",
    "--color",
    "never",
    "--output-schema",
    schemaFile,
    "-o",
    outputFile,
    "-C",
    checkout,
    "-",
  ];
}

export interface CodexOptions {
  /** How to find the CLI. Tests point it at a fake one. */
  find?: FindCli;
  /** How long a review may run before it's stopped. */
  timeoutMs?: number;
}

const readOutput = (file: string) => readFile(file, "utf8").catch(() => null);

/** One run, with the schema and the answer in a temporary directory outside the checkout. */
async function review(cli: Cli, run: Omit<ReviewRun, "args" | "readLine">): Promise<RunResult> {
  const config = await configFlags(cli, run.input.checkout, run.signal);
  if (!config.ok) return config;
  const dir = await mkdtemp(path.join(tmpdir(), "okaybox-codex-"));
  try {
    const schemaFile = path.join(dir, "schema.json");
    const outputFile = path.join(dir, "output.json");
    await writeFile(schemaFile, JSON.stringify(FINDINGS_SCHEMA));
    const state: EventState = { errors: [] };
    const exit = await runReview(cli, {
      ...run,
      args: [...codexArgs(run.input.checkout, schemaFile, outputFile), ...config.flags],
      readLine: (line) => readLine(line, state, run.input.checkout),
    });
    return outcome(exit, { ...state, output: await readOutput(outputFile) }, run.timeoutMs);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function createCodexReviewer(options: CodexOptions = {}): ReviewerAdapter {
  const find = options.find ?? findCli;
  const timeoutMs = options.timeoutMs ?? 20 * 60_000;
  return {
    id: "codex",
    label: "Codex",
    signInCommand: "codex login",
    installCommand: "npm install -g @openai/codex",
    // `codex login status` reads local files only: a login can exist and still be refused at run time.
    async detect() {
      const cli = await find("codex");
      const [found, limit] = await Promise.all([
        detectCli(cli, ["login", "status"], (login) => login.code === 0),
        cli === null ? null : sandboxLimit(cli),
      ]);
      return found.installed && limit !== null ? { ...found, limit } : found;
    },
    async run(input, signal, onProgress) {
      const cli = await find("codex");
      if (cli === null) {
        return { ok: false, error: { kind: "not_installed", message: "Codex isn't installed." } };
      }
      return review(cli, { input, signal, timeoutMs, onProgress }).catch((error: unknown) =>
        fail(
          "crashed",
          `Codex couldn't start: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    },
  };
}
