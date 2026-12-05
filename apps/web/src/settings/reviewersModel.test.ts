import type { Result, ReviewerStatus } from "@okaybox/contracts";
import { describe, expect, it, vi } from "vitest";

import {
  checkedLine,
  createReviewersModel,
  discardLine,
  reviewerState,
  statusLine,
} from "./reviewersModel.ts";

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const no = (message: string): Result<never> => ({
  ok: false,
  error: { code: "internal", message },
});

const reviewer = (change: Partial<ReviewerStatus> = {}): ReviewerStatus => ({
  id: "claude",
  label: "Claude Code",
  installed: true,
  signedIn: true,
  enabled: true,
  ...change,
});

function setup(status: Result<ReviewerStatus[]> = ok([reviewer()])) {
  const bridge = {
    status: vi.fn(async () => status),
    setEnabled: vi.fn(async (): Promise<Result<void>> => ok(undefined)),
  };
  return { bridge, model: createReviewersModel(bridge, () => 42) };
}

describe("createReviewersModel", () => {
  it("checks each reviewer, and says why a check failed", async () => {
    const { model, bridge } = setup();
    await model.check();
    expect(model.store.get()).toEqual({
      reviewers: [reviewer()],
      checking: false,
      checkedAt: 42,
      error: null,
    });
    bridge.status.mockResolvedValueOnce(no("boom"));
    await model.check();
    expect(model.store.get()).toMatchObject({ reviewers: [reviewer()], error: "boom" });
  });

  it("asks once while a check is going", async () => {
    const { model, bridge } = setup();
    await Promise.all([model.check(), model.check()]);
    expect(bridge.status).toHaveBeenCalledTimes(1);
  });

  it("turns a reviewer off and on at once", async () => {
    const { model, bridge } = setup();
    await model.check();
    const off = model.toggle("claude");
    expect(model.store.get().reviewers?.[0]?.enabled).toBe(false);
    await off;
    expect(bridge.setEnabled).toHaveBeenLastCalledWith("claude", false);
    await model.toggle("claude");
    expect(bridge.setEnabled).toHaveBeenLastCalledWith("claude", true);
    expect(model.store.get().reviewers?.[0]?.enabled).toBe(true);
    await model.toggle("nobody");
    expect(bridge.setEnabled).toHaveBeenCalledTimes(2);
  });

  it("puts the switch back when it can't be saved", async () => {
    const { model, bridge } = setup();
    await model.check();
    bridge.setEnabled.mockResolvedValueOnce(no("signed out"));
    await model.toggle("claude");
    expect(model.store.get()).toMatchObject({ error: "signed out" });
    expect(model.store.get().reviewers?.[0]?.enabled).toBe(true);
  });
});

describe("reviewerState", () => {
  it.each([
    [
      { installed: false, signedIn: false },
      { status: "Not installed", ready: false },
    ],
    [
      { installed: false, signedIn: false, installCommand: "npm i -g x" },
      {
        status: "Not installed",
        ready: false,
        fix: { before: "Install it with", command: "npm i -g x" },
      },
    ],
    [
      { signedIn: false, version: "2.1.0", signInCommand: "x login" },
      { status: "Signed out", ready: false, fix: { before: "Sign in with", command: "x login" } },
    ],
    [{ signedIn: false }, { status: "Signed out", ready: false }],
    [{ version: "2.1.0" }, { status: "Signed in", ready: true }],
  ])("%o → %o", (change, expected) => {
    expect(reviewerState(reviewer(change))).toEqual(expected);
  });
});

it("adds what holds a reviewer back to its state", () => {
  expect(statusLine(reviewer())).toBe("Signed in");
  expect(statusLine(reviewer({ limit: { label: "Diff only", message: "m" } }))).toBe(
    "Signed in · Diff only",
  );
});

it("writes the discard rate", () => {
  expect(discardLine({ discarded: 12, decided: 50 })).toBe(
    "You discarded 12 of its last 50 drafts",
  );
});

it("says when the reviewers were last checked", () => {
  expect(checkedLine(1_000, 30_000)).toBe("Checked just now");
  expect(checkedLine(0, 5 * 60_000)).toBe("Checked 5m ago");
});
