# okaybox

okaybox is a local Electron app for macOS and Linux: one inbox for every pull request waiting on the user's review, with Claude Code and Codex as reviewers through the user's own CLIs and subscriptions. It ships no model of its own.

Scope and dates come from the [PRD](docs/product/01_prd.md). Build what the current week calls for and nothing ahead of it. If a feature isn't in the [v0.1 scope](docs/product/01_prd.md#v01-scope), it waits, and the launch date doesn't move.

## What makes okaybox special?

Every feature is judged against these principles. Here's the short list of things we can never compromise on. The full text is in [02_principles.md](docs/product/02_principles.md).

### 1. Speed you can feel

Opening a PR or switching files feels instant. Measure before and after anything on the hot path (opening a PR, rendering a diff, switching files). See [06_performance.md](docs/internals/06_performance.md).

### 2. Keyboard first

Every user action needs a key binding and a command palette entry. The mouse works, but you never need it.

### 3. A better diff than GitHub's

The diff is where the review happens. It should read better than the one on GitHub, not just match it.

### 4. Less AI noise

Never show a finding the user already rejected. Never show two copies of the same finding.

### 5. Local and private

No account, no telemetry without opt-in, no network calls except to GitHub and the reviewer CLIs the user runs. Never add a third-party endpoint. Nothing is posted to GitHub without the user's approval.

### 6. Visible momentum

Small PRs, released weekly.

## A note from the maintainer

This repo is **agent-first**. Coding agents do all the work: code, docs, git, GitHub. No person edits files or runs commands here by hand. The user decides: they set the goals, answer questions and approve anything outward-facing.

Keep the system simple. Fight scope creep. Prefer the smallest model that makes the correct behavior unsurprising, and don't add machinery because it looks architecturally impressive.

Write every PR as one you'd want to review in okaybox: a clear intent, nothing beyond it, decisions stated, evidence attached.

## Terminology

- **you** = the agent reading this file. **user** = the person who owns this repo: they set the goals, answer questions and approve anything outward-facing. **viewer** = the person reviewing PRs in okaybox. **reviewer** = an agent CLI (Claude Code, Codex) okaybox runs on a PR, not a human reviewer.
- Domain terms (inbox, finding, draft, post, fingerprint, checkout, etc.): [00_glossary.md](docs/internals/00_glossary.md).

## The three ways to hurt yourself

1. **Killing by pattern.** Never kill a process by name or pattern. Kill only a PID you started.
2. **Writing to the live install.** Change nothing outside the repo and the session's scratch directory: no edits to `~/.gitconfig`, shell profiles, `~/.claude`, `~/.codex`, or the installed okaybox's data directory. Dev runs use a separate `userData` (see [00_development.md](docs/operations/00_development.md)).
3. **Touching the user's code or GitHub.** Never point a reviewer CLI at the user's own working copy or give it write access; reviewer runs are read-only, in a separate checkout. Never post to GitHub from tests or dev runs against real PRs.

## Hit every surface

The most common defect is a change that works on the path you tested and is missing everywhere else. Before calling work done, walk this list and say which entries applied:

- **Entry points.** A user action needs a key binding, a command palette entry and a visible control. Fixing one is not fixing the feature.
- **Reverse states.** A way in needs a way out (reject/restore, hide/show). A one-way door is a bug.
- **Contracts.** A new capability starts as a typed method in `packages/contracts`, then the preload mapping, then a handler in `apps/desktop/src/ipc`, then UI. Handlers return `Result`, never throw across IPC.
- **Process boundary.** The renderer never touches Node. All I/O (GitHub, git, reviewer processes, disk) lives in the main process, behind a method in `packages/contracts`. The renderer never sees the GitHub token.
- **Reviewers.** Reviewers stay behind the adapter. UI and orchestration read capabilities, never reviewer names. Adding a reviewer must not touch the renderer.
- **Drafts.** Reviewer output becomes local drafts. Only the user's explicit post sends anything to GitHub, and only approved drafts.
- **Docs.** If a change makes a doc wrong, fix the doc in the same PR, and tick the [roadmap](docs/product/07_roadmap.md) item. Follow [Documentation](#documentation).

## Dev servers and test data

See [00_development.md](docs/operations/00_development.md) for setup, running, building and headless Linux. Agent-specific rules:

- **Data:** Dev runs store data under `okaybox-dev`, never the real install's directory. See [05_storage-and-privacy.md](docs/internals/05_storage-and-privacy.md).
- **No display:** Launch the built app with `xvfb-run` (see [Headless Linux](docs/operations/00_development.md#headless-linux)).
- **Process lifecycle:** Leave nothing running. Stop dev servers and watchers you started.
- **Scratch:** Write temporary files to the session's scratch or temp directory, never the repo.

## Verifying

```sh
pnpm install
pnpm dev          # renderer dev server + Electron
pnpm typecheck
pnpm lint
pnpm fmt
pnpm test
pnpm crap         # tests with coverage, then the CRAP check
pnpm knip         # unused files, exports and dependencies
pnpm dupes        # duplicate code
pnpm build
```

Work is done when:

- `pnpm typecheck && pnpm lint && pnpm fmt:check && pnpm crap && pnpm knip && pnpm dupes` pass, and `pnpm build` passes if `apps/` changed. When a check fails, change the code to satisfy it.
- UI or main-process changes: the app was launched and the change checked in it. On a machine without a display, use `xvfb-run`.
- Hot-path changes: before and after numbers (see [06_performance.md](docs/internals/06_performance.md)).
- Docs that the change made wrong are fixed, and the [roadmap](docs/product/07_roadmap.md) item is ticked.
- The PR description lets the user decide without opening the diff.

What each check enforces, and what to do when one fails: [03_guardrails.md](docs/operations/03_guardrails.md).

## Approvals

### Without asking

- Read anything in the repo. Research online (use the `research-the-call` skill for decisions).
- Edit code, docs and config in the repo. Run the checks, the app in dev mode, and the tests.
- Create a branch, commit to it, push it, and open or update a pull request for it.
- Write to the session's scratch or temp directory.

### Ask first

Approval counts only when given for that action in the current conversation. Approval for one action doesn't carry over to the next.

- Merging a PR, or committing or pushing to `main` directly.
- Anything public or outward-facing: making the repo public, tags and releases, publishing packages, repo or org settings and secrets, registering or changing OAuth apps, commenting on or reviewing anyone else's PR or issue.
- Changing the PRD's scope, dates or decisions (propose with `research-the-call`).
- Adding a dependency, or allowing a package's install script in `pnpm-workspace.yaml`. Propose it with why it's needed and what it replaces; pin an exact version at least two weeks old.
- Deleting branches, files or data you didn't create in this task.
- Changing guardrail config: lint, test, coverage, knip or jscpd config, hooks, CI, or `scripts/guardrails/` (see [03_guardrails.md](docs/operations/03_guardrails.md)). Do it in its own commit.
- Anything that costs money.

### Never

- Bypass the git hooks: no `--no-verify`, no `LEFTHOOK=0`, no editing or deleting `.git/hooks` or `lefthook.yml` to get past a check. If a hook blocks you, fix the cause. The same goes for lint: no `oxlint-disable` comments.
- Force-push `main` or rewrite history that has been pushed.
- Push with `--all`, `--mirror` or a `refs/*` refspec, or touch refs outside `refs/heads` and `refs/tags`. Other local tools may keep refs of their own there.
- Print, log, commit or send a secret: GitHub tokens (including `gh auth token` output), `.env` files, keys.
- Send the user's personal details (name, email, accounts) to any external service.
- Run code you downloaded (scripts, binaries, packages outside `pnpm install`) without reading it first and saying what it does.

## Git

1. Start from an up-to-date `main`: `git switch main && git pull --ff-only`.
2. One task per branch, named `agent/<short-slug>`.
3. Commit in small steps. The message says what changed and why, in plain words.
4. Push only your branch: `git push -u origin agent/<short-slug>`.

Committing straight to `main` is allowed only when the user asks for it in the current conversation.

The hooks in `lefthook.yml` enforce part of this. They're installed by `pnpm install`:

- **pre-commit** blocks staged changes that name anything on the private deny-list, scans them for secrets, formats them, and runs lint and typecheck.
- **commit-msg** wants a first line of at most 72 characters, without a `feat:`-style prefix.
- **pre-push** blocks refs outside branches and tags, more than one branch per push, and pushed commits whose messages or added lines name anything on the deny-list. It also runs the CRAP and duplicate-code checks.

A Claude Code hook refuses Bash commands that would skip these hooks, and another lints each file an agent edits. CI reruns every check and is the real gate. See [03_guardrails.md](docs/operations/03_guardrails.md) for each check and what to do when one fails.

## Pull requests

- Open a PR with `gh pr create`, filling in the template: intent, scope, decisions, evidence.
- Plain-language titles without a `feat:`-style prefix: `Keep discarded drafts hidden after a re-run`.
- One task is one PR. Split unrelated changes into separate PRs.
- Check PR and issue text for private names before sending it (see [Private names](#private-names)).
- Before asking for a merge, review the diff with the `pr-review` skill and fix what it finds.
- Stop and report. The user merges, or tells you to (`gh pr merge --squash --delete-branch`).

## Private names

Some names must never appear in the repo or on GitHub: commits, docs, code comments, PR and issue text. That includes other products studied for reference; describe the approach on its own merits instead. The names live in a local, untracked deny-list at `.git/info/deny-words`, one phrase per line. If the user tells you a new name must stay private, add it there, never to a tracked file.

The hooks check commits and pushes. Text you send through `gh` (PR titles and bodies, comments, issues) isn't covered by hooks, so check it first:

```sh
sh .lefthook/lib/check-private.sh text < pr-body.md
```

## Documentation

Most code changes do not need an internal documentation change. Agents can read the code.

- `docs/product/` says what we build and why. The PRD is the source of truth for scope and dates; when another doc disagrees with it, the other doc is a bug.
- `docs/internals/` is for architectural decisions and their reasons, trust boundaries, and traps the source can't explain. If reading the relevant code answers the question, leave it out.
- `docs/operations/` holds runbooks: development, release, the issue tracker and guardrails.
- If a change makes a doc wrong, fix the doc in the same PR. Rewrite or remove the affected text rather than appending another account of the new behavior.

## Plans and work artifacts

- **Decisions.** Scope and dates come from the PRD; decisions that shape them are recorded in its [Decisions table](docs/product/01_prd.md#decisions). When work reaches a choice the docs don't settle, use the `research-the-call` skill: research, recommend once, and record only after the user agrees.
- **Issues.** Work is tracked in GitHub Issues; see [02_issue-tracker.md](docs/operations/02_issue-tracker.md) for the `gh` conventions.
- **Planning.** For an effort too big for one session, with the route still unclear, the user runs the `wayfinder` skill: it charts the decisions as a map issue with sub-issue tickets and resolves them one per session. It plans; it doesn't build.
- **Scratch.** Do not commit implementation plans, research notes, or agent scratch files. A merged PR is the implementation record.

## Asking and reporting

- Ask only when a decision is genuinely the user's: scope, product behavior, anything in [Ask first](#ask-first). Otherwise pick the sensible default, say which one, and continue.
- End each task with a short report: what changed, how it was checked, what's left, and anything waiting on the user's approval. Report failures and skipped steps plainly.

## Where code lives

- `apps/desktop` - Electron main + preload, packaging (electron-builder). Owns all I/O.
- `apps/web` - React renderer (Vite), runs inside the Electron window. No Node.
- `packages/contracts` - typed IPC boundary between main and renderer.
- `packages/shared` - pure logic: diff model, comparing findings, discarded fingerprints. No Node, Electron or DOM imports, so it runs in Vitest and the benchmarks.
- `packages/source-control-github` - GitHub sign-in, inbox, PRs, diffs, posting reviews.
- `packages/reviewer-core` - reviewer adapter interface + review schema. `packages/reviewer-claude` and `packages/reviewer-codex` are the adapters.
- `.agents/skills/` - agent skills (`.claude/skills` links here).

### Internal docs by area

Read the matching doc before changing code in that area.

| Area                            | Read first                                                                                               |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Architecture & ownership        | [00_glossary.md](docs/internals/00_glossary.md), [01_architecture.md](docs/internals/01_architecture.md) |
| IPC contracts & the bridge      | [02_ipc-contracts.md](docs/internals/02_ipc-contracts.md)                                                |
| Reviewer adapters & findings    | [03_reviewers.md](docs/internals/03_reviewers.md)                                                        |
| GitHub sign-in, calls & posting | [04_github.md](docs/internals/04_github.md)                                                              |
| Storage, privacy & telemetry    | [05_storage-and-privacy.md](docs/internals/05_storage-and-privacy.md)                                    |
| Performance budgets             | [06_performance.md](docs/internals/06_performance.md)                                                    |
| Checks, hooks & CI              | [03_guardrails.md](docs/operations/03_guardrails.md)                                                     |

## Taste

- Complexity belongs at the adapter boundary. Shared logic stays pure, UI stays dumb.
- Handlers return `Result`, never throw across IPC.
- Fix the code, not the check. No `oxlint-disable` comments.
- Don't name reference projects in docs, code comments, commit messages or PR descriptions. Describe the approach on its own merits.
- If a rule here fights the task in front of you, say so loudly and get the user's sign-off before breaking it.
