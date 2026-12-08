import { describe, expect, it } from "vitest";

import { foldIntoDrafts, groupRun, matchIn, type ReviewerFinding } from "./group.ts";
import type { Finding } from "./similarity.ts";

/** A finding in src/auth.ts; `text` is the title, then the body after " | ". */
function f(reviewer: string, line: number, text: string): ReviewerFinding {
  const [title = "", body = ""] = text.split(" | ");
  return { reviewer, path: "src/auth.ts", side: "RIGHT", line, title, body };
}

const draft = (title: string, line = 42): Finding[] => [f("claude", line, title)];

const titles = (groups: ReviewerFinding[][]) =>
  groups.map((g) => g.map((x) => `${x.reviewer}:${x.title}`));

describe("groupRun", () => {
  it("groups the same problem raised by two reviewers, in other words", () => {
    const run = [
      f(
        "claude",
        42,
        "Token is never refreshed | `refreshToken` is not called when the session expires.",
      ),
      f("codex", 44, "Session token expires without refresh"),
      f("codex", 80, "Unbounded retry loop"),
    ];
    expect(titles(groupRun(run))).toEqual([
      ["claude:Token is never refreshed", "codex:Session token expires without refresh"],
      ["codex:Unbounded retry loop"],
    ]);
  });

  it("never merges a reviewer's own findings with each other", () => {
    const run = [f("claude", 10, "Token leak in logs"), f("claude", 11, "Token leaks into logs")];
    expect(groupRun(run)).toHaveLength(2);
  });

  it("pairs one-to-one, strongest first", () => {
    const run = [
      f("claude", 10, "Token leak in logs"),
      f("codex", 12, "Token leaks into the logs"),
      f("codex", 10, "Token written to logs at debug level"),
    ];
    expect(titles(groupRun(run))).toEqual([
      ["claude:Token leak in logs", "codex:Token leaks into the logs"],
      ["codex:Token written to logs at debug level"],
    ]);
  });

  it("keeps groups in the order of their first finding", () => {
    // Merged strongest (closest) first: 1 with 5, then 3 into that group.
    const run = [
      f("a", 100, "Unbounded retry loop"),
      f("a", 10, "Token leak in logs"),
      f("b", 200, "Unused import"),
      f("b", 13, "Token leak in logs"),
      f("b", 300, "Missing timeout"),
      f("c", 11, "Token leak in logs"),
    ];
    expect(groupRun(run).map((g) => g.map((x) => x.line))).toEqual([
      [100],
      [10, 13, 11],
      [200],
      [300],
    ]);
  });

  it("keeps different problems with shared words on nearby lines apart", () => {
    const run = [
      f("claude", 5, "Hardcoded API key | The key is in source."),
      f("codex", 7, "API key sent over plain HTTP | The request uses http, exposing the key."),
    ];
    expect(groupRun(run)).toHaveLength(2);
  });

  it("joins a third reviewer only when the group doesn't have it yet", () => {
    const run = [
      f("claude", 10, "Token leak in logs"),
      f("codex", 10, "Token leaks into logs"),
      f("third", 10, "Logs leak the token"),
      f("third", 11, "Token leak via logs"),
    ];
    const groups = groupRun(run);
    expect(groups[0]?.map((x) => x.reviewer)).toEqual(["claude", "codex", "third"]);
    expect(groups).toHaveLength(2);
  });

  describe("known errors, kept on purpose", () => {
    it("misses synonyms outside the table: two drafts, nothing lost", () => {
      const run = [
        f("claude", 5, "Hardcoded API key | The API key is committed in plain text."),
        f("codex", 5, "Secret committed in source | A credential is checked into the repository."),
      ];
      expect(groupRun(run)).toHaveLength(2);
    });

    it("keeps problems about different code apart", () => {
      const run = [
        f("claude", 5, "Missing validation for `limit`"),
        f("codex", 6, "Missing validation for `offset`"),
      ];
      expect(groupRun(run)).toHaveLength(2);
    });
  });
});

describe("foldIntoDrafts", () => {
  it("folds a later run's finding into the draft it repeats, even from the same reviewer", () => {
    const groups = [[f("claude", 43, "Token never refreshed")], [f("claude", 90, "Unused import")]];
    expect(foldIntoDrafts(groups, [draft("Token is never refreshed")])).toEqual([0, null]);
  });

  it("matches any wording of a group against any wording of a draft", () => {
    const groups = [
      [f("claude", 10, "Something else entirely"), f("codex", 42, "Token is not refreshed")],
    ];
    const drafts = [
      [f("you", 42, "Refresh the session token before it expires")],
      draft("Token is never refreshed"),
    ];
    expect(foldIntoDrafts(groups, drafts)).toEqual([1]);
  });

  it("gives a draft at most one group per run", () => {
    const groups = [
      [f("claude", 42, "Token is never refreshed")],
      [f("claude", 43, "Token not refreshed")],
    ];
    expect(foldIntoDrafts(groups, [draft("Token is never refreshed")])).toEqual([0, null]);
  });
});

describe("matchIn", () => {
  it("finds the existing comment a finding repeats", () => {
    const threads: Finding[] = [
      {
        path: "src/auth.ts",
        side: "RIGHT",
        line: 3,
        title: "",
        body: "Unrelated nit about naming",
      },
      {
        path: "src/auth.ts",
        side: "RIGHT",
        line: 40,
        title: "",
        body: "This token is never refreshed when the session expires",
      },
    ];
    expect(matchIn(f("codex", 42, "Token is never refreshed"), threads)).toBe(1);
    expect(matchIn(f("codex", 42, "Unbounded retry loop"), threads)).toBe(-1);
  });
});
