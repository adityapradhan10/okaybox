import { describe, expect, it } from "vitest";

import { FINDINGS_SCHEMA, parseFindings } from "./schema.ts";

const raw = {
  file: "src/a.ts",
  line: 3,
  endLine: null,
  side: "RIGHT",
  severity: "high",
  category: "correctness",
  title: "Off by one",
  body: "The loop reads past the end.",
  suggestion: null,
};

const withoutSuggestion: Partial<typeof raw> = { ...raw };
delete withoutSuggestion.suggestion;

/** A whole answer: every field the schema requires, the optional ones null. */
const output = (fields: Record<string, unknown> = {}) => ({
  summary: "",
  findings: [],
  gist: null,
  diagram: null,
  ...fields,
});

/** Every object in a strict schema closes and requires every property. */
function strictProblems(schema: unknown, path = "$"): string[] {
  if (typeof schema !== "object" || schema === null) return [];
  const node = schema as Record<string, unknown>;
  const own: string[] = [];
  if (node.type === "object" || (Array.isArray(node.type) && node.type.includes("object"))) {
    const keys = Object.keys(node.properties as object).toSorted();
    if (node.additionalProperties !== false) own.push(`${path} is open`);
    if (JSON.stringify((node.required as string[]).toSorted()) !== JSON.stringify(keys)) {
      own.push(`${path} doesn't require every property`);
    }
  }
  return [
    ...own,
    ...Object.entries(node).flatMap(([key, value]) => strictProblems(value, `${path}.${key}`)),
  ];
}

/** Keywords strict mode refuses, or that one of the CLIs doesn't enforce. */
const UNSUPPORTED = ["minItems", "maxItems", "minLength", "maxLength", "pattern", "format"];

function unsupported(schema: unknown, path = "$"): string[] {
  if (typeof schema !== "object" || schema === null) return [];
  return Object.entries(schema).flatMap(([key, value]) => [
    ...(UNSUPPORTED.includes(key) ? [`${path}.${key}`] : []),
    ...unsupported(value, `${path}.${key}`),
  ]);
}

describe("FINDINGS_SCHEMA", () => {
  it("fits strict mode: every object closed, every property required", () => {
    expect(strictProblems(FINDINGS_SCHEMA)).toEqual([]);
  });

  it("makes the gist and diagram nullable rather than optional", () => {
    const { gist, diagram } = FINDINGS_SCHEMA.properties;
    expect(FINDINGS_SCHEMA.required).toEqual(["summary", "findings", "gist", "diagram"]);
    expect(gist.type).toEqual(["array", "null"]);
    expect(diagram.type).toEqual(["string", "null"]);
  });

  it("leaves limits to the parser, so neither CLI refuses the schema", () => {
    expect(unsupported(FINDINGS_SCHEMA)).toEqual([]);
  });

  it("has no nit severity", () => {
    expect(FINDINGS_SCHEMA.properties.findings.items.properties.severity.enum).toEqual([
      "critical",
      "high",
      "medium",
      "low",
    ]);
  });
});

describe("parseFindings", () => {
  it("turns nulls into absent fields", () => {
    expect(parseFindings(output({ summary: "One bug.", findings: [raw] }))).toEqual({
      ok: true,
      value: {
        summary: "One bug.",
        findings: [
          {
            file: "src/a.ts",
            line: 3,
            side: "RIGHT",
            severity: "high",
            category: "correctness",
            title: "Off by one",
            body: "The loop reads past the end.",
          },
        ],
      },
    });
  });

  it("keeps a range and a suggestion, and reads JSON text", () => {
    const finding = { ...raw, endLine: 5, suggestion: "  return x;\n" };
    const parsed = parseFindings(JSON.stringify(output({ findings: [finding] })));
    expect(parsed.ok && parsed.value.findings[0]).toMatchObject({
      endLine: 5,
      suggestion: "  return x;\n",
    });
  });

  it("treats an end line equal to the start as a single line", () => {
    const parsed = parseFindings(output({ findings: [{ ...raw, endLine: 3 }] }));
    expect(parsed.ok && parsed.value.findings[0]).not.toHaveProperty("endLine");
  });

  it("keeps the gist and the diagram, trimmed", () => {
    const parsed = parseFindings(
      output({
        gist: [
          { text: " Retries a failed upload once. ", files: ["src/a.ts"] },
          { text: "Adds a setting.", files: [] },
        ],
        diagram: "\nsequenceDiagram\n  A->>B: upload\n",
      }),
    );
    expect(parsed.ok && parsed.value).toMatchObject({
      gist: [
        { text: "Retries a failed upload once.", files: ["src/a.ts"] },
        { text: "Adds a setting.", files: [] },
      ],
      diagram: "sequenceDiagram\n  A->>B: upload",
    });
  });

  it("keeps the first five lines of a longer gist, and leaves out a huge diagram", () => {
    const gist = Array.from({ length: 7 }, (_, n) => ({ text: `Line ${n}.`, files: [] }));
    const parsed = parseFindings(
      output({ gist, diagram: `flowchart LR\n${"a-->b\n".repeat(800)}` }),
    );
    expect(parsed.ok && parsed.value.gist?.map((point) => point.text)).toEqual([
      "Line 0.",
      "Line 1.",
      "Line 2.",
      "Line 3.",
      "Line 4.",
    ]);
    expect(parsed.ok && parsed.value).not.toHaveProperty("diagram");
  });

  it("treats an empty gist and a blank diagram as none", () => {
    const parsed = parseFindings(output({ gist: [], diagram: "  " }));
    expect(parsed).toEqual({ ok: true, value: { summary: "", findings: [] } });
  });

  it.each([
    ["not JSON", "{", "The output isn't JSON."],
    [
      "missing findings",
      { summary: "", gist: null, diagram: null },
      "The output needs exactly `summary`, `findings`, `gist` and `diagram`.",
    ],
    [
      "a missing gist",
      { summary: "", findings: [] },
      "The output needs exactly `summary`, `findings`, `gist` and `diagram`.",
    ],
    [
      "extra field",
      output({ x: 1 }),
      "The output needs exactly `summary`, `findings`, `gist` and `diagram`.",
    ],
    [
      "findings not a list",
      output({ findings: {} }),
      "`summary` must be text and `findings` a list.",
    ],
    [
      "a nit",
      output({ findings: [{ ...raw, severity: "nit" }] }),
      "findings[0].severity doesn't fit the schema.",
    ],
    [
      "line zero",
      output({ findings: [{ ...raw, line: 0 }] }),
      "findings[0].line doesn't fit the schema.",
    ],
    [
      "a fractional end",
      output({ findings: [{ ...raw, endLine: 3.5 }] }),
      "findings[0].endLine doesn't fit the schema.",
    ],
    [
      "a blank title",
      output({ findings: [{ ...raw, title: " " }] }),
      "findings[0].title doesn't fit the schema.",
    ],
    [
      "a missing field",
      output({ findings: [withoutSuggestion] }),
      "findings[0] doesn't have the schema's fields.",
    ],
    [
      "an extra field",
      output({ findings: [{ ...raw, confidence: 0.9 }] }),
      "findings[0] doesn't have the schema's fields.",
    ],
    [
      "a list item that isn't an object",
      output({ findings: ["x"] }),
      "findings[0] doesn't have the schema's fields.",
    ],
    [
      "a gist line without files",
      output({ gist: [{ text: "Adds a cache." }] }),
      "`gist` must be null or a list of lines with their files.",
    ],
    [
      "a gist line with an extra field",
      output({ gist: [{ text: "Adds a cache.", files: [], praise: "Nice" }] }),
      "`gist` must be null or a list of lines with their files.",
    ],
    [
      "a blank gist line",
      output({ gist: [{ text: " ", files: [] }] }),
      "`gist` must be null or a list of lines with their files.",
    ],
    [
      "a gist that isn't a list",
      output({ gist: "Adds a cache." }),
      "`gist` must be null or a list of lines with their files.",
    ],
    ["a diagram that isn't text", output({ diagram: 3 }), "`diagram` must be null or text."],
  ])("fails on %s instead of guessing", (_name, answer, error) => {
    expect(parseFindings(answer)).toEqual({ ok: false, error });
  });
});
