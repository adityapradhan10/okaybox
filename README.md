# okaybox

One local inbox for every review waiting on you, with Claude Code and Codex as reviewers on your
own subscriptions. Free, open source, and your code stays on your machine.

okaybox doesn't ship its own AI. It organizes the review work and the agents you already use.

> **Status: pre-alpha.** The v0.1 features work end to end, but there is no release yet. v0.1 is planned
> for 9 February 2027. See the [PRD](docs/product/01_prd.md) and the
> [roadmap](docs/product/07_roadmap.md).

## Why

Coding agents now write most of the code in a pull request, so reading it line by line is no longer
the hard part of a review. Reviewers need to know what the change was meant to do, whether it does
that and nothing more, what the agent assumed, and what shows it works. Today those answers are
spread across the issue, the agent's session, CI and earlier comments, and GitHub's PR page is built
around the diff. [More on the problem](docs/product/00_problem.md).

## v0.1

- **Inbox.** Sign in with GitHub and see every PR that requests your review, and your own open
  PRs, across all your repos, in a folder per repository, sorted by how long each has waited.
- **Diff.** File tree, syntax highlighting, word-level highlights and keyboard navigation.
- **Review with Claude Code.** Runs on your machine and returns draft inline comments.
- **Codex as a second reviewer**, with a compare view showing where both agree.
- **You decide.** Edit, approve or discard each draft, then post to GitHub. Nothing is posted
  without your approval.

## Principles

1. **Speed you can feel.** Opening a PR or switching files feels instant.
2. **Keyboard first.** `j`/`k` between hunks, `c` to comment, `a` to approve, `r` to run a reviewer,
   `⌘K` for the command palette.
3. **A better diff than GitHub's.** Word-level highlights, moved code hidden, generated and lock
   files collapsed, and "only what changed since my last review."
4. **Less AI noise.** Reviewers are compared and deduplicated, findings two agents agree on rank
   first, and rejected suggestions don't come back.
5. **Local and private.** No account, no telemetry unless you opt in, and code goes only to agents
   you already run.
6. **Visible momentum.** Issues answered within a day and a release every week.

Every feature is judged against these. [Full text](docs/product/02_principles.md).

## Performance

Measured on every release and published here. [How we measure](docs/internals/06_performance.md).

| Metric                                | Target                    | Measured (median, p90)             |
| ------------------------------------- | ------------------------- | ---------------------------------- |
| Cold start to cached inbox, shown     | < 500 ms                  | 326 ms, 331 ms                     |
| Open a cached PR                      | < 100 ms                  | 4.8 ms, 5.6 ms                     |
| Render a 5,000-line diff (plain text) | < 150 ms                  | 27 ms, 28 ms                       |
| Switch file                           | median ≤ 1 frame, p90 ≤ 2 | **21 ms**, 25 ms (one frame: 16.7) |
| Parse a 5,000-line diff, in Node      | < 50 ms                   | 0.45 ms                            |

Pre-alpha numbers from `pnpm bench:app` and `pnpm bench` on 8 December 2026: a Linux laptop with an
AMD Ryzen 7 4800H, the built app under `xvfb-run` without Chromium's sandbox, on a 50-file,
5,000-line fixture PR. File switching is over budget; most of it is the diff library's own render
and layout. The table moves to the reference machine, an Apple M1, before the alpha.

## Requirements

- macOS or Linux
- A GitHub account. Sign in inside the app, or reuse an existing [`gh`](https://cli.github.com)
  login.
- For AI review, at least one reviewer CLI, installed and signed in:
  [Claude Code](https://docs.claude.com/en/docs/claude-code) (`claude`) and/or
  [Codex](https://github.com/openai/codex) (`codex`)

## Development

```sh
pnpm install
pnpm dev        # Vite dev server + Electron
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Node 24+ and pnpm 11+. Full runbook: [docs/operations/00_development.md](docs/operations/00_development.md).

## Docs

Start at [docs/README.md](docs/README.md).

## License

[MIT](LICENSE)
