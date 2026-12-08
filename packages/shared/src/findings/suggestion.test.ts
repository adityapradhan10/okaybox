import { describe, expect, it } from "vitest";

import { draftText, suggestionDiff, textParts } from "./suggestion.ts";

describe("draftText", () => {
  it("adds the suggestion as a block, and leaves a comment without one alone", () => {
    expect(draftText({ body: "Guard it." })).toBe("Guard it.");
    expect(draftText({ body: "Guard it.", suggestion: "  if (!a) return;\n" })).toBe(
      "Guard it.\n\n```suggestion\n  if (!a) return;\n```",
    );
  });

  it("fences code that has backticks with a longer fence, so it reads back whole", () => {
    const suggestion = "a\n````\nb";
    expect(textParts(draftText({ body: "Why", suggestion }))).toEqual([
      { kind: "text", text: "Why\n" },
      { kind: "suggestion", text: suggestion },
    ]);
  });
});

describe("textParts", () => {
  it("keeps an empty suggestion, which deletes the lines", () => {
    expect(textParts("```suggestion\n```")).toEqual([{ kind: "suggestion", text: "" }]);
  });
});

describe("suggestionDiff", () => {
  it("shows only the changed lines as changed", () => {
    expect(suggestionDiff(["a", "b", "c"], "a\nx\ny\nc")).toEqual([
      { kind: "same", text: "a" },
      { kind: "deleted", text: "b" },
      { kind: "added", text: "x" },
      { kind: "added", text: "y" },
      { kind: "same", text: "c" },
    ]);
  });

  it("never counts a repeated line twice", () => {
    expect(suggestionDiff(["a"], "a\na")).toEqual([
      { kind: "same", text: "a" },
      { kind: "added", text: "a" },
    ]);
    expect(suggestionDiff(["a", "b"], "")).toEqual([
      { kind: "deleted", text: "a" },
      { kind: "deleted", text: "b" },
    ]);
  });
});
