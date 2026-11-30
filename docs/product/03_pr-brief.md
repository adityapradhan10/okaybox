# The PR brief

> **Status: partly in v0.1.** v0.1 has the PR screen's tabs (Overview, Timeline, Commits, Files), a
> merge box with every check, and a Summary. The Summary shows at once, from the diff alone: the
> changed lines by kind of file, the changed areas and a diagram of them. When a reviewer run wrote
> a gist, its points and its diagram show too; reviewers write them with their drafts and okaybox
> never posts them. The AI review sits under the Summary on the Overview; the Timeline starts with
> the description and shows the review threads and comments among the PR's events. The rest of this page (match, decisions, risk, evidence) is after v0.1; see the
> [PRD decision of 9 Dec 2026](./01_prd.md#decisions).

The brief is the first thing a reviewer sees when they open a PR. It replaces "start at the top of
the diff" with five questions, in order. The diff is one keypress away, and every item in the brief
links to the lines it is about.

## Layout

```
┌ Inbox ───────────┬ Brief ─────────────────────────────┬ Diff ──────────────┐
│ ● repo#123  Fix… │ INTENT                              │                    │
│   repo#118  Add… │ MATCH        ✓ matches · 1 beyond   │  (opens on demand, │
│   other#42  Bum… │ DECISIONS    3 · 1 assumption       │   scrolled to the  │
│                  │ RISK         Auth · Migrations      │   item you picked) │
│                  │ EVIDENCE     CI 12/12 · 2 tests     │                    │
│                  │ FINDINGS     4 (2 agreed)           │                    │
└──────────────────┴─────────────────────────────────────┴────────────────────┘
```

## Sections

### Intent

What the change is meant to do, in one or two sentences.

- **Sources:** linked issues (closing references), PR title and body, commit messages.
- **Static:** linked issue title and the PR's first paragraph show straight away.
- **From reviewers:** a short summary of the intent, written without reading the diff first.

### Match

How well the change matches the intent.

- **Verdict:** matches · partial · diverges · unclear.
- **Beyond scope:** changes the intent doesn't explain (a refactor riding along, an unrelated
  config change, a new dependency). Each item links to its lines.
- **Missing:** parts of the intent the change doesn't cover.

### Decisions

What the agent decided or assumed along the way: a library choice, an error-handling policy, a
default value, a behavior change it judged acceptable. Assumptions are marked, because they are the
things a reviewer is most likely to disagree with.

- **Sources:** PR body (agents often list decisions there), commit messages, the diff itself.

### Risk

The areas this change could break.

- **Static:** path-based heuristics: auth and security, database and migrations, dependencies, CI
  and release, infrastructure and config, public API, concurrency.
- **From reviewers:** risk areas with a reason and a severity.

### Evidence

What shows the change works.

- **CI:** checks passed, failed, pending and skipped, with links.
- **Tests:** test files added or changed. A clear warning when source files changed and no test did.
- **From reviewers:** what is covered, and what is not tested.

### Findings

Reviewer findings, deduplicated and ranked. See [reviewers and findings](./05_reviewers.md).

## What shows before any reviewer runs

Everything marked **Static** above comes from GitHub data and the diff, with no AI involved. It
appears the moment a PR opens. Reviewer output fills in the rest when the user runs one (`r`).

## Decisions from the brief

From the brief, without opening the diff:

- `a` approve
- `x` request changes
- `c` comment on the PR or the selected item
- `r` run reviewers
- `Enter` open the diff at the selected item
