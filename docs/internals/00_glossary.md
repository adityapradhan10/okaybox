# Glossary

Shared vocabulary across okaybox. Process and ownership constraints belong in the
[architecture](./01_architecture.md).

## Inbox and pull requests

| Term         | Meaning                                                                                                                                 |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Viewer       | The person signed in to GitHub in okaybox.                                                                                              |
| Inbox        | Every open PR that requests the viewer's review, and the viewer's own open PRs, across all their repos, sorted by how long each waited. |
| Waiting time | How long ago the viewer's review was requested on a PR, or their own PR was marked ready or opened. The inbox sort key.                 |
| Brief        | The planned per-PR summary: intent, match, decisions, risk, evidence. After v0.1. See [the PR brief](../product/03_pr-brief.md).        |

## Reviewers and findings

| Term             | Meaning                                                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reviewer         | An agent CLI the viewer already runs (Claude Code, Codex), used to review a PR. Not the human reviewer. When ambiguous, say "human reviewer" or "reviewer agent". |
| Reviewer adapter | The package that knows how to detect, run and parse one reviewer CLI.                                                                                             |
| Review run       | One reviewer reviewing one PR at one head commit.                                                                                                                 |
| Checkout         | A separate, read-only copy of a PR's head commit that reviewers read from. Never the viewer's own working copy.                                                   |
| Finding          | A single issue a reviewer reports, anchored to a file and line range.                                                                                             |
| Compare view     | The drafts list filtered by tabs: all, agreed, then what each reviewer alone raised.                                                                              |
| Agreement        | The number of distinct reviewers behind a draft. Agreed drafts rank first.                                                                                        |

## Drafts and posting

| Term            | Meaning                                                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Draft           | A local inline comment made from one or more findings, or written by the viewer. Pending, approved, discarded, hidden or posted. Only approved drafts are ever posted. |
| Discarded draft | A draft the viewer dropped. Stored as a fingerprint so the same finding stays hidden on later runs.                                                                    |
| Hidden draft    | A finding okaybox kept back on its own because it matches a discarded draft or repeats a GitHub thread. Kept with the reason; the viewer can restore it.               |
| Outdated draft  | A draft whose code changed in commits the viewer loaded since. Kept with its old lines; it can be edited or discarded but never approved or posted.                    |
| Fingerprint     | File path and side, the hashed code lines a finding pointed at, and its title and body. Survives line drift.                                                           |
| Post            | Sending every approved draft to GitHub as one review (comment, approve or request changes). The only way okaybox writes to GitHub.                                     |

## The app

| Term            | Meaning                                                                                 |
| --------------- | --------------------------------------------------------------------------------------- |
| Main / renderer | The Electron main process (Node, all I/O) and the renderer (the React UI, no Node).     |
| Bridge          | The typed API the preload exposes on `window.okaybox`. Defined in `packages/contracts`. |
