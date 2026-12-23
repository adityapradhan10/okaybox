import type { PullRequest, PullRequestTimeline, Result } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { createTimelineModel } from "./timelineModel.ts";

const pr = (number: number) =>
  ({ ref: { owner: "acme", repo: "web", number } }) as unknown as PullRequest;

const timeline = (earlier: number): PullRequestTimeline => ({ items: [], earlier });

function setup(answers: Array<Result<PullRequestTimeline> | Promise<Result<PullRequestTimeline>>>) {
  const asked: number[] = [];
  const model = createTimelineModel({
    timeline: async (ref) => {
      asked.push(ref.number);
      return (await answers.shift()) ?? { ok: true, value: timeline(0) };
    },
  });
  return { asked, model };
}

describe("createTimelineModel", () => {
  it("asks once per PR object, and again for a fetched copy of the PR", async () => {
    const { asked, model } = setup([]);
    const first = pr(1);
    await model.load(first);
    await model.load(first);
    expect(asked).toEqual([1]);
    expect(model.store.get()).toMatchObject({ pr: first, loading: false, timeline: timeline(0) });
    await model.load(pr(1));
    expect(asked).toEqual([1, 1]);
  });

  it("keeps the same PR's timeline while it reloads, but not another PR's", async () => {
    const { promise: pending, resolve: answer } =
      Promise.withResolvers<Result<PullRequestTimeline>>();
    const { model } = setup([{ ok: true, value: timeline(4) }, pending]);
    await model.load(pr(1));
    const loading = model.load(pr(1));
    expect(model.store.get()).toMatchObject({ loading: true, timeline: timeline(4) });
    answer({ ok: true, value: timeline(5) });
    await loading;
    void model.load(pr(2));
    expect(model.store.get()).toMatchObject({ loading: true, timeline: null });
  });

  it("drops an answer for a PR that's no longer shown", async () => {
    const { promise: pending, resolve: answer } =
      Promise.withResolvers<Result<PullRequestTimeline>>();
    const { model } = setup([pending, { ok: true, value: timeline(2) }]);
    const late = model.load(pr(1));
    await model.load(pr(2));
    answer({ ok: true, value: timeline(9) });
    await late;
    expect(model.store.get().timeline).toEqual(timeline(2));
  });

  it("says why it failed, and tries again", async () => {
    const { asked, model } = setup([
      { ok: false, error: { code: "github_error", message: "No." } },
    ]);
    await model.load(pr(1));
    expect(model.store.get()).toMatchObject({ loading: false, error: "No." });
    await model.retry();
    expect(asked).toEqual([1, 1]);
    expect(model.store.get()).toMatchObject({ error: null, timeline: timeline(0) });
    model.reset();
    await model.retry();
    expect(model.store.get().pr).toBeNull();
  });
});
