// PreToolUse (Bash): stop agents from skipping the git hooks in lefthook.yml.
// The command parsing lives in scripts/guardrails/hook-skips.ts, where it is tested.
import { readFileSync } from "node:fs";

import { findHookSkip } from "../../scripts/guardrails/hook-skips.ts";

type HookInput = { tool_input?: { command?: unknown } };

const { tool_input: input } = JSON.parse(readFileSync(0, "utf8")) as HookInput;
const reason = findHookSkip(String(input?.command ?? ""));

if (reason) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `Git hooks are guardrails and can't be skipped (${reason}). Fix what the hook reports instead (docs/operations/03_guardrails.md).`,
      },
    }),
  );
}
