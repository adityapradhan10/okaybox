// PostToolUse (Edit|Write): lint the edited source file with oxlint and hand any problems
// straight back to the agent, so it fixes them before moving on.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

type HookInput = { tool_input?: { file_path?: unknown } };
type ExecError = { stdout?: unknown; stderr?: unknown };

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { tool_input: input } = JSON.parse(readFileSync(0, "utf8")) as HookInput;
const file = resolve(root, String(input?.file_path ?? ""));
const inRepo = !relative(root, file).startsWith("..");

if (
  inRepo &&
  /\.[cm]?[jt]sx?$/.test(file) &&
  !file.includes("/node_modules/") &&
  existsSync(file)
) {
  try {
    execFileSync("pnpm", ["exec", "oxlint", "--deny-warnings", file], { cwd: root, stdio: "pipe" });
  } catch (error) {
    const { stdout, stderr } = error as ExecError;
    console.log(
      JSON.stringify({
        decision: "block",
        reason: `oxlint found problems in ${file}. Fix them (docs/operations/03_guardrails.md):\n${String(stdout ?? "")}${String(stderr ?? "")}`,
      }),
    );
  }
}
