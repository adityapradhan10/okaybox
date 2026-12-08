import type { SkipReason } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { draft, file, run, source, summary } from "./fixtures.test-support.ts";
import {
  approvedLine,
  chipsOf,
  codeSpans,
  detailsLabel,
  coverageLine,
  draftPlace,
  hiddenLine,
  hiddenWhy,
  outdatedLine,
  raisedBy,
  runTime,
  sectionStatus,
  SEVERITY,
  severityTone,
  summaryLine,
} from "./format.ts";
import { chosenIn, detailsOf, EMPTY, foundNewCommits, isNew, wayOutOf } from "./view.ts";

const skipped = (path: string, reason: SkipReason) => ({ ...file(path), reason });
const partly = {
  reviewed: [file("a.ts")],
  skipped: [skipped("b.ts", "budget"), skipped("c.lock", "lockfile")],
};

const reviewer = (id: string) => ({ id, label: id, installed: true, signedIn: true });

describe("runs", () => {
  it("says what a run would cover", () => {
    expect(coverageLine({ reviewed: [file("a.ts")], skipped: [] })).toBe("Reviews 1 file");
    expect(coverageLine(partly)).toBe("Reviews 1 of 3 files · 1 past the size budget");
    expect(coverageLine({ ...partly, skipped: [skipped("c.lock", "lockfile")] })).toBe(
      "Reviews 1 of 2 files",
    );
    expect(coverageLine(null)).toContain("couldn't read the diff");
  });

  it("sums up a finished run, with its commit once the PR moved on", () => {
    const counts = { ...summary, added: 3, hiddenByDiscards: 1, outsideDiff: 2 };
    const done = run({ status: "done", summary: counts, coverage: partly });
    expect(summaryLine(done, "h1")).toBe(
      "3 new · 1 hidden by discards · 2 dropped, outside the diff · reviewed 1 of 3 files",
    );
    expect(summaryLine(run({ summary, headSha: "0123456789" }), "h2")).toBe(
      "no findings · reviewed 1 file at 0123456",
    );
  });

  it("says where the section is", () => {
    const now = 200_000;
    expect(sectionStatus(EMPTY, now)).toBe("");
    expect(sectionStatus({ ...EMPTY, drafts: [] }, now)).toBe("Not run yet.");
    expect(sectionStatus({ ...EMPTY, drafts: [draft("d")] }, now)).toBe(
      "Drafts from earlier runs.",
    );
    expect(sectionStatus({ ...EMPTY, runs: [run()] }, now)).toBe("Running on h1.");
    const done = [
      run({ status: "done", finishedAt: 20_000 }),
      run({ status: "failed", finishedAt: 10_000, reviewer: "two", label: "Two" }),
    ];
    expect(sectionStatus({ ...EMPTY, runs: done }, now)).toBe("One and Two, 3 min ago.");
  });

  it("times a run", () => {
    expect(runTime(run(), 73_000)).toBe("1:12");
    expect(runTime(run({ finishedAt: 9000 }), 73_000)).toBe("0:08");
  });

  it("has details for output, and for files a finished or too large run left out", () => {
    const failure = { kind: "crashed", message: "m", output: "trace" } as const;
    expect(detailsOf(run({ status: "failed", failure }))).toBe("output");
    expect(detailsOf(run({ status: "done", coverage: partly }))).toBe("files");
    expect(detailsOf(run({ coverage: partly }))).toBeNull();
    const large = { kind: "too_large", message: "m" } as const;
    expect(detailsOf(run({ status: "failed", failure: large, coverage: partly }))).toBe("files");
    expect(detailsOf(run({ status: "done" }))).toBeNull();
  });

  it("labels a run's details, and offers one way out of a run that added nothing", () => {
    const failure = { kind: "crashed", message: "m", output: "trace" } as const;
    const crashed = run({ status: "failed", failure });
    expect(detailsLabel(crashed, false)).toBe("Show its output");
    expect(detailsLabel(crashed, true)).toBe("Hide its output");
    expect(detailsLabel(run({ status: "done", coverage: partly }), true)).toBe("2 not reviewed");
    expect(detailsLabel(run(), false)).toBeNull();
    expect(wayOutOf(crashed)).toBe("again");
    expect(wayOutOf(run({ status: "stopped" }))).toBe("again");
    expect(wayOutOf(run({ status: "done" }))).toBeNull();
    const moved = { kind: "new_commits", message: "m" } as const;
    expect(wayOutOf(run({ status: "failed", failure: moved }))).toBe("reload");
    expect(
      wayOutOf(run({ status: "failed", failure: { kind: "too_large", message: "m" } })),
    ).toBeNull();
  });

  it("runs again only what didn't finish on this head, and everything once all did", () => {
    const choice = { reviewers: [reviewer("one"), reviewer("two")], coverage: null };
    const done = run({ status: "done" });
    const failed = run({ id: "r2", reviewer: "two", status: "failed" });
    const view = { ...EMPTY, headSha: "h1", choice };
    expect(chosenIn({ ...view, runs: [done, failed] })).toEqual(["two"]);
    expect(chosenIn({ ...view, runs: [done, { ...failed, status: "done" }] })).toEqual([
      "one",
      "two",
    ]);
    expect(chosenIn({ ...view, headSha: "h2", runs: [done] })).toEqual(["one", "two"]);
    expect(chosenIn({ ...view, runs: [run()] })).toEqual(["two"]);
  });

  it("knows new commits a run found, until they're loaded", () => {
    const failure = { kind: "new_commits", message: "m" } as const;
    const view = { ...EMPTY, headSha: "h1", runs: [run({ status: "failed", failure })] };
    expect(foundNewCommits(view)).toBe(true);
    expect(foundNewCommits({ ...view, headSha: "h2" })).toBe(false);
  });
});

describe("drafts", () => {
  it("says where one points", () => {
    expect(draftPlace(draft("d"), "h1")).toBe("a.ts:4");
    expect(draftPlace(draft("d", { endLine: 6, side: "LEFT" }), "h2")).toBe(
      "a.ts:4–6 (deleted) at h1",
    );
  });

  it("credits every reviewer", () => {
    expect(raisedBy(draft("d"))).toBe("One");
    expect(raisedBy(draft("d", { sources: [source("One"), source("Two")] }))).toBe(
      "One and Two agree",
    );
    expect(raisedBy(draft("d", { own: true, sources: [] }))).toBe("You");
    expect(raisedBy(draft("d", { own: true }))).toBe("You · One");
  });

  it("chips You if the viewer wrote it, then each reviewer", () => {
    const both = draft("d", { sources: [source("One"), source("Two")] });
    expect(chipsOf(both)).toEqual(["One", "Two"]);
    expect(chipsOf({ ...both, edited: true })).toEqual(["One", "Two"]);
    expect(chipsOf({ ...both, own: true })).toEqual(["You", "One", "Two"]);
  });

  it("counts hidden ones by why", () => {
    const discarded = draft("d", { status: "discarded" });
    const like = draft("l", { status: "hidden", hiddenBy: { kind: "discarded" } });
    const thread = draft("t", { status: "hidden", hiddenBy: { kind: "on-github", url: "u" } });
    expect(hiddenLine([discarded, like])).toBe("2 hidden by discards");
    expect(hiddenLine([thread])).toBe("1 hidden, already on GitHub");
    expect(hiddenLine([discarded, like, thread])).toBe(
      "3 hidden: 2 by discards, 1 already on GitHub",
    );
    expect([discarded, like].map(hiddenWhy)).toEqual(["Discarded", "Like a draft you discarded"]);
  });

  it("marks one new only until it's decided", () => {
    const view = { ...EMPTY, runs: [run()] };
    expect(isNew(view, draft("d", { runId: "r1" }))).toBe(true);
    expect(isNew(view, draft("d", { runId: "r0" }))).toBe(false);
    expect(isNew(view, draft("d", { runId: "r1", status: "approved" }))).toBe(false);
  });

  it("counts approvals", () => {
    const drafts = [
      draft("a", { status: "approved" }),
      draft("b"),
      draft("c", { status: "hidden" }),
    ];
    expect(approvedLine({ ...EMPTY, drafts })).toBe("1 of 2 drafts approved.");
  });

  it("finds code spans, and leaves fences alone", () => {
    expect(codeSpans("Use `res.ok` here")).toEqual(["Use ", "res.ok", " here"]);
    expect(codeSpans("```ts\na\n```")).toEqual(["```ts\na\n```"]);
  });
});

describe("outdated drafts", () => {
  it("counts them in one line", () => {
    expect(outdatedLine(1)).toBe("1 outdated: the code changed since it was drafted");
    expect(outdatedLine(3)).toBe("3 outdated: the code changed since they were drafted");
  });
});

describe("severity", () => {
  it("labels each severity and gives it a badge tone", () => {
    expect(SEVERITY.critical).toBe("Critical");
    expect(severityTone("critical")).toBe("danger");
    expect(severityTone("high")).toBe("danger");
    expect(severityTone("medium")).toBe("warning");
    expect(severityTone("low")).toBe("neutral");
  });
});
