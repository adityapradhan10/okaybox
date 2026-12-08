// A draft's text as GitHub takes it: the comment, with suggested code in a suggestion block.

/** A stretch of a comment's text, or the code of one suggestion block. */
export interface TextPart {
  kind: "text" | "suggestion";
  text: string;
}

/**
 * Splits a comment at its suggestion blocks. A fence closes on a run of backticks at least as long
 * as the one that opened it; an unclosed one runs to the end, as on GitHub.
 */
export function textParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let lines: string[] = [];
  let fence = "";
  const end = (kind: TextPart["kind"]) => {
    if (kind === "suggestion" || lines.length > 0) parts.push({ kind, text: lines.join("\n") });
    lines = [];
  };
  for (const line of text.split("\n")) {
    const open = fence ? null : /^ {0,3}(`{3,})[ \t]*suggestion\b/.exec(line);
    if (open) {
      end("text");
      fence = open[1] ?? "```";
    } else if (fence && line.trim().startsWith(fence) && /^ {0,3}`+\s*$/.test(line)) {
      end("suggestion");
      fence = "";
    } else lines.push(line);
  }
  end(fence ? "suggestion" : "text");
  return parts;
}

/**
 * The whole text of a draft: its comment, then its suggestion as a block whose fence is longer than
 * any run of backticks in the code. This is what the viewer edits and approves.
 */
export function draftText({ body, suggestion }: { body: string; suggestion?: string }): string {
  if (suggestion === undefined) return body;
  const longest = Math.max(2, ...(suggestion.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${body}\n\n${fence}suggestion\n${suggestion.replace(/\n$/, "")}\n${fence}`;
}

export interface ChangedLine {
  kind: "same" | "deleted" | "added";
  text: string;
}

/** A suggestion as a small diff: the lines it starts and ends with unchanged, and what's between. */
export function suggestionDiff(before: readonly string[], code: string): ChangedLine[] {
  const after = code === "" ? [] : code.split("\n");
  const most = Math.min(before.length, after.length);
  let top = 0;
  while (top < most && before[top] === after[top]) top += 1;
  let bottom = 0;
  while (bottom < most - top && before.at(-1 - bottom) === after.at(-1 - bottom)) bottom += 1;
  const as = (kind: ChangedLine["kind"], lines: readonly string[]) =>
    lines.map((text): ChangedLine => ({ kind, text }));
  return [
    ...as("same", before.slice(0, top)),
    ...as("deleted", before.slice(top, before.length - bottom)),
    ...as("added", after.slice(top, after.length - bottom)),
    ...as("same", before.slice(before.length - bottom)),
  ];
}
