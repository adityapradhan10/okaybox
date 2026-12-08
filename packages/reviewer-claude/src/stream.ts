// Reads Claude Code's stream-json output: one JSON event per line. Tool calls become progress
// lines; the final `result` event is kept for `outcome`.
import { jsonLine } from "@okaybox/reviewer-core";

/** The fields of the final `result` event okaybox reads. */
export interface ResultEvent {
  /** Says "success" even on some failed runs, so it's never read. */
  subtype?: string;
  is_error?: boolean;
  /** The final text, or the error ("Not logged in · Please run /login"). */
  result?: unknown;
  /** Absent when the run ended without output that fits the schema. */
  structured_output?: unknown;
  api_error_status?: unknown;
}

export interface StreamState {
  result?: ResultEvent;
  /** An API call was retried for a rate limit during the run. */
  rateLimited: boolean;
}

interface ToolUse {
  type?: unknown;
  name?: unknown;
  input?: Record<string, unknown>;
}

const MAX_ACTIVITY = 120;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A path inside the checkout, shown relative to it. */
function relative(file: string, checkout: string): string {
  const root = checkout.endsWith("/") ? checkout : `${checkout}/`;
  return file.startsWith(root) ? file.slice(root.length) : file;
}

function describe(tool: ToolUse, checkout: string): string {
  const input = tool.input ?? {};
  switch (tool.name) {
    case "Read":
      return `Reading ${relative(text(input.file_path), checkout)}`;
    case "Grep":
      return `Searching for ${text(input.pattern)}`;
    case "Glob":
      return `Looking for ${text(input.pattern)}`;
    // How `--json-schema` returns the answer.
    case "StructuredOutput":
      return "Writing up findings";
    default:
      return `Using ${text(tool.name)}`;
  }
}

function toolUses(event: Record<string, unknown>): ToolUse[] {
  const message = event.message as { content?: unknown } | undefined;
  const content = Array.isArray(message?.content) ? (message.content as ToolUse[]) : [];
  return content.filter((block) => block.type === "tool_use");
}

/** Reads one stdout line into `state`; returns what the reviewer is now doing, if that changed. */
export function readLine(line: string, state: StreamState, checkout: string): string | undefined {
  const event = jsonLine(line);
  if (event === null) return undefined;
  if (event.type === "result") {
    state.result = event as ResultEvent;
    return undefined;
  }
  if (event.type === "system" && event.subtype === "api_retry") {
    if (event.error === "rate_limit") state.rateLimited = true;
    return "Waiting to retry the API";
  }
  if (event.type !== "assistant") return undefined;
  const last = toolUses(event).at(-1);
  return last === undefined ? undefined : describe(last, checkout).slice(0, MAX_ACTIVITY);
}
