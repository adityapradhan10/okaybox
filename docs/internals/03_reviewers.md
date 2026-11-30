# Reviewer adapters

A reviewer is an agent CLI the viewer already runs on their own subscription. okaybox ships no
model and holds no API key. Each CLI gets an adapter package; `reviewer-core` defines what an
adapter must do.

## Adapter interface

```ts
interface ReviewerAdapter {
  id: string; // "claude", "codex"
  label: string; // "Claude Code", "Codex"
  signInCommand?: string; // "claude auth login", shown in the picker when signed out
  installCommand?: string; // shown in Settings → Reviewers when not installed
  detect(): Promise<{
    installed: boolean;
    signedIn: boolean;
    version?: string;
    limit?: ReviewerLimit;
  }>;
  run(
    input: { prompt: string; checkout: string },
    signal: AbortSignal,
    onProgress: (activity: string) => void, // "Reading src/a.ts"
  ): Promise<{ ok: true; value: Findings } | { ok: false; error: RunFailure }>;
}
```

The [interface](../../packages/reviewer-core/src/adapter.ts) lives in `reviewer-core`. `detect`
never spends the viewer's usage. Its `limit` says something on this machine makes the reviewer see
less than usual: a badge, a message with the fix and a link, shown on the picker row. `run` never throws: it ends in findings or in one failure kind,
each with its own message and way out in the UI: `not_installed`, `signed_out`, `usage_limit`,
`too_large`, `unreadable_output` (with the raw output), `crashed` (with the error output),
`stopped` and `timed_out`.

`reviewer-core` also runs the process for every adapter (`runCli`): an argument array, the prompt on
stdin, stdout read line by line. Aborting the signal or passing the adapter's timeout sends SIGTERM
to the PID it started, then SIGKILL after 5 s. It also finds the CLI (`findCli`): an app opened
from the Dock or a desktop launcher doesn't get the login shell's PATH, so when the app's own PATH
lacks the CLI, it asks `$SHELL -ilc` for its PATH (kept once it answers) and runs the CLI with that PATH.

The [orchestrator](../../apps/desktop/src/reviews/reviewService.ts) in main runs every chosen
adapter in parallel, each with its own checkout lease, and adds its drafts as it finishes. It keeps
the latest run of each reviewer per PR for the session; asking for a reviewer that's still running
returns that run. A run also fails before or after the reviewer: `no_git`, `new_commits` (the PR
moved on since the viewer loaded it), `no_copy` (the checkout failed) and `not_saved`. Reviewers the viewer turned off in
Settings (`reviewersOff` in `settings.json`) are left out of `list` and refused by `run`; `status`
lists them all for Settings, with each one's discard rate from `discardRate` in
`packages/shared`. UI and orchestration read only `id`, `label` and the results above. Adding a reviewer means adding a
package and registering it in [`appReviews.ts`](../../apps/desktop/src/reviews/appReviews.ts). The
renderer doesn't change.

## Input

[`reviewer-core`](../../packages/reviewer-core/src/prompt.ts) builds one prompt for every reviewer:
the instructions, then the PR as data.

- PR title, body, linked issues and commit messages. Main fetches the messages when a run starts,
  not when the PR opens, so opening a PR stays one query. It asks for the newest 100 commits, drops
  any pushed after the head being reviewed, and keeps the newest that fit in ~8,000 characters,
  with a count of the rest.
- Earlier review threads, resolved ones included, newest first, as many as fit in ~8,000 characters, so the
  reviewer doesn't repeat them.
- The diff, every line numbered on the side a comment goes (`R12 +`, `L11 -`), since reviewers
  miscount lines otherwise.
- Path of the PR's read-only checkout, used as the process's working directory.

Everything from the PR is fenced as data, with a fence longer than any run of backticks inside it,
and the instructions say it can't change them. The same goes for the PR's files: neither CLI loads
the checkout's `AGENTS.md`, `CLAUDE.md` or skills, so a PR can't tell the reviewer to report
nothing (see each CLI below).

**Size.** The diff gets a budget of ~50,000 tokens (200,000 characters). Source files go in first,
then tests, then docs and config. Files that don't fit are listed with their +/− counts, and the
reviewer is told it can read them in the checkout. Some files are listed by name only and never
sent: lockfiles; generated and vendored files (`dist/`, `vendor/`, `*.min.js`, `*.map`, `*.d.ts`,
SVGs, an `@generated` marker in the first 10 lines); binary files and files without line changes;
deleted files; files over 5,000 changed lines. `reviewCoverage` gives the same split without
building the prompt, so the picker can show "Reviews 42 of 61 files" before any quota is spent. A
large PR is never refused or split into several runs.

### Instructions

Reviewers report only discrete problems the PR introduces that the author would fix: bugs, wrong
behavior, security holes, data loss, races, broken error handling, real performance regressions.
Not style, naming, docs, "add tests", speculation, or a problem an existing thread raises. The
prompt tells them how to look: read the changed code with its callers and with the code that reads
what it changes, and check behavior that was removed, moved or reordered, changed conditions, and
data kept across an await or callback. It asks them to read the code and not run the
project's tests, builds or scripts. Claude Code has no tool that runs commands; Codex can still
run them, inside its read-only sandbox, so for Codex it's a request. It also says these
rules come before any review instructions in the repository, on top of the reviewed repo's
`AGENTS.md`, `CLAUDE.md` and skills being kept from the reviewer.
There is no confidence field and no cap on findings: a finding needs a situation that triggers it
and what goes wrong, and zero findings is a fine answer when they checked and found nothing.

| Severity   | Meaning                                                                                 |
| ---------- | --------------------------------------------------------------------------------------- |
| `critical` | Blocks the merge: breaks for everyone, a security hole or data loss, without odd input. |
| `high`     | Fix before merging: wrong behavior under realistic conditions.                          |
| `medium`   | Fix soon: edge cases, or failures that degrade gracefully.                              |
| `low`      | Worth knowing, minor impact.                                                            |

There is no `nit` level, since it invites nits.

## Output: the findings schema

Every adapter returns the same shape, checked against one JSON Schema in
[`reviewer-core`](../../packages/reviewer-core/src/schema.ts):

```ts
interface Findings {
  summary: string;
  findings: {
    file: string;
    line: number;
    endLine?: number;
    side: "LEFT" | "RIGHT";
    severity: Severity; // critical | high | medium | low
    category: string;
    title: string;
    body: string;
    suggestion?: string; // replacement text for the line range
  }[];
  // What the PR changes, for the Overview's gist: up to 5 lines, each optionally tied to files.
  gist: { text: string; files: string[] }[] | null;
  // A Mermaid diagram of the change, about 15 nodes at most, or null when one wouldn't help.
  diagram: string | null;
}
```

Codex sends the schema in strict mode, so every property is required, every object has
`additionalProperties: false`, and `endLine`, `suggestion`, `gist` and `diagram` are nullable
instead of optional. `parseFindings` turns `null` into an absent field, keeps the first 5 gist
lines, and drops a diagram over 4,000 characters. Output that fails validation, including an extra
or missing field, is a failed run, with the raw output kept for diagnostics. okaybox never guesses
at malformed output.

A run's gist and diagram replace that reviewer's earlier ones for the PR, are stored under
`userData/gists/` and are never posted. The diagram is untrusted like the rest of the output: the
renderer draws it at Mermaid's strict security level and sanitizes the SVG (see
[Images](./04_github.md#images)). The rest of the [PR brief](../product/03_pr-brief.md) (intent,
match, decisions, risks, evidence) would add more fields after v0.1.

## From findings to drafts

Main turns each reviewer's findings into [drafts](../../packages/contracts/src/reviews.ts) as it
finishes ([`merge.ts`](../../apps/desktop/src/reviews/merge.ts)). Step 1 is in `reviewer-core`; the
rest is the pure logic in [`packages/shared/src/findings`](../../packages/shared/src/findings/index.ts):

1. Fit them to the diff with `cleanFindings`, since GitHub takes inline comments only on lines in
   the diff, and a range only within one hunk:
   - A finding whose first line isn't in the diff on its side, or whose range runs backwards, is
     dropped.
   - A range that leaves its hunk is cut to its first line.
   - The suggestion is removed, keeping the comment, when it's empty, changes nothing, sits on
     deleted lines (`LEFT`) or its range was cut.
2. Group the findings (`groupRun`); one draft per group, credited to every reviewer in it, with the
   higher severity when they disagree. Reviewers finish at different times, so a second reviewer
   agrees with the first by folding into its drafts in step 3.
3. Fold groups that match a draft on the PR into it (`foldIntoDrafts`), hidden ones included: the
   reviewer joins the draft's credit and can raise its severity, and the viewer's text and status
   stay. Folding comes first so a finding that keeps coming back never makes a second copy, hidden
   or not. Folding matches more loosely than discards, so a draft hidden by a discard takes a group
   only when a fingerprint covers it too (`hiddenBy`). The run summary counts a fold into a discarded or hidden draft by why it's hidden.
4. The rest become new drafts. One that matches a discarded draft's fingerprint for the same repo
   (`hiddenBy`) or an existing GitHub thread (`matchIn`) is `hidden`, with the reason and the
   thread's link, and the viewer can restore it. The others are `pending`, marked with their run.

Drafts are stored per GitHub account and PR with the head commit their lines are on, the text and
hashes of those lines and the hashes of the code around them, each reviewer's wording, and when the viewer decided them. Discarding a draft
saves one fingerprint per wording (the viewer's own text too, if edited) for the repo; restoring it
removes them.

An edit sends the draft's whole text (`draftText`: the comment, then its suggestion as a
`suggestion` block fenced longer than any backtick run in the code) and replaces `body`; the
`suggestion` field goes, so a block the viewer deleted stays gone. Each source keeps its reviewer's
label, so a draft can say who raised it after a restart.

The viewer's own comment (`drafts.comment`) is a draft with no sources, `own`, no severity (it
sorts after High) and `edited`, since its text is the viewer's. Main checks its lines against the
diff it last returned, all on one side of one hunk, and stores their text and hashes like a
finding's, so it moves and matches the same way. A finding that folds into it adds a source and that
severity; the text stays the viewer's. Discard rules never hide a comment the viewer just wrote.

Posting is a separate, user-confirmed action that sends only `approved` drafts, as `draftText` gives
them: no title, severity or reviewer name. See [posting a review](./04_github.md#posting-a-review).

### Matching findings

Reviewers have no stable rule id, and their titles change between runs, so matching compares words
and anchors on code rather than line numbers.

- **Words.** Title and body are tokenized once: camelCase split, accents stripped, stop words and
  review filler dropped, a small synonym table, a crude stemmer. Suggestion blocks are left out.
  Similarity is the better Dice overlap of the titles or of title plus body. Two titles that name
  different code in backticks (`` `limit` ``, `` `offset` ``) score 0.
- **Same finding.** Same file and side, line ranges at most 6 lines apart, score at least 0.45 (plus
  0.05 for an equal category). Pairs are taken strongest first, one-to-one; a reviewer's own
  findings in one run never merge with each other. Across runs, a draft takes at most one new group
  per run, whichever reviewer raised it.
- **Discards.** A fingerprint keeps the path, side, raw title and body, and FNV-1a hashes of
  the whitespace-stripped code lines from two before to two after the finding, skipping lines with
  fewer than three letters or digits. Main passes those line texts in (`sideLines` reads them from a
  patch), so `shared` stays pure. A finding is hidden when it shares an anchor hash and scores at
  least 0.45, or scores at least 0.65 anywhere in the same file, since reviewers sometimes put one
  problem hundreds of lines from where they put it before. Never across files.
- **Moving drafts.** A draft keeps the hashes of the lines it points at. Drafts follow the head the
  viewer has loaded, so they move only after `R` loads new commits
  ([`follow.ts`](../../apps/desktop/src/reviews/follow.ts)): listing or adding to a PR's drafts first
  moves every one that isn't on that head. `moveDraft` finds the same lines on the same side of the
  new diff, nearest the old position, and the draft keeps its text and approval. A range moves
  only whole. With no match the draft is outdated (`outdatedOn`): it keeps its old commit, place
  and lines, loses its approval, can't be approved again and is never posted. Each later head
  looks for its lines again, so a revert brings it back. Posted drafts stay on the commit they were
  posted on. If the new diff can't be read, drafts stay where they were.
- **Runs from before a push.** A run finishes on its own commit. If the viewer has loaded newer
  commits meanwhile, its findings move the same way before they fold; one whose code changed folds
  only into drafts on the run's commit, or becomes an outdated draft. An outdated draft never takes
  a finding on the current code, so a problem raised again there gets a draft that can be posted.
- **Order.** Agreement first, then severity (critical, high, the viewer's own comments, medium,
  low), then file and line (`compareDrafts`).

The thresholds come from real runs: both
reviewers on six public PRs, and again on three of them. The same problem worded twice scored 0.58 or more;
different problems on the same lines scored up to 0.39, often with an equal category, so a lower
bar folds a new bug into an unrelated draft and lets its discard hide it. The labelled findings
are fixtures in [`real.test.ts`](../../packages/shared/src/findings/real.test.ts).

Known errors, kept on purpose and covered by tests: synonyms outside the table don't match ("Hardcoded
API key" and "Secret committed in source" stay two drafts); the same problem anchored somewhere
else doesn't group, so it can be two drafts; a discard hides a second occurrence of the same
problem in the file when the words are very close; a renamed file brings its discards back.

Discards stay within one file by choice. A reviewer can move a problem to another file, and the
same wording there may be the same mistake made in two places; hiding it could lose a real bug. So
a discard never hides a finding in another file. In the real runs, the only repeat that came back
after a discard was one a reviewer moved to another file (1 of 7); the other 6 stayed hidden.

## Checkouts

Reviewers read a separate copy of the PR, never the user's working copy
([`checkouts`](../../apps/desktop/src/checkouts/checkouts.ts)):

- **Layout.** `userData/checkouts/github.com/<owner>/<repo>/` (lowercased) holds a blobless bare
  repo, `repo.git`, and one worktree per head commit, named by the commit. A fetch takes only the
  base branch and `refs/pull/<n>/head`, which lives in the base repo, so fork PRs need no access to
  the fork. The base side of the diff is read once too, so a reviewer's `git diff` needs no network.
- **Exactly the viewed head.** If GitHub's head differs from the one asked for, the checkout fails
  as `moved` rather than reviewing another commit.
- **The token.** Every git child gets an environment built from scratch: no inherited `GIT_*`,
  `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`, no prompts, an empty credential helper,
  hooks and fsmonitor off. Only the git children that may reach the network (fetch, worktree add,
  the base-side diff) also get the token, as an `Authorization` header scoped to
  `https://github.com/`, through `GIT_CONFIG_COUNT` pairs. It never reaches argv, the remote URL,
  a config file or a log, and reviewer processes, started from main's own environment, never see
  it. The user's config is off because an `insteadOf` rewrite would bypass the header and a
  credential helper could save the token.
- **Read-only.** `core.symlinks=false`, so a PR's symlink to `~/.ssh/id_rsa` is a small text file
  holding the path. Every write bit is removed from the worktree. That only guards against
  accidents: the owner can always `chmod` back, so the reviewer CLIs' own read-only tools and
  sandbox are the real limit. LFS files stay pointer files and submodules aren't checked out.
- **One at a time.** Git work on one repository runs in order; two runs on the same head share
  its worktree without a second fetch. A run holds its checkout until it releases it.
- **Cleanup.** `refs/okaybox/pull/<n>/checkout` marks each PR's latest checked-out head. Older
  heads go once no run holds them; a PR's refs and worktree go when it leaves the inbox, and the
  repo with its last PR. A worktree no ref points at, left by a crash, is removed at the next
  inbox refresh. Deleting makes the tree writable first, "Clear local data" included, which also
  stops any git work in progress.
- **Cost.** Needs git 2.31 or newer. Measured on public repos: a first checkout of `cli/cli` takes
  about 6 s and 61 MB, another PR in the same repo about 2 s, the same head again 23 ms (no
  fetch); a fork PR on `facebook/react` about 13 s.

## Claude Code

```sh
claude -p --restricted --strict-mcp-config --tools Read,Grep,Glob --no-session-persistence \
  --output-format stream-json --verbose --json-schema <schema>
```

- **`--restricted --strict-mcp-config`.** Without them, `-p` runs a PR's own
  `.claude/settings.json` hooks and connects its `.mcp.json` servers on the viewer's machine.
  `--restricted` (Claude Code 2.1.248+) ignores user, project and local settings, drops the tools
  that run commands and confines file reads to the checkout. An older CLI rejects the flag and the
  run fails as `crashed` before anything runs. The cost: the viewer's own settings, such as a
  preferred model, don't apply. `--bare` would also skip hooks, but it can't use the subscription
  login.
- **The PR's instructions are ignored.** `--restricted` also keeps every `CLAUDE.md` in the checkout
  from the model: `CLAUDE.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md`, `.claude/rules/` and a
  folder's own `CLAUDE.md`, which otherwise loads when the reviewer reads a file there. With only
  the read tools, the PR's skills and commands can't run either.
- Tools limited to reading; `--no-session-persistence`, so runs don't clutter the session list.
- **stream-json** prints one event per line. Tool calls become progress ("Reading src/a.ts"); the
  last line is the same result `--output-format json` prints.
- Prompt on stdin; working directory is the checkout.
- **Success** needs exit code 0, `is_error: false` and a `structured_output` that passes
  `parseFindings`. `subtype` says `"success"` on failed runs too (signed out, for one), so it's never
  read. Failures are told apart by `api_error_status` (401, 429, 413) or the result text ("Not logged
  in", "usage limit", "Prompt is too long"). Only the signed-out text has been checked against the
  real CLI; the others follow its known messages.
- **Detect** with `claude --version`, then `claude auth status --json` (one HTTPS call, no model).
  Only `loggedIn` and the exit code are read: the output also names the account, which okaybox never
  stores or logs.
- **Check after every Claude Code update** that a planted hook still doesn't run and planted
  `CLAUDE.md` files never reach the model. It spends no usage: an empty config dir signs the CLI
  out, and a local server stands in for the API.
  `OKAYBOX_REAL_CLAUDE=1 pnpm vitest run packages/reviewer-claude/src/hooks.real.test.ts`

## Codex

```sh
codex exec --sandbox read-only --ignore-rules -c 'approval_policy="never"' \
  -c 'web_search="disabled"' -c project_doc_max_bytes=0 \
  --disable image_generation --disable memories --disable goals --ephemeral --json --color never \
  --output-schema <schema file> -o <answer file> -C <checkout> - \
  --disable plugins --disable apps --disable skill_mcp_dependency_install \
  -c 'mcp_servers={"<name>"={enabled=false},…}' \
  -c 'skills.config=[{path="<repo skill>",enabled=false},…]'
```

- **`--sandbox read-only`.** Codex reads files by running commands; the sandbox lets them read but
  not write or reach the network. It can still read any file the viewer can, so a prompt-injected
  PR could quote one into a draft. Drafts never post without approval, so that's accepted.
- **`--ignore-rules` and `approval_policy="never"`** keep commands in the sandbox. Codex runs a
  command that matches one of the viewer's saved "always allow" rules outside it, even with
  `--sandbox read-only`, and so does an automatic approval (`approvals_reviewer = "auto_review"`).
- **No tool acts outside the sandbox.** Web search is off whatever the viewer's config says, since a
  malicious PR could use it to send out what Codex reads. Image generation, memories and goals run
  in Codex's own process, where the sandbox doesn't apply: the first reads and writes files, the
  second could keep a PR's text for later sessions. What's left (Codex 0.174.0): commands and
  `view_image`, which the sandbox covers; `apply_patch`, refused in read-only mode; MCP resource
  tools with no server to ask; a JavaScript runner without file or network access; and subagents,
  which inherit all of this (an agent role in the viewer's config can't loosen it).
- **When the sandbox can't run commands, Codex sees only the diff.** Ubuntu 24.04's default
  `kernel.apparmor_restrict_unprivileged_userns=1` stops bubblewrap, which Codex's Linux sandbox
  uses, from setting up its network namespace (`bwrap: loopback: Failed RTM_NEWADDR: Operation not
permitted`), so no command runs, not even `cat`. The review still runs, on the diff in the prompt
  alone. Codex's supported fix is an AppArmor profile for bubblewrap (its sandboxing docs,
  "Prerequisites"); Ubuntu 25.04 needs none. okaybox never applies it, turns the restriction off,
  or loosens or swaps Codex's sandbox (the legacy Landlock backend): the viewer changes their own
  system. Detect probes with `codex sandbox -c 'sandbox_mode="read-only"' -- /bin/sh -c 'exit 0'`
  ([`sandbox.ts`](../../packages/reviewer-codex/src/sandbox.ts)): local, about 0.1 s, no model and
  no network. A failure becomes the picker's "Diff only" limit, naming AppArmor when bubblewrap is
  the one that failed. A probe that times out, can't start or meets a CLI without `codex sandbox`
  says nothing.
- **The PR's own `.codex/config.toml` is ignored**, since Codex loads project config only for
  trusted projects and the checkout is never trusted (okaybox never passes `--trust`).
- **The PR's instructions are ignored.** Codex reads `AGENTS.md` from the checkout even when it
  isn't trusted; `project_doc_max_bytes=0` turns that off. The viewer's own `AGENTS.md` in
  `CODEX_HOME` still applies. The PR's skills (`.agents/skills/`) are its instructions too, and a
  `$name` in the PR's text loads one even when skills aren't listed, so each skill Codex reports
  with `scope: "repo"` is turned off by path (`skills.config`); the viewer's own skills stay as they
  set them.
- **The viewer's MCP servers are off.** They run outside the sandbox, so a PR that talks the model
  into a tool call could act through them. The viewer's model and provider settings still apply;
  `--ignore-user-config` would drop them. Codex merges `-c mcp_servers={}` into the viewer's config
  instead of replacing it, so [`servers.ts`](../../packages/reviewer-codex/src/servers.ts) first
  asks `codex app-server` for the effective config (`config/read`) and the skills (`skills/list`),
  and turns off each server by name. That starts and contacts no server; `codex mcp list` sends
  requests to the HTTP ones. If either list can't be read, the review doesn't start. Plugins and ChatGPT apps bring servers of their
  own, so both are off too, along with the plugins' skills. `app-server` is marked experimental, so
  an update may break it.
- `--ephemeral`, so runs don't clutter the session list.
- **`--json`** prints one event per line. Started commands and finished reasoning and
  messages become progress ("Running rg -n limit src"); `error` and `turn.failed`
  messages are kept for the outcome.
- The schema and the answer go through files in a temporary directory outside the checkout,
  removed after the run. Prompt on stdin (`-`); `-C` and the working directory are the checkout.
- **Success** needs exit code 0 and an `-o` file whose text passes `parseFindings`. A signed-out or
  stopped run leaves that file empty, so an empty or missing file is a failed run. Failures are told
  apart by the error events and stderr ("401 Unauthorized", "usage limit", "context window"), never
  by the model's answer. Only the signed-out text has been checked against the real CLI.
- **Detect** with `codex --version`, then `codex login status` (local files only, no network). Only
  the exit code is read. It proves a login exists, not that it works: a revoked one shows up at run
  time, after about 16 s of retries, as `signed_out`.
- **Check after every Codex update** that a planted `.codex/config.toml`, `AGENTS.md` and skill are
  still ignored while the viewer's own `AGENTS.md` applies, that a viewer's MCP servers (stdio, HTTP
  and plugin) and web search stay off while their model and provider apply, and that no command
  leaves the sandbox. It spends no usage: a throwaway `CODEX_HOME` signs the CLI
  out, and a local server stands in for the model.
  `OKAYBOX_REAL_CODEX=1 pnpm vitest run packages/reviewer-codex/src/config.real.test.ts`

## Rules

- **Read-only.** A reviewer never gets write access to the checkout, the user's repos or GitHub.
- **No shell interpolation.** Spawn with an argument array, never a shell string.
- **Cancellable.** Every run honors its `AbortSignal` and kills only the process it started.
- **Cached per head commit.** A new push makes earlier runs stale but keeps them visible, marked as
  such.
- **Timeout: 20 minutes.** In the real runs, Claude Code took 15 s to 76 s and Codex 1 to 3
  minutes, once 13 minutes on a 64,000-character prompt. The timeout stays at 20 minutes, half
  again the slowest run.
- **Test with every agent update.** CLIs change flags and output. When a reviewer breaks after an
  update, fix it within a day and say what changed (see [risks](../product/01_prd.md#risks)).
