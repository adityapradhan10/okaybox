import { describe, expect, it } from "vitest";

import { subjects, tokens, tokensOf, withoutSuggestions } from "./tokens.ts";

describe("tokens", () => {
  it("splits camelCase, strips accents and drops stop words and short words", () => {
    expect([...tokens("The refreshToken in café x")]).toEqual(["refresh", "token", "cafe"]);
  });

  it("maps synonyms and stems suffixes", () => {
    expect([...tokens("undefined nil None")]).toEqual(["null"]);
    expect([...tokens("exceptions swallowed")]).toEqual(["error", "ignore"]);
    expect([...tokens("leaks leaking leaked")]).toEqual(["leak"]);
    expect([...tokens("queries parsing parsed files class status")]).toEqual([
      "query",
      "pars",
      "class",
      "status",
    ]);
  });
});

describe("subjects", () => {
  it("reads identifiers from backticks only", () => {
    expect([...subjects("Check `new Date(str)` and saveUser")]).toEqual(["new", "date", "str"]);
    expect(subjects("No code here").size).toBe(0);
  });
});

describe("withoutSuggestions", () => {
  it("drops suggestion blocks, keeping the comment", () => {
    const body = "Use a guard.\n```suggestion\nif (!user) return;\n```\nThanks.";
    expect(withoutSuggestions(body)).toBe("Use a guard.\nThanks.");
  });

  it("closes only on a fence at least as long as the opening one", () => {
    const body = "Before\n````suggestion\nconst s = ```;\n```\nstill code\n````\nAfter";
    expect(withoutSuggestions(body)).toBe("Before\nAfter");
  });

  it("keeps other code blocks and drops an unclosed suggestion to the end", () => {
    expect(withoutSuggestions("```ts\nconst a = 1;\n```")).toBe("```ts\nconst a = 1;\n```");
    expect(withoutSuggestions("Fix:\n```suggestion\nreturn 1;")).toBe("Fix:");
  });

  it("leaves suggestion code out of the compared words", () => {
    const t = tokensOf({ title: "Guard", body: "```suggestion\ntelemetry()\n```" });
    expect(t.all.has("telemetry")).toBe(false);
  });
});

describe("tokensOf", () => {
  it("tokenizes a finding once", () => {
    const finding = { title: "Token leak", body: "Leaks the token" };
    expect(tokensOf(finding)).toBe(tokensOf(finding));
  });
});
