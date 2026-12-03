// A pull request's diff, file by file. GitHub sends it whole up to 300 files and
// answers 406 past that, so larger PRs come from `pulls/{n}/files`, 100 a page.
// See docs/internals/04_github.md#traps.
import type { FilePatch, PullRequestRef } from "@okaybox/contracts";

import { API_BASE, headers } from "./api.ts";
import { httpFailure, type GraphqlResult } from "./graphql.ts";

/** GitHub lists at most 3,000 files of a PR. */
const MAX_PAGES = 30;
const PER_PAGE = 100;

const CONTROL: Record<string, string> = { n: "%0A", t: "%09", r: "%0D" };

/** Undoes git's quoting of unusual paths: `"b/caf\303\251.ts"` is `b/café.ts`. */
function unquote(name: string): string {
  if (!name.startsWith('"')) return name;
  // As percent-encoded bytes, since an octal escape is one byte of a UTF-8 character.
  const bytes = encodeURIComponent(name.slice(1, -1)).replace(
    /%5C([0-7]{3}|%5C|%22|[a-z])/g,
    (_all: string, code: string) =>
      /^\d/.test(code)
        ? `%${parseInt(code, 8).toString(16).padStart(2, "0")}`
        : (CONTROL[code] ?? code),
  );
  try {
    return decodeURIComponent(bytes);
  } catch {
    // Not UTF-8. Nothing matches such a path, so its file shows as too large.
    return name;
  }
}

/** What follows `prefix` on the header line that starts with it. Git ends a path with spaces with a tab. */
function field(header: string[], prefix: string): string | undefined {
  const line = header.find((text) => text.startsWith(prefix));
  return line === undefined ? undefined : unquote(line.slice(prefix.length).replace(/\t$/, ""));
}

/** `a/x` or `b/x` without its side; undefined for `/dev/null`. */
const withoutSide = (name: string | undefined) =>
  name === undefined || name === "/dev/null" ? undefined : name.slice(2);

/** The path when the header has only `diff --git a/x b/x` (binary, empty or mode-only changes). */
function pathFromFirstLine(line: string): string {
  // Both names are the same length, so the second starts just past the middle.
  const names = line.slice("diff --git ".length);
  return unquote(names.slice((names.length + 1) / 2)).slice(2);
}

function toPatch(section: string): FilePatch {
  const at = section.indexOf("\n@@ ");
  const header = (at === -1 ? section : section.slice(0, at)).split("\n");
  const previousPath = field(header, "rename from ");
  const path =
    field(header, "rename to ") ??
    field(header, "copy to ") ??
    withoutSide(field(header, "+++ ")) ??
    withoutSide(field(header, "--- ")) ??
    pathFromFirstLine(header[0] ?? "");
  return {
    path,
    ...(previousPath === undefined ? {} : { previousPath }),
    patch: at === -1 ? null : section.slice(at + 1),
    tooLarge: false,
  };
}

/** Splits a whole git diff into one patch per file. Lines inside a hunk never start with `diff`. */
export function splitDiff(diff: string): FilePatch[] {
  if (!diff.startsWith("diff --git ")) return [];
  return diff
    .replace(/\n$/, "")
    .split(/\n(?=diff --git )/)
    .map(toPatch);
}

interface RestFile {
  filename: string;
  previous_filename?: string;
  status: string;
  changes: number;
  patch?: string;
}

const fromRest = (file: RestFile): FilePatch => ({
  path: file.filename,
  ...(file.status === "renamed" && file.previous_filename
    ? { previousPath: file.previous_filename }
    : {}),
  patch: file.patch ?? null,
  // Binary files and pure renames have no patch either, but no changed lines.
  tooLarge: file.patch === undefined && file.changes > 0,
});

async function filePages(get: (query: string) => Promise<Response>) {
  const files: FilePatch[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await get(`?per_page=${PER_PAGE}&page=${page}`);
    if (!res.ok) return httpFailure(res);
    const batch = (await res.json()) as RestFile[];
    files.push(...batch.map(fromRest));
    if (batch.length < PER_PAGE) break;
  }
  return { ok: true as const, data: files };
}

/**
 * The diff of the PR's newest commit, whichever one the caller last saw: check the head commit
 * afterwards. One request up to 300 files, then one more per 100 files. Never throws.
 */
export async function fetchDiff(
  token: string,
  ref: PullRequestRef,
  fetchFn: typeof fetch = fetch,
): Promise<GraphqlResult<FilePatch[]>> {
  const url = `${API_BASE}/repos/${ref.owner}/${ref.repo}/pulls/${ref.number}`;
  try {
    const res = await fetchFn(url, {
      headers: { ...headers(token), Accept: "application/vnd.github.diff" },
    });
    if (res.status === 406) {
      return await filePages((query) =>
        fetchFn(`${url}/files${query}`, { headers: headers(token) }),
      );
    }
    return res.ok ? { ok: true, data: splitDiff(await res.text()) } : httpFailure(res);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, kind: "offline", message: `Couldn't load the diff: ${reason}` };
  }
}
