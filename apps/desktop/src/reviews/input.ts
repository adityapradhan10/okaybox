// Checks on what the renderer sends for reviewer runs and drafts: every call is untrusted input.
import type { DraftChange, NewComment, PostReviewInput, ReviewerId } from "@okaybox/contracts";

/** GitHub's limit on a comment's length. */
const MAX_BODY = 65_536;
const STATUSES = new Set(["pending", "approved", "discarded"]);

export const isReviewerIds = (value: unknown): value is ReviewerId[] =>
  Array.isArray(value) && value.length <= 16 && value.every((id) => typeof id === "string");

/** A run or draft id: what main hands out, never a path or a command. */
export const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{1,64}$/.test(value);

/** Exactly one change: new text that isn't blank, or a status the viewer may set. */
export function isDraftChange(value: unknown): value is DraftChange {
  if (typeof value !== "object" || value === null || Object.keys(value).length !== 1) return false;
  const { body, status } = value as Record<string, unknown>;
  if (typeof body === "string") return body.trim() !== "" && body.length <= MAX_BODY;
  return typeof status === "string" && STATUSES.has(status);
}

const isLine = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= MAX_BODY;

/** A file's path, a side, and a line or a range that runs forwards. */
function isLines({ path, side, line, endLine }: Record<string, unknown>): boolean {
  const isPath = typeof path === "string" && path !== "" && path.length <= 4096;
  const range = endLine === undefined || (isLine(endLine) && isLine(line) && endLine > line);
  return isPath && (side === "LEFT" || side === "RIGHT") && isLine(line) && range;
}

const COMMENT_KEYS = new Set(["path", "side", "line", "endLine", "body"]);

/** A comment on lines of a file, with text that isn't blank, and nothing else. */
export function isNewComment(value: unknown): value is NewComment {
  if (typeof value !== "object" || value === null) return false;
  if (Object.keys(value).some((key) => !COMMENT_KEYS.has(key))) return false;
  const fields = value as Record<string, unknown>;
  return isLines(fields) && isText(fields.body);
}

const EVENTS = new Set(["COMMENT", "APPROVE", "REQUEST_CHANGES"]);

const isShownDraft = (value: unknown) => {
  const { id, text } = (value ?? {}) as Record<string, unknown>;
  return isId(id) && typeof text === "string";
};

/** What the post sheet sends, but for its ref: an event, a summary, a commit and drafts with their text. */
const isOptionalTrue = (value: unknown) => value === undefined || value === true;

export function isPostReview(value: unknown): value is Omit<PostReviewInput, "ref"> {
  const { event, summary, headSha, drafts, sendAgain } = (value ?? {}) as Record<string, unknown>;
  return (
    isOptionalTrue(sendAgain) &&
    typeof event === "string" &&
    EVENTS.has(event) &&
    typeof summary === "string" &&
    summary.length <= MAX_BODY &&
    typeof headSha === "string" &&
    /^[0-9a-f]{40,64}$/.test(headSha) &&
    Array.isArray(drafts) &&
    drafts.every(isShownDraft)
  );
}
