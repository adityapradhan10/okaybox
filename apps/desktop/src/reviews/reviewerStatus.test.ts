import type { Result } from "@okaybox/contracts";
import type { Detection, ReviewerAdapter } from "@okaybox/reviewer-core";
import { expect, it } from "vitest";

import { createReviewerStatus, type ReviewerStatusDeps } from "./reviewerStatus.ts";

const adapter = (id: string, detected: Detection | Error, extra: Partial<ReviewerAdapter> = {}) =>
  ({
    id,
    label: id.toUpperCase(),
    detect: () =>
      detected instanceof Error ? Promise.reject(detected) : Promise.resolve(detected),
    run: () => Promise.reject(new Error("never runs")),
    ...extra,
  }) satisfies ReviewerAdapter;

function setup(rates: ReviewerStatusDeps["drafts"]["discardRates"] = async () => ({})) {
  const off: string[] = [];
  const service = createReviewerStatus({
    adapters: [
      adapter("claude", { installed: true, signedIn: true }, { installCommand: "npm i -g c" }),
      adapter("codex", { installed: true, signedIn: false, version: "1.2.3" }),
      adapter("other", new Error("boom")),
    ],
    drafts: { discardRates: rates },
    switches: {
      off: async () => [...off],
      set: async (id, enabled) => {
        off.splice(0, off.length, ...off.filter((o) => o !== id), ...(enabled ? [] : [id]));
        return { ok: true, value: undefined };
      },
    },
  });
  return { service, off };
}

const value = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
};

it("lists every reviewer with its state, switch, install command and discard rate", async () => {
  const { service } = setup(async () => ({ claude: { discarded: 12, decided: 50 } }));
  value(await service.setEnabled("codex", false));
  expect(value(await service.status())).toEqual([
    {
      id: "claude",
      label: "CLAUDE",
      installCommand: "npm i -g c",
      installed: true,
      signedIn: true,
      enabled: true,
      discards: { discarded: 12, decided: 50 },
    },
    {
      id: "codex",
      label: "CODEX",
      installed: true,
      signedIn: false,
      version: "1.2.3",
      enabled: false,
    },
    { id: "other", label: "OTHER", installed: false, signedIn: false, enabled: true },
  ]);
});

it("still says whether reviewers run when the drafts can't be read", async () => {
  const { service } = setup(() => Promise.reject(new Error("bad file")));
  expect(value(await service.status()).map((r) => r.discards)).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});

it("turns reviewers off and on, and refuses an unknown one", async () => {
  const { service } = setup();
  value(await service.setEnabled("codex", false));
  expect((await service.turnedOn()).map((a) => a.id)).toEqual(["claude", "other"]);
  value(await service.setEnabled("codex", true));
  expect(await service.turnedOn()).toHaveLength(3);
  expect(await service.setEnabled("nobody", false)).toMatchObject({
    ok: false,
    error: { code: "invalid_input" },
  });
});
