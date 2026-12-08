// The app benchmark's userData: a viewer signed in through gh, a cached inbox, and two cached PRs
// of 50 files and 5,000 diff lines each, with a pending draft on each file. Written with the app's
// own cache and draft code, so the files match what the app reads. No token: a stub `gh` answers for the viewer, and OKAYBOX_OFFLINE keeps
// every GitHub call from leaving the machine.
import { chmod, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { InboxItem, PullRequest, PullRequestRef } from "../../packages/contracts/src/index.ts";
import { accountFile } from "../../apps/desktop/src/auth/accountFile.ts";
import { createWriteQueue } from "../../apps/desktop/src/data/writeQueue.ts";
import { inboxCache } from "../../apps/desktop/src/inbox/inboxCache.ts";
import { diffCache } from "../../apps/desktop/src/pullRequest/diffCache.ts";
import { prCache } from "../../apps/desktop/src/pullRequest/prCache.ts";
import { draftFiles } from "../../apps/desktop/src/reviews/draftFiles.ts";
import { mergeFindings } from "../../apps/desktop/src/reviews/merge.ts";
import { parseHunks } from "../../packages/shared/src/index.ts";
import { diffFiles } from "./fixtures.ts";

export const LOGIN = "bench";

const refOf = (number: number): PullRequestRef => ({ owner: "bench", repo: "app", number });
const shaOf = (number: number, side: string) => `${side}${number}`.padEnd(40, "0");

function item(number: number): InboxItem {
  return {
    ref: refOf(number),
    title: `Benchmark pull request ${number}`,
    author: "author",
    authorIsBot: false,
    url: `https://github.com/bench/app/pull/${number}`,
    isDraft: false,
    headSha: shaOf(number, "b"),
    additions: 2500,
    deletions: 2500,
    changedFiles: 50,
    checks: "success",
    own: false,
    // Oldest first, so the two PRs with cached details are the first two rows.
    requestedAt: new Date(Date.UTC(2026, 10, 1, number)).toISOString(),
    requestedAtApproximate: false,
    updatedAt: new Date(Date.UTC(2026, 10, 2, number)).toISOString(),
    reviewDecision: "review_required",
    reviewers: [LOGIN],
    assignees: [],
  };
}

/** A description as long as a typical agent's, in the Markdown the PR screen renders. */
const BODY = `## What changes

The benchmark's pull request. It moves the **session refresh** into one place and retries it once.

- Reads the token from \`auth/session.ts\` instead of each caller
- Retries a refresh that fails with a 5xx, once
- Keeps the old path behind a flag for a week

| Before | After |
| ------ | ----- |
| 3 places | 1 place |

\`\`\`ts
const token = await session.refresh({ retries: 1 });
\`\`\`

Closes nothing; it's synthetic.`;

const checkRuns = Array.from({ length: 12 }, (_, n) => ({
  name: `job ${n + 1}`,
  source: "CI",
  state: "passed" as const,
  description: null,
  startedAt: "2026-11-01T00:00:00Z",
  completedAt: "2026-11-01T00:02:00Z",
  url: "https://github.com/bench/app/actions/runs/1",
}));

function pullRequest(inbox: InboxItem, files: { path: string }[]): PullRequest {
  const { ref, title, author, url, isDraft, headSha, additions, deletions, changedFiles } = inbox;
  return {
    ref,
    id: `PR_bench${ref.number}`,
    title,
    author,
    authorAvatar: "",
    url,
    state: "open",
    isDraft,
    headSha,
    additions,
    deletions,
    changedFiles,
    body: BODY,
    baseRef: "main",
    headRef: `bench-${inbox.ref.number}`,
    baseSha: shaOf(inbox.ref.number, "a"),
    merge: {
      checks: { passed: 12, failed: 0, pending: 0 },
      checkRuns,
      approvedBy: [],
      unresolvedThreads: [],
      changesRequested: [],
      conflicts: false,
      approvals: 0,
      required: 1,
    },
    linkedIssues: [],
    commits: Array.from({ length: 5 }, (_, n) => ({
      sha: `${n}`.padEnd(40, "c"),
      headline: `Step ${n + 1} of the change`,
      author,
      avatarUrl: "",
      committedAt: "2026-11-01T00:00:00Z",
      url: `https://github.com/bench/app/commit/${n}`,
    })),
    commitCount: 5,
    files: files.map((file) => ({
      path: file.path,
      additions: 50,
      deletions: 50,
      viewed: false,
      threads: 0,
    })),
    threads: [],
    reviewers: [],
    labels: [],
  };
}

/** One pending draft per file, on its first added line, as a reviewer would leave them. */
function benchDrafts(pr: PullRequest, files: { path: string; patch: string }[]) {
  const findings = files.flatMap(({ path: file, patch }, i) => {
    const added = parseHunks(patch)
      .flatMap((hunk) => hunk.lines)
      .find((line) => line.kind === "added");
    if (added?.newLine == null) return [];
    const title = `Problem ${i} in \`step${i}\``;
    return [
      {
        file,
        line: added.newLine,
        side: "RIGHT" as const,
        severity: "medium" as const,
        category: "correctness",
        title,
        body: `${title}: the value can be stale here, so the next call reads old data.`,
      },
    ];
  });
  let id = 0;
  return mergeFindings({
    drafts: [],
    findings,
    reviewer: "bench",
    label: "Bench",
    run: { id: "bench-run", ref: pr.ref, headSha: pr.headSha },
    files: files.map((file) => ({ ...file, tooLarge: false })),
    threads: [],
    discards: [],
    now: Date.now(),
    newId: () => `bench-draft-${++id}`,
  }).drafts;
}

/** The first two inbox rows have their PR, diff and drafts cached; the rest are only in the inbox. */
export async function writeAppData(userData: string): Promise<void> {
  const cached = path.join(userData, "cached");
  const inOrder = createWriteQueue();
  const items = Array.from({ length: 30 }, (_, i) => item(i + 1));
  const files = diffFiles({ files: 50, lines: 5000, seed: 10 });
  await mkdir(userData, { recursive: true });
  await accountFile(path.join(userData, "account.json")).write({
    source: "gh-cli",
    login: LOGIN,
    avatarUrl: "",
  });
  await inboxCache(cached).write(LOGIN, { items, orgs: [], refreshedAt: Date.now() });
  for (const inbox of items.slice(0, 2)) {
    const pr = pullRequest(inbox, files);
    await prCache(path.join(cached, "prs"), inOrder).write(LOGIN, {
      pr,
      etag: "bench",
      latestHead: pr.headSha,
    });
    const patches = files.map((file) => ({ ...file, tooLarge: false }));
    await diffCache(path.join(cached, "diffs"), inOrder).write(LOGIN, {
      ref: pr.ref,
      baseSha: pr.baseSha,
      headSha: pr.headSha,
      files: patches,
    });
    await draftFiles(userData, LOGIN).saveDrafts(pr.ref, benchDrafts(pr, files));
  }
}

/** A `gh` that is signed in as the benchmark's viewer and never reaches GitHub. */
export async function writeStubGh(dir: string): Promise<void> {
  const script = `#!/bin/sh
case "$*" in
  "auth status"*) echo '{"hosts":{"github.com":[{"login":"${LOGIN}","active":true}]}}' ;;
  "auth token"*) echo bench-token-that-never-leaves ;;
  *) exit 1 ;;
esac
`;
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "gh"), script);
  await chmod(path.join(dir, "gh"), 0o755);
}
