import { describe, expect, it } from "vitest";

import { anchors, fingerprint, fnv1a, hiddenBy, lineHash } from "./discard.ts";
import type { Finding } from "./similarity.ts";

const FILE = [
  "export async function save(user: User) {",
  "  try {",
  "    await db.insert(user);",
  "  } catch (err) {",
  "    // ignore",
  "  }",
  "}",
  "",
  "export async function remove(id: string) {",
  "  const removed = await db.delete(id).catch(() => null);",
  "  return removed !== null;",
  "}",
];

/** The file as line number → text, shifted down by `offset` lines. */
function linesOf(offset = 0, file = FILE): Map<number, string> {
  return new Map(file.map((text, i) => [i + 1 + offset, text]));
}

function finding(line: number, title: string, body = ""): Finding {
  return { path: "src/db.ts", side: "RIGHT", line, title, body };
}

const discarded = fingerprint(
  finding(4, "Error swallowed in catch", "The exception from insert is ignored."),
  linesOf(),
);

function hidden(f: Finding, lines = linesOf()) {
  return hiddenBy(f, anchors(f, lines), [discarded]);
}

describe("fnv1a", () => {
  it("matches the reference values", () => {
    expect(fnv1a("")).toBe("811c9dc5");
    expect(fnv1a("a")).toBe("e40c292c");
    expect(fnv1a("foobar")).toBe("bf9cf968");
  });

  it("ignores whitespace in line hashes", () => {
    expect(lineHash("  await db.insert(user);\r")).toBe(lineHash("await db.insert( user );"));
  });
});

describe("anchors", () => {
  it("hashes two lines either side, skipping trivial lines", () => {
    // Lines 2–6: "try {", "await db.insert(user);", "} catch (err) {", "// ignore", "}"
    expect(anchors(finding(4, "x"), linesOf())).toEqual(
      ["  try {", "    await db.insert(user);", "  } catch (err) {", "    // ignore"].map(lineHash),
    );
  });
});

describe("hiddenBy", () => {
  it("hides the same finding after the code moved", () => {
    expect(hidden(finding(19, "Error swallowed in catch"), linesOf(15))).toBe(discarded);
  });

  it("hides the other reviewer's wording of it", () => {
    expect(hidden(finding(4, "`insert` failure silently ignored"))).toBe(discarded);
  });

  it("hides it when the anchor window is one line off", () => {
    expect(hidden(finding(5, "Error swallowed"))).toBe(discarded);
  });

  it("hides very close words anywhere in the same file, never in another", () => {
    expect(hidden(finding(40, "Error swallowed in catch"))).toBe(discarded);
    expect(
      hidden({ ...finding(4, "Error swallowed in catch"), path: "src/other.ts" }),
    ).toBeUndefined();
  });

  it("shows looser words away from the discarded code", () => {
    expect(hidden(finding(11, "Insert failure is not reported"))).toBeUndefined();
  });

  it("shows a different problem on the same lines", () => {
    expect(
      hidden(finding(4, "Avoid `select *`", "Selecting all columns is wasteful.")),
    ).toBeUndefined();
  });

  it("needs very close words when the code changed", () => {
    const edited = linesOf(
      0,
      FILE.map((t) => t.replace("db.", "store.").replace("(err)", "(e)").replace("ignore", "skip")),
    );
    expect(hidden(finding(5, "Error swallowed in catch"), edited)).toBe(discarded);
    expect(hidden(finding(5, "Insert failure is not reported"), edited)).toBeUndefined();
  });

  it("hides a second occurrence of the same problem in the file (known error)", () => {
    expect(hidden(finding(11, "Error swallowed in catch"))).toBe(discarded);
  });

  it("hides another occurrence wrapped in identical code (known error)", () => {
    const twice = [...FILE.slice(0, 7), ...FILE.slice(0, 7)];
    expect(hidden(finding(11, "Error swallowed in catch"), linesOf(0, twice))).toBe(discarded);
  });

  it("brings a finding back after its file is renamed (known error)", () => {
    expect(
      hidden({ ...finding(4, "Error swallowed in catch"), path: "src/store.ts" }),
    ).toBeUndefined();
  });
});
