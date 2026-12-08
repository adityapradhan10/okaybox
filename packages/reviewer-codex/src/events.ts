// Reads `codex exec --json` output: one JSON event per line. Started items become progress lines;
// error messages are kept for `outcome`. The findings themselves come from the `-o` file.
import { jsonLine } from "@okaybox/reviewer-core";

export interface EventState {
  /** Messages of `error` and `turn.failed` events, oldest first. Codex's own, never the model's. */
  errors: string[];
}

interface Item {
  type?: unknown;
  command?: unknown;
}

const MAX_ACTIVITY = 120;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** The command inside Codex's shell wrapper (`/bin/bash -lc 'rg x'`), paths inside the checkout relative. */
function command(raw: string, checkout: string): string {
  const wrapped = /^\S*\b(?:ba|z)?sh -l?c (['"])([\s\S]*)\1$/.exec(raw);
  const inner = wrapped?.[2] ?? raw.replace(/^\S*\b(?:ba|z)?sh -l?c /, "");
  const root = checkout.endsWith("/") ? checkout : `${checkout}/`;
  return inner.replaceAll(root, "");
}

function describe(item: Item, checkout: string): string {
  switch (item.type) {
    case "command_execution":
      return `Running ${command(text(item.command), checkout)}`;
    case "reasoning":
      return "Thinking";
    default:
      return "Writing up findings";
  }
}

/** The message of an `error` event (a reconnect, or the last failure) or a `turn.failed` one. */
function errorMessage(event: Record<string, unknown>): string | undefined {
  if (event.type === "error") return text(event.message);
  if (event.type !== "turn.failed") return undefined;
  return text((event.error as { message?: unknown } | undefined)?.message);
}

/** Commands show when they start; reasoning and messages arrive only once complete. */
const SHOWN_ON: Record<string, string> = {
  command_execution: "item.started",
  reasoning: "item.completed",
  agent_message: "item.completed",
};

/** Reads one stdout line into `state`; returns what the reviewer is now doing, if that changed. */
export function readLine(line: string, state: EventState, checkout: string): string | undefined {
  const event = jsonLine(line);
  if (event === null) return undefined;
  const error = errorMessage(event);
  if (error !== undefined) {
    state.errors.push(error);
    return /reconnecting/i.test(error) ? "Waiting to retry the API" : undefined;
  }
  const item = event.item as Item | undefined;
  if (SHOWN_ON[text(item?.type)] !== event.type || item === undefined) return undefined;
  return describe(item, checkout).slice(0, MAX_ACTIVITY);
}
