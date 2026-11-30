# Principles

These are okaybox's product principles, as set in the [PRD](./01_prd.md#what-makes-people-stick).
Every feature is judged against them. A feature that breaks one of them needs a very good reason,
written down in its PR. This page expands each one into rules we can check.

## 1. Speed you can feel

Opening a PR or switching files feels instant.

- Render from the local cache first, then refresh in the background.
- Measure the hot paths (cold start, open PR, render diff, switch file) and publish the numbers in
  the README every release.
- A regression on a published number blocks the release.

See [performance](../internals/06_performance.md).

## 2. Keyboard first

`j`/`k` between hunks, `c` to comment, `a` to approve, `r` to run a reviewer, `⌘K` for a command
palette.

- Every action has a key binding and a command palette entry.
- Focus is always visible and always somewhere useful.
- The mouse works, but you never need it.

See [keyboard](./06_keyboard.md).

## 3. A better diff than GitHub's

- Word-level highlighting inside changed lines.
- Moved code hidden behind a single "moved from / moved to" row.
- Generated and lock files collapsed by default.
- "Only what changed since my last review."

See [the diff](./04_diff.md).

## 4. Less AI noise

- Findings from different reviewers are compared and deduplicated.
- Findings two agents agree on rank first.
- Rejected suggestions don't come back: a discarded draft stays discarded, even after a re-run
  moves it to another line.

See [reviewers and findings](./05_reviewers.md).

## 5. Local and private

- No account.
- No telemetry unless the user opts in.
- Code goes only to the agents the user already runs. okaybox's only network calls are to GitHub
  and whatever the user's reviewer CLIs do themselves.
- Nothing is posted to GitHub without the user's approval. Anything other people can see asks for a
  second confirmation; the viewer's private viewed flags sync without one (see
  [keyboard](./06_keyboard.md#keys-that-reach-github)).

See [storage and privacy](../internals/05_storage-and-privacy.md).

## 6. Visible momentum

- Issues answered within a day.
- A release every week.

See [release](../operations/01_release.md) and [CONTRIBUTING.md](../../CONTRIBUTING.md).
