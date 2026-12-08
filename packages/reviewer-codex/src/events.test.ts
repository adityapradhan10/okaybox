import { describe, expect, it } from "vitest";

import { readLine, type EventState } from "./events.ts";

const checkout = "/data/checkouts/acme/web/abc123";

const event = (type: string, item: Record<string, unknown>) =>
  JSON.stringify({ type, item: { id: "item_0", ...item } });

const read = (line: string, state: EventState = { errors: [] }) => readLine(line, state, checkout);

describe("readLine", () => {
  it("describes a command when it starts, without its shell wrapper or the checkout path", () => {
    const run = (command: string) =>
      read(event("item.started", { type: "command_execution", command, status: "in_progress" }));
    expect(run(`/bin/bash -lc 'rg -n limit ${checkout}/src'`)).toBe("Running rg -n limit src");
    expect(run(`bash -lc "cat ${checkout}/a.ts"`)).toBe("Running cat a.ts");
    expect(run("/bin/zsh -lc ls")).toBe("Running ls");
    expect(run("git diff HEAD~1")).toBe("Running git diff HEAD~1");
    expect(
      read(event("item.completed", { type: "command_execution", command: "ls", exit_code: 0 })),
    ).toBeUndefined();
  });

  it("describes reasoning and the answer", () => {
    expect(read(event("item.completed", { type: "reasoning", text: "**Reading**" }))).toBe(
      "Thinking",
    );
    expect(read(event("item.completed", { type: "agent_message", text: "{}" }))).toBe(
      "Writing up findings",
    );
    expect(read(event("item.started", { type: "todo_list", items: [] }))).toBeUndefined();
  });

  it("keeps a progress line short", () => {
    const line = read(
      event("item.started", { type: "command_execution", command: "y".repeat(500) }),
    );
    expect(line).toHaveLength(120);
  });

  it("keeps error messages and shows reconnects", () => {
    const state: EventState = { errors: [] };
    expect(read(JSON.stringify({ type: "error", message: "Reconnecting... 2/5" }), state)).toBe(
      "Waiting to retry the API",
    );
    expect(
      read(JSON.stringify({ type: "turn.failed", error: { message: "401 Unauthorized" } }), state),
    ).toBeUndefined();
    read(JSON.stringify({ type: "turn.failed" }), state);
    expect(state.errors).toEqual(["Reconnecting... 2/5", "401 Unauthorized", ""]);
  });

  it("ignores lines that aren't JSON events", () => {
    const state: EventState = { errors: [] };
    const lines = ["", "not json", "42", "null", JSON.stringify({ type: "item.started" })];
    for (const line of [...lines, JSON.stringify({ type: "turn.completed", usage: {} })]) {
      expect(read(line, state)).toBeUndefined();
    }
    expect(state).toEqual({ errors: [] });
  });
});
