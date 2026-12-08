import { describe, expect, it } from "vitest";

import { isSendable, missingFrom } from "./post.ts";

describe("isSendable", () => {
  it("takes only approved drafts on the commit being reviewed", () => {
    const draft = { status: "approved", headSha: "h1" };
    expect(isSendable(draft, "h1")).toBe(true);
    expect(isSendable(draft, "h2")).toBe(false);
    expect(isSendable(draft, null)).toBe(false);
    expect(isSendable({ ...draft, outdatedOn: "h1" }, "h1")).toBe(false);
    for (const status of ["pending", "discarded", "hidden", "posted"]) {
      expect(isSendable({ ...draft, status }, "h1")).toBe(false);
    }
  });
});

describe("missingFrom", () => {
  it("lets an approval go alone", () => {
    expect(missingFrom({ event: "APPROVE", summary: "", drafts: 0 })).toBeNull();
  });

  it("asks a comment for a draft or a summary", () => {
    expect(missingFrom({ event: "COMMENT", summary: " \n", drafts: 0 })).toMatch(/draft or/);
    expect(missingFrom({ event: "COMMENT", summary: "", drafts: 1 })).toBeNull();
    expect(missingFrom({ event: "COMMENT", summary: "Hi", drafts: 0 })).toBeNull();
  });

  it("asks a request for changes for a summary, drafts or not", () => {
    expect(missingFrom({ event: "REQUEST_CHANGES", summary: "", drafts: 3 })).toMatch(/summary/);
    expect(missingFrom({ event: "REQUEST_CHANGES", summary: "Cap it", drafts: 0 })).toBeNull();
  });
});
