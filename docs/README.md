# okaybox docs

## What we build

The PRD is the source of truth for scope and dates. When another doc disagrees with it, the PRD
wins and the other doc is a bug. Read these before proposing a feature.

### Product (in reading order)

- [00 · The problem](./product/00_problem.md)
- [01 · PRD and execution plan](./product/01_prd.md): v0.1 scope, week-by-week plan, launch, risks
- [02 · Principles](./product/02_principles.md)
- [03 · The PR brief](./product/03_pr-brief.md) (after v0.1)
- [04 · The diff](./product/04_diff.md)
- [05 · Reviewers, drafts and compare](./product/05_reviewers.md)
- [06 · Keyboard](./product/06_keyboard.md)
- [07 · Roadmap](./product/07_roadmap.md)

---

## Working on okaybox

Start with the [development runbook](./operations/00_development.md),
[agent rules](../AGENTS.md), [contribution policy](../CONTRIBUTING.md), and
[security policy](../SECURITY.md).

Internal docs preserve architectural decisions, trust boundaries, conventions, and cross-cutting
traps that the source alone does not explain. Most code changes do not need an internal
documentation update. Follow the [documentation rules](../AGENTS.md#documentation) before adding
anything.

### Internals (in reading order)

- [00 · Glossary](./internals/00_glossary.md)
- [01 · Architecture](./internals/01_architecture.md)
- [02 · IPC contracts](./internals/02_ipc-contracts.md)
- [03 · Reviewer adapters](./internals/03_reviewers.md)
- [04 · GitHub](./internals/04_github.md)
- [05 · Storage and privacy](./internals/05_storage-and-privacy.md)
- [06 · Performance](./internals/06_performance.md)
- [07 · UI](./internals/07_ui.md): tokens, shared components, icons and the gallery

### Runbooks

- [00 · Development](./operations/00_development.md)
- [01 · Release](./operations/01_release.md)
- [02 · Issue tracker](./operations/02_issue-tracker.md): issues, discussions, labels and wayfinder maps
- [03 · Guardrails](./operations/03_guardrails.md): lint, CRAP, hooks, CI and protected paths
