// The one shape every reviewer returns. Codex sends the schema in strict mode, so every property is
// required, every object closes with `additionalProperties: false`, and optional fields are
// nullable instead. Claude Code accepts the same schema. See docs/internals/03_reviewers.md.
import type { GistPoint, Severity } from "@okaybox/contracts";

export const SEVERITIES = [
  "critical",
  "high",
  "medium",
  "low",
] as const satisfies readonly Severity[];

export interface Finding {
  file: string;
  /** On `side`: the head's line numbers for RIGHT, the base's for LEFT. */
  line: number;
  /** The last line of a range; absent for a single line. */
  endLine?: number;
  side: "LEFT" | "RIGHT";
  severity: Severity;
  category: string;
  title: string;
  body: string;
  /** Replacement text for the line range, as whole lines. */
  suggestion?: string;
}

export interface Findings {
  summary: string;
  findings: Finding[];
  /** What the PR changes, in at most `MAX_GIST_POINTS` lines; absent when the reviewer gave none. */
  gist?: GistPoint[];
  /** Mermaid source; absent when the reviewer gave none. */
  diagram?: string;
}

/** A reviewer that gives more lines keeps its first ones. */
const MAX_GIST_POINTS = 5;

/** A diagram longer than this isn't the small one asked for, and is left out. */
const MAX_DIAGRAM_CHARS = 4_000;

const nullable = (type: string, description: string) => ({ type: [type, "null"], description });

export const FINDINGS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "findings", "gist", "diagram"],
  properties: {
    summary: { type: "string", description: "One or two sentences on what you found." },
    gist: {
      type: ["array", "null"],
      description: "Up to 5 short lines on what the pull request changes, or null when trivial.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "files"],
        properties: {
          text: { type: "string", description: "One short sentence: what changes." },
          files: {
            type: "array",
            description: "Paths as shown in the diff that this line is about; may be empty.",
            items: { type: "string" },
          },
        },
      },
    },
    diagram: nullable("string", "Mermaid source of at most 15 nodes, without a fence, or null."),
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "file",
          "line",
          "endLine",
          "side",
          "severity",
          "category",
          "title",
          "body",
          "suggestion",
        ],
        properties: {
          file: { type: "string", description: "Path as shown in the diff." },
          line: { type: "integer", description: "First line, numbered as in the diff." },
          endLine: nullable("integer", "Last line of the range; null for one line."),
          side: { type: "string", enum: ["LEFT", "RIGHT"] },
          severity: { type: "string", enum: SEVERITIES },
          category: { type: "string" },
          title: { type: "string" },
          body: { type: "string" },
          suggestion: nullable("string", "Replacement code for the whole range, or null."),
        },
      },
    },
  },
} as const;

type FindingKey = (typeof FINDINGS_SCHEMA.properties.findings.items.required)[number];

const isText = (value: unknown) => typeof value === "string" && value.trim() !== "";
const isLine = (value: unknown) => Number.isInteger(value) && Number(value) >= 1;

const CHECKS: Record<FindingKey, (value: unknown) => boolean> = {
  file: isText,
  line: isLine,
  endLine: (value) => value === null || isLine(value),
  side: (value) => value === "LEFT" || value === "RIGHT",
  severity: (value) => SEVERITIES.some((severity) => severity === value),
  category: (value) => typeof value === "string",
  title: isText,
  body: isText,
  suggestion: (value) => value === null || typeof value === "string",
};

const FINDING_KEYS = FINDINGS_SCHEMA.properties.findings.items.required;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True when `value` has exactly these keys. */
function hasKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

/** What breaks the schema in one finding, or undefined when it's valid. */
function problem(value: unknown): string | undefined {
  if (!isRecord(value) || !hasKeys(value, FINDING_KEYS)) return " doesn't have the schema's fields";
  const key = FINDING_KEYS.find((name) => !CHECKS[name](value[name]));
  return key === undefined ? undefined : `.${key} doesn't fit the schema`;
}

function toFinding(raw: Record<string, unknown>): Finding {
  const { endLine, suggestion, ...rest } = raw;
  return {
    ...(rest as Omit<Finding, "endLine" | "suggestion">),
    ...(typeof endLine === "number" && endLine !== raw.line ? { endLine } : {}),
    ...(typeof suggestion === "string" ? { suggestion } : {}),
  };
}

export type ParsedFindings = { ok: true; value: Findings } | { ok: false; error: string };

function parseJson(raw: unknown): { ok: true; value: unknown } | { ok: false } {
  if (typeof raw !== "string") return { ok: true, value: raw };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

const isPoint = (value: unknown): value is GistPoint =>
  isRecord(value) &&
  hasKeys(value, ["text", "files"]) &&
  isText(value.text) &&
  Array.isArray(value.files) &&
  value.files.every((file) => typeof file === "string");

/** What breaks the schema in the gist or the diagram, or undefined when they fit. */
function gistProblem({ gist, diagram }: Record<string, unknown>): string | undefined {
  if (gist !== null && !(Array.isArray(gist) && gist.every(isPoint))) {
    return "`gist` must be null or a list of lines with their files.";
  }
  if (diagram !== null && typeof diagram !== "string") return "`diagram` must be null or text.";
  return undefined;
}

/** The gist's first lines and a small diagram. Empty or blank ones become absent. */
function toGist(
  gist: GistPoint[] | null,
  diagram: string | null,
): Pick<Findings, "gist" | "diagram"> {
  const points = (gist ?? [])
    .slice(0, MAX_GIST_POINTS)
    .map(({ text, files }) => ({ text: text.trim(), files }));
  const source = diagram?.trim() ?? "";
  const kept = source !== "" && source.length <= MAX_DIAGRAM_CHARS;
  return { ...(points.length > 0 ? { gist: points } : {}), ...(kept ? { diagram: source } : {}) };
}

const OUTPUT_KEYS = FINDINGS_SCHEMA.required;

/**
 * Checks a reviewer's output against the schema: the parsed object, or its JSON text. Anything
 * that doesn't fit is an error, never a guess. Nulls become absent fields.
 */
export function parseFindings(raw: unknown): ParsedFindings {
  const json = parseJson(raw);
  if (!json.ok) return { ok: false, error: "The output isn't JSON." };
  const output = json.value;
  if (!isRecord(output) || !hasKeys(output, OUTPUT_KEYS)) {
    return {
      ok: false,
      error: "The output needs exactly `summary`, `findings`, `gist` and `diagram`.",
    };
  }
  if (typeof output.summary !== "string" || !Array.isArray(output.findings)) {
    return { ok: false, error: "`summary` must be text and `findings` a list." };
  }
  const findings: Finding[] = [];
  for (const [index, finding] of output.findings.entries()) {
    const error = problem(finding);
    if (error !== undefined) return { ok: false, error: `findings[${index}]${error}.` };
    findings.push(toFinding(finding as Record<string, unknown>));
  }
  const error = gistProblem(output);
  if (error !== undefined) return { ok: false, error };
  const gist = toGist(output.gist as GistPoint[] | null, output.diagram as string | null);
  return { ok: true, value: { summary: output.summary, findings, ...gist } };
}
