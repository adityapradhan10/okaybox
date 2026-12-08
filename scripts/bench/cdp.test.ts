import { expect, it, vi } from "vitest";

import { settle } from "./cdp.ts";

it("settles the command a reply answers, and ignores events", () => {
  const ok = { resolve: vi.fn(), reject: vi.fn() };
  const failed = { resolve: vi.fn(), reject: vi.fn() };
  const waiting = new Map([
    [1, ok],
    [2, failed],
  ]);
  settle(waiting, { result: "event" });
  settle(waiting, { id: 1, result: { value: 3 } });
  settle(waiting, { id: 2, error: { message: "no such node" } });
  expect(ok.resolve).toHaveBeenCalledWith({ value: 3 });
  expect(failed.reject).toHaveBeenCalledWith(new Error("no such node"));
  expect(waiting.size).toBe(0);
});
