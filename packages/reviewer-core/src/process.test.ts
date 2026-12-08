import { describe, expect, it } from "vitest";

import { readCli, runCli } from "./process.ts";

const node = process.execPath;
const env = { PATH: process.env.PATH };

/** Runs a Node script as the CLI. */
const script = (code: string) => ({ file: node, args: ["-e", code], env, timeoutMs: 10_000 });

const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** A script that prints its PID, then waits; `ignoreTerm` makes it shrug off SIGTERM. */
const waiting = (ignoreTerm = false) =>
  script(
    `${ignoreTerm ? "process.on('SIGTERM', () => {});" : ""}` +
      "console.log(process.pid); setInterval(() => {}, 1000);",
  );

/** Starts `call`, and resolves with the PID it printed and the run's end. */
function started(call: Parameters<typeof runCli>[0]) {
  let pid = 0;
  const printed = Promise.withResolvers<void>();
  const exit = runCli({
    ...call,
    onLine: (line) => {
      pid = Number(line);
      printed.resolve();
    },
  });
  return { exit, printed: printed.promise, pid: () => pid };
}

describe("runCli", () => {
  it("sends the input on stdin and reads stdout line by line", async () => {
    const lines: string[] = [];
    const exit = await runCli({
      ...script(
        "let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{console.log(s.toUpperCase());console.log('two');process.exit(3)})",
      ),
      input: "one",
      onLine: (line) => lines.push(line),
    });
    expect(lines).toEqual(["ONE", "two"]);
    expect(exit).toEqual({ code: 3, stderr: "" });
  });

  it("keeps stdin open until the line it waits for", async () => {
    const lines: string[] = [];
    await runCli({
      ...script(
        "process.stdin.on('data',()=>setTimeout(()=>console.log('answer'),50)).on('end',()=>{console.log('closed');process.exit(0)})",
      ),
      input: "ask",
      onLine: (line) => lines.push(line),
      endInputOn: (line) => line === "answer",
    });
    expect(lines).toEqual(["answer", "closed"]);
  });

  it("keeps the end of stderr", async () => {
    const exit = await runCli(script("process.stderr.write('x'.repeat(20000) + 'end')"));
    expect(exit.stderr).toHaveLength(16_000);
    expect(exit.stderr.endsWith("xend")).toBe(true);
  });

  it("runs in the given directory", async () => {
    const lines: string[] = [];
    await runCli({
      ...script("console.log(process.cwd())"),
      cwd: "/",
      onLine: (l) => lines.push(l),
    });
    expect(lines).toEqual(["/"]);
  });

  it("stops the process it started when the signal aborts", async () => {
    const controller = new AbortController();
    const run = started({ ...waiting(), signal: controller.signal });
    await run.printed;
    expect(isRunning(run.pid())).toBe(true);
    controller.abort();
    const exit = await run.exit;
    expect(exit.stopped).toBe("stopped");
    expect(exit.code).toBeNull();
    expect(isRunning(run.pid())).toBe(false);
  });

  it("kills a process that ignores SIGTERM after the grace period", async () => {
    const controller = new AbortController();
    const run = started({ ...waiting(true), signal: controller.signal, killGraceMs: 100 });
    await run.printed;
    controller.abort();
    expect((await run.exit).stopped).toBe("stopped");
    expect(isRunning(run.pid())).toBe(false);
  });

  it("stops a process that runs past the timeout", async () => {
    const exit = await runCli({ ...waiting(), timeoutMs: 300 });
    expect(exit.stopped).toBe("timed_out");
  });

  it("doesn't start when the signal has already aborted", async () => {
    const exit = await runCli({ ...waiting(), signal: AbortSignal.abort() });
    expect(exit).toEqual({ code: null, stderr: "", stopped: "stopped" });
  });

  it("reports a CLI that isn't there", async () => {
    const exit = await runCli({ file: "/nonexistent/claude", args: [], env, timeoutMs: 1_000 });
    expect(exit.startError).toBe("ENOENT");
    expect(exit.code).toBeNull();
  });
  it("says a missing working directory is missing, not the CLI", async () => {
    const exit = await runCli({ ...script("1"), cwd: "/nonexistent/checkout" });
    expect(exit).toEqual({
      code: null,
      stderr: "",
      startError: "its working directory is missing",
    });
  });
});

describe("readCli", () => {
  it("returns all of stdout", async () => {
    const out = await readCli(script("console.log('a\\nb'); process.exit(1)"));
    expect(out).toMatchObject({ code: 1, stdout: "a\nb" });
  });
});
