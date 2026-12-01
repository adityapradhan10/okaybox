import { describe, expect, it } from "vitest";

import { commitMessageProblems } from "./commit-message.ts";

describe("commitMessageProblems", () => {
  it.each([
    "Add the diff model",
    "Add the diff model\n\nSo files render in one pass.\n\nCo-Authored-By: A <a@example.com>\n",
    "Add x\n# Please enter the commit message\n",
    "Add x\n# ------------------------ >8 ------------------------\nfeat: diff",
    'Revert "Add x"\n\nThis reverts commit abc.',
  ])("accepts %j", (message) => {
    expect(commitMessageProblems(message)).toEqual([]);
  });

  it.each([
    ["", "The message is empty."],
    ["# only a comment\n", "The message is empty."],
    ["feat: add the diff model", "Drop the prefix"],
    ["fix(ui)!: crash", "Drop the prefix"],
    ["A".repeat(73), "keep it to 72"],
    ["Add x\nand y", "blank line"],
  ])("rejects %j", (message, problem) => {
    expect(commitMessageProblems(message).join(" ")).toContain(problem);
  });
});
