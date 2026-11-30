# Roadmap

This is the public roadmap. Dates and the week-by-week plan live in the [PRD](./01_prd.md); this
page tracks what is done. When they disagree, the PRD wins.

## Week 0: set up (30 Nov – 6 Dec 2026)

- [x] Repo, MIT license, README stating the problem
- [x] Decide GitHub sign-in ([PRD decisions](./01_prd.md#decisions))
- [x] Monorepo scaffold: Electron shell, React renderer, typed IPC bridge, package boundaries
- [x] Docs, CI, issue and PR templates
- [ ] Sketch the inbox and diff screens
- [ ] Try the existing AI review CLIs; note what each does well and where it falls short

## v0.1: public launch, 9 Feb 2027

### Core review experience (weeks 1–4)

- [x] Register the okaybox OAuth app (device flow enabled)
- [x] Sign in with GitHub: reuse a `gh` login, or device sign-in in the browser
- [x] Inbox of PRs that request your review, across all your repos
- [x] Your own open PRs in the inbox too, in a folder per repository, with one repository at a time
- [x] Inbox sorted by how long each PR has waited; cached for instant start
- [x] Diff view with file tree and syntax highlighting
- [x] Keyboard navigation and command palette
- [x] Word-level highlights
- [x] First speed benchmarks, numbers in the README

### AI reviewers (weeks 5–7)

- [x] Review with Claude Code: findings appear as draft inline comments
- [x] Edit, approve or discard drafts, then post them to GitHub
- [x] Codex as a second reviewer
- [x] Compare view: both reviewers side by side, agreed findings first
- [x] Discarded drafts don't come back
- [x] PR screen in tabs: a merge box with every check, and a gist with a diagram from reviewer runs

### Alpha to launch (weeks 8–10)

- [ ] Private alpha with 15–20 people
- [ ] One-command install on macOS and Linux, tested on a clean machine. Ubuntu 24.04 and later
      restrict the user namespaces Electron's sandbox needs, which can stop an AppImage at launch
- [ ] README with demo GIF, quickstart and benchmarks; `good first issue`s labelled

## After v0.1

- v0.2: the fix loop (from week 12)
- Generated and lock files collapsed
- Moved code hidden
- "Only what changed since my last review"
- The rest of the PR brief: intent, match, decisions, risk and evidence first
- Re-review queue: PRs you reviewed that have new commits
- Team review rules
- Opt-in, documented, anonymous usage counts
