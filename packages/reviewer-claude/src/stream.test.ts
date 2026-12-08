import { describe, expect, it } from "vitest";

import { readLine, type StreamState } from "./stream.ts";

const checkout = "/data/checkouts/acme/web/abc123";

const assistant = (...content: unknown[]) =>
  JSON.stringify({ type: "assistant", message: { content } });

const tool = (name: string, input: Record<string, unknown>) => ({ type: "tool_use", name, input });

const read = (line: string, state: StreamState = { rateLimited: false }) =>
  readLine(line, state, checkout);

describe("readLine", () => {
  it("describes the last tool call in a message, with paths inside the checkout", () => {
    expect(read(assistant({ type: "text", text: "Let me look." }))).toBeUndefined();
    expect(read(assistant(tool("Read", { file_path: `${checkout}/src/a.ts` })))).toBe(
      "Reading src/a.ts",
    );
    expect(read(assistant(tool("Read", { file_path: "/etc/hosts" })))).toBe("Reading /etc/hosts");
    expect(
      read(assistant(tool("Glob", { pattern: "**/*.ts" }), tool("Grep", { pattern: "x" }))),
    ).toBe("Searching for x");
    expect(read(assistant(tool("Glob", { pattern: "src/**" })))).toBe("Looking for src/**");
    expect(read(assistant({ type: "tool_use", name: "StructuredOutput" }))).toBe(
      "Writing up findings",
    );
    expect(read(assistant({ type: "tool_use", name: "Task" }))).toBe("Using Task");
  });

  it("keeps a progress line short", () => {
    const line = read(assistant(tool("Grep", { pattern: "y".repeat(500) })));
    expect(line).toHaveLength(120);
  });

  it("keeps the result and notes rate-limit retries", () => {
    const state: StreamState = { rateLimited: false };
    expect(read(JSON.stringify({ type: "system", subtype: "init" }), state)).toBeUndefined();
    expect(
      read(JSON.stringify({ type: "system", subtype: "api_retry", error: "server_error" }), state),
    ).toBe("Waiting to retry the API");
    expect(state.rateLimited).toBe(false);
    read(JSON.stringify({ type: "system", subtype: "api_retry", error: "rate_limit" }), state);
    expect(state.rateLimited).toBe(true);
    read(JSON.stringify({ type: "result", is_error: false, structured_output: {} }), state);
    expect(state.result).toEqual({ type: "result", is_error: false, structured_output: {} });
  });

  it("ignores lines that aren't JSON events", () => {
    const state: StreamState = { rateLimited: false };
    for (const line of ["", "not json", "42", "null", JSON.stringify({ type: "assistant" })]) {
      expect(read(line, state)).toBeUndefined();
    }
    expect(state).toEqual({ rateLimited: false });
  });
});
