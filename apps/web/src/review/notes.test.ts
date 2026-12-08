import { describe, expect, it } from "vitest";

import { draft } from "./fixtures.test-support.ts";
import { commentOf, composedAt, notesIn, withComposer } from "./notes.ts";
import { countsByPath, EMPTY, type ReviewView } from "./view.ts";

const at = { path: "a.ts", side: "RIGHT", line: 4 } as const;
const onHead: ReviewView = { ...EMPTY, headSha: "h1" };

describe("the comment being written", () => {
  it("starts on the head on screen and takes focus in the diff", () => {
    expect(composedAt(EMPTY, at)).toEqual({});
    expect(composedAt(onHead, at)).toEqual({
      composer: { at, headSha: "h1", text: "", saving: false, error: null },
      place: "diff",
      focus: { id: "composer", place: "diff" },
    });
  });

  it("keeps its text when it moves to other lines", () => {
    const writing = { ...onHead, ...composedAt(onHead, at) };
    const typed = { ...writing, ...withComposer(writing, { text: "Why?" }) };
    const moved = composedAt(typed, { ...at, line: 9 });
    expect(moved.composer).toMatchObject({ at: { line: 9 }, text: "Why?" });
    const saving = { ...typed, ...withComposer(typed, { saving: true }) };
    expect(composedAt(saving, { ...at, line: 9 })).toEqual({});
  });

  it("sends its lines and text, nothing while blank or saving, and not on an old head", () => {
    const writing = (change: Partial<ReviewView["composer"] & object>, view = onHead) => {
      const started = { ...view, ...composedAt(view, at) };
      return { ...started, ...withComposer(started, change) };
    };
    expect(commentOf(onHead)).toBeNull();
    expect(commentOf(writing({ text: "  " }))).toBeNull();
    expect(commentOf(writing({ text: "Why?", saving: true }))).toBeNull();
    expect(commentOf(writing({ text: "Why?" }))).toEqual({ ...at, body: "Why?" });
    const range = { ...at, endLine: 6 };
    expect(commentOf(writing({ text: "Why?", at: range }))).toEqual({ ...range, body: "Why?" });
    const moved = { ...writing({ text: "Why?" }), headSha: "h2" };
    expect(commentOf(moved)).toMatch(/new commits/);
  });

  it("changes nothing when there's none", () => {
    expect(withComposer(EMPTY, { text: "x" })).toEqual({});
  });
});

describe("notesIn", () => {
  it("puts the drafts on the diff's head, and the comment, under their files", () => {
    const drafts = [
      draft("d1", { endLine: 6 }),
      draft("d2", { headSha: "old" }),
      draft("d3", { status: "discarded" }),
      draft("d4", { path: "b.ts", side: "LEFT", status: "approved" }),
    ];
    const notes = notesIn(drafts, { path: "b.ts", side: "RIGHT", line: 2 }, "h1");
    expect(notes.get("a.ts")).toEqual([
      { side: "RIGHT", line: 4, endLine: 6, note: { kind: "draft", id: "d1" } },
    ]);
    expect(notes.get("b.ts")).toEqual([
      { side: "LEFT", line: 4, note: { kind: "draft", id: "d4" } },
      { side: "RIGHT", line: 2, note: { kind: "composer" } },
    ]);
    expect(notesIn(null, null, "h1").size).toBe(0);
  });
});

describe("countsByPath", () => {
  it("counts the drafts the viewer can still decide on, per file", () => {
    const drafts = [
      draft("d1"),
      draft("d2", { status: "approved" }),
      draft("d3", { status: "hidden" }),
      draft("d4", { path: "b.ts" }),
    ];
    expect([...countsByPath(drafts)]).toEqual([
      ["a.ts", 2],
      ["b.ts", 1],
    ]);
    expect(countsByPath(null).size).toBe(0);
  });
});
