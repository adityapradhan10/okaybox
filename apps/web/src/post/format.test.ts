import { describe, expect, it } from "vitest";

import { draft } from "../review/fixtures.test-support.ts";
import { EMPTY, type ReviewView } from "../review/view.ts";
import {
  eventsFor,
  isViewer,
  leftOutLine,
  missingIn,
  newReviewLine,
  sendableIn,
} from "./format.ts";

const view = (change: Partial<ReviewView>): ReviewView => ({ ...EMPTY, headSha: "h1", ...change });

const approved = draft("a", { status: "approved" });

describe("what the post sheet sends", () => {
  it("takes approved drafts on the commit on screen, and says what it leaves out", () => {
    const review = view({
      drafts: [
        approved,
        draft("b"),
        draft("c", { outdatedOn: "h1" }),
        draft("d", { status: "approved", headSha: "h0" }),
        draft("e", { status: "discarded" }),
        draft("f", { status: "hidden" }),
        draft("g", { status: "posted" }),
      ],
      edits: new Map([
        ["a", "text"],
        ["g", "posted since"],
      ]),
      composer: {
        at: { path: "a.ts", side: "RIGHT", line: 1 },
        headSha: "h1",
        text: "Hm",
        saving: false,
        error: null,
      },
    });
    expect(sendableIn(review).map(({ id }) => id)).toEqual(["a"]);
    expect(leftOutLine(review)).toBe(
      "1 pending · 1 outdated · 1 approved on another commit · 1 discarded · 1 hidden · 1 unsaved edit · 1 unsaved comment won't be sent.",
    );
  });

  it("says nothing when everything goes", () => {
    expect(leftOutLine(view({ drafts: [approved] }))).toBeNull();
    expect(leftOutLine(view({}))).toBeNull();
  });

  it("waits for the drafts, then asks for what's missing", () => {
    const comment = { event: "COMMENT", summary: "", headSha: "h1" } as const;
    expect(missingIn(comment, view({}))).toMatch(/Loading/);
    expect(missingIn(comment, view({ drafts: [] }))).toMatch(/Approve a draft/);
    expect(missingIn(comment, view({ drafts: [approved] }))).toBeNull();
  });

  it("refuses once the PR is on another commit than the sheet opened on", () => {
    const approve = { event: "APPROVE", summary: "", headSha: "h0" } as const;
    expect(missingIn(approve, view({ drafts: [approved] }))).toMatch(/reloaded behind/);
  });
});

describe("newReviewLine", () => {
  const at = Date.parse("2026-12-08T10:00:00Z");
  it("says what kind of review, how many comments and when", () => {
    const found = {
      url: "u",
      state: "APPROVED",
      submittedAt: "2026-12-08T09:57:00Z",
      comments: 1,
    } as const;
    expect(newReviewLine(found, at)).toBe("Approved with 1 comment, 3 min ago");
    const pending = { url: "u", state: "COMMENTED", submittedAt: null, comments: 2 } as const;
    expect(newReviewLine(pending, at)).toBe("Commented with 2 comments");
  });
});

describe("the viewer's own PR", () => {
  it("offers only Comment there, and every kind elsewhere", () => {
    expect(eventsFor(true)).toEqual(["COMMENT"]);
    expect(eventsFor(false)).toEqual(["COMMENT", "APPROVE", "REQUEST_CHANGES"]);
  });

  it("knows the viewer by login, whatever the case", () => {
    expect(isViewer("Octo", "octo")).toBe(true);
    expect(isViewer("dev", "octo")).toBe(false);
    expect(isViewer(undefined, "octo")).toBe(false);
    expect(isViewer("octo", null)).toBe(false);
  });
});
