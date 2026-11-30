# okaybox: Open-Source Review Control Plane, Execution Plan

## Product

**Pitch:** one local inbox for every review waiting on you, with Claude Code and Codex as reviewers on your own subscriptions. Free, open source, and your code stays on your machine.

It doesn't ship its own AI. It organizes the review work and the agents you already use.

### What makes people stick

These are the product principles. Every feature is judged against them.

1. **Speed you can feel.** Opening a PR or switching files feels instant. Publish cold-start and diff-render numbers in the README.
2. **Keyboard first.** `j`/`k` between hunks, `c` to comment, `a` to approve, `r` to run a reviewer, `⌘K` for a command palette.
3. **A better diff than GitHub's.** Word-level highlighting, hidden moved code, generated and lock files collapsed, and "only what changed since my last review."
4. **Less AI noise.** Reviewers are compared and deduplicated, findings two agents agree on rank first, and rejected suggestions don't come back.
5. **Local and private.** No account, no telemetry unless opted in, and code goes only to agents the user already runs.
6. **Visible momentum.** Issues answered within a day and a release every week.

### v0.1 scope

- Sign in with GitHub (reuse your `gh` login, or sign in in the browser) and see an inbox of PRs that request your review, and your own open PRs, across all your repos, in a folder per repository
- A diff view with file tree, keyboard navigation and word-level highlights
- "Review with Claude Code": runs on your machine and returns draft inline comments
- Codex as a second reviewer, plus a side-by-side view showing where both agree
- Edit, approve or discard each draft, then post to GitHub; nothing is posted without approval
- A PR screen in tabs (Overview, Comments, Commits, Files): a merge box with every check, and a gist with a diagram from reviewer runs

### Non-goals

- Building or hosting a model
- A hosted SaaS or paid tier
- Replacing GitHub as the place where reviews are stored

## Week-by-week plan

The build runs in four phases: validate (week 0), the core review experience (weeks 1–4), AI reviewers (weeks 5–7), and alpha to launch (weeks 8–12).

| Week | Dates          | Deliverable                                                                            | Status      |
| ---- | -------------- | -------------------------------------------------------------------------------------- | ----------- |
| 0    | 30 Nov – 6 Dec | Create the repo and license, sketch the inbox and diff screens                         | In progress |
| 1    | 7 – 13 Dec     | Sign in with GitHub and see the PRs that request your review                           | Not started |
| 2    | 14 – 20 Dec    | Inbox across all your repos, sorted by how long each PR has waited                     | Not started |
| 3    | 21 – 27 Dec    | Diff view with file tree and syntax highlighting                                       | Not started |
| 4    | 28 Dec – 3 Jan | Keyboard navigation, command palette and word-level highlights; first speed benchmarks | Not started |
| 5    | 4 – 10 Jan     | "Review with Claude Code": findings appear as draft inline comments                    | Not started |
| 6    | 11 – 17 Jan    | Edit, approve or discard drafts and post them to GitHub; Codex as a second reviewer    | Not started |
| 7    | 18 – 24 Jan    | Compare view: both reviewers' findings side by side, agreed ones first                 | Not started |
| 8    | 25 – 31 Jan    | Private alpha with 15–20 people; simple install on macOS, Linux                        | Not started |
| 9    | 1 – 7 Feb      | Fix alpha feedback; README with demo GIF and benchmarks; label `good first issue`s     | Not started |
| 10   | 8 – 14 Feb     | **Public launch, v0.1**                                                                | Not started |
| 11   | 15 – 21 Feb    | v0.1.1 fixes, first outside PRs merged, public roadmap                                 | Not started |
| 12   | 22 – 28 Feb    | Start v0.2 with the fix loop; 12-week retro                                            | Not started |

The weeks from 21 December to 3 January cover the holidays. If they're lighter, move the week 4 benchmarks into week 5 and keep launch on 9 February; the alpha week is the buffer.

## Risks

The biggest risk is scope creep delaying launch; the plan protects the 9 February date by cutting features, not moving it.

| Risk                                                  | Early sign                                               | Response                                                                                                                                        |
| ----------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Scope creep                                           | A week's deliverable slips twice                         | Move the feature to v0.2; launch date stays                                                                                                     |
| GitHub or another review tool ships a similar feature | An announcement or changelog                             | Go deeper on review: compare view, diff quality, keyboard speed. Publish a calm, honest comparison                                              |
| Coding agents change how they work                    | A reviewer stops returning results after an agent update | Test with each agent update, fix within a day, and tell users what changed                                                                      |
| AI reviews are noisy and users stop trusting them     | Most drafts get discarded                                | Rank agreed findings first, remember rejections, let teams add their own review rules                                                           |
| An org blocks okaybox's GitHub OAuth app              | Missing PRs from an org; access errors in the inbox      | Show which orgs are blocked with a link to request approval; reusing a `gh` login works meanwhile, since GitHub CLI is usually already approved |
| Security worries about agents reading PR code         | Questions in issues                                      | Agents see only a separate copy of the PR, read-only by default; document exactly what they can access                                          |

## Decisions

Decisions that shape the plan, newest first. Each links to the doc with the details.

| Date        | Decision                                                                                                                                                                                                                                                                          | Why                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 9 Dec 2026  | **PR screen: tabs, GitHub-style merge box, and a gist with a diagram from reviewer runs (part of the PR brief pulled into v0.1).** Overview, Comments, Commits and Files tabs; the gist is never posted, and before any run the Overview shows the changed areas from file paths. | Reviewers asked to see where a PR stands and what it changes before reading the diff, in the place they already look on GitHub. The reviewer runs that make drafts can say what the PR changes for little extra, so nothing new runs. Descriptions, images and diagrams are untrusted, so they're sanitized and images come only through main. Details: [the PR brief](./03_pr-brief.md), [GitHub](../internals/04_github.md#images). |
| 9 Dec 2026  | **Inbox scope:** review requests and the viewer's own open PRs, in one search, grouped in a folder per repository, with `/` to show one repository. Own PRs can be turned off and take only a comment.                                                                            | A solo developer's coding agent opens PRs under their own account, and those never request their review. `author:@me` costs nothing extra; `involves:@me` is too noisy, and PRs in repos the viewer picks wait until after v0.1. Details: [GitHub](../internals/04_github.md#what-the-inbox-lists).                                                                                                                                   |
| 2 Dec 2026  | **Diff renderer:** `@pierre/diffs`, pinned to 1.6.4, behind one `DiffView` component.                                                                                                                                                                                             | It draws only the rows on screen, colours them in workers and shows threads inline, which would take weeks to build. One component keeps it replaceable. Details: [the diff](./04_diff.md#rendering).                                                                                                                                                                                                                                 |
| 1 Dec 2026  | **Cached data:** open a PR from cache, then check it with one conditional request; new commits show a reload bar. Diffs are cached by base and head commit.                                                                                                                       | A `304` costs no rate limit, so freshness on open is free, and the diff never changes under the viewer. Details: [GitHub](../internals/04_github.md#traps).                                                                                                                                                                                                                                                                           |
| 1 Dec 2026  | **Large diffs:** fall back to per-file patches after GitHub's 300-file refusal, and collapse any file over 5,000 changed lines until expanded.                                                                                                                                    | GitHub's API refuses over 300 files but otherwise returns diffs of any size (22 MB measured), which would blow every budget. Details: [GitHub](../internals/04_github.md#traps).                                                                                                                                                                                                                                                      |
| 1 Dec 2026  | **Viewed files sync with GitHub:** `m` sets GitHub's own per-user viewed flag, with no confirmation; approving, requesting changes and posting always ask for a second confirmation.                                                                                              | GitHub already keeps the flag per user and resets it when a file changes, so okaybox matches github.com with no local state. The flag is private and `m` undoes it; anything others see must survive a stray keypress. Details: [GitHub](../internals/04_github.md#traps), [keyboard](./06_keyboard.md#keys-that-reach-github).                                                                                                       |
| 30 Nov 2026 | **GitHub sign-in:** reuse the user's `gh` login when there is one; otherwise "Sign in with GitHub" through an OAuth app owned by the `okaybox` org, using GitHub's device flow. Not a GitHub App for v0.1.                                                                        | A GitHub App's user token reaches only repos where the app is installed, so "across all your repos" would need every org to install it. An OAuth app reaches every repo the user can, and the device flow needs no client secret in the app. `gh` is already signed in and approved for most developers. Details: [GitHub](../internals/04_github.md#sign-in).                                                                        |
| 30 Nov 2026 | **Name:** okaybox, in one monorepo at `adityapradhan10/okaybox` (repo home set on 23 Dec 2026).                                                                                                                                                                                   | One owner for code, releases and signing; one repo is enough.                                                                                                                                                                                                                                                                                                                                                                         |
| 30 Nov 2026 | **Stack:** Electron for macOS and Linux, pnpm monorepo.                                                                                                                                                                                                                           | One codebase for both platforms; Chromium for the diff; easy to run reviewer CLIs. Details: [architecture](../internals/01_architecture.md).                                                                                                                                                                                                                                                                                          |
