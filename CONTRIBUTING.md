# Contributing to okaybox

Thanks for helping. okaybox is early, so the most useful contributions right now are bug reports,
review-workflow pain points, and small focused PRs.

## Before you start

- Read the [principles](docs/product/02_principles.md). Every feature is judged against them.
- For anything bigger than a bug fix, start an Ideas discussion first so we can agree on the intent.
- Check the [PRD](docs/product/01_prd.md) and [roadmap](docs/product/07_roadmap.md) for what is
  planned. Issues labelled `good first issue` are a good place to start.

## Issues and discussions

- **Bugs**: open an issue with the bug report form. We aim to answer within a day.
- **Feature ideas**: post in [Ideas discussions](https://github.com/adityapradhan10/okaybox/discussions/categories/ideas).
  Accepted ideas become issues.
- **Questions**: ask in [Q&A discussions](https://github.com/adityapradhan10/okaybox/discussions/categories/q-a).

The labels and what they mean are in the [issue tracker guide](docs/operations/02_issue-tracker.md#labels).

## Pull requests

Every issue and PR is labelled by its author's trust: `vouch:trusted` for people listed in
[.github/VOUCHED.td](.github/VOUCHED.td) or with write access, `vouch:unvouched` for everyone else.
Maintainers add contributors to that list after their first useful contributions.

okaybox is a review tool, so we hold PRs to the standard it is built for. Agent-written PRs are
welcome. Either way, the PR must say:

- **Intent.** What the change is meant to do, and the issue it closes.
- **Scope.** Nothing beyond that intent. Split unrelated changes into separate PRs.
- **Decisions.** Anything you (or your agent) decided or assumed along the way.
- **Evidence.** Tests added or changed, and how you checked it in the app.
- **Performance.** For anything on a hot path, before and after numbers.

Before you push:

```sh
pnpm typecheck && pnpm lint && pnpm fmt:check && pnpm crap && pnpm knip && pnpm dupes
```

The git hooks run most of these for you, and CI runs all of them. See
[guardrails](docs/operations/03_guardrails.md) for what each one checks.

## Development

See [docs/operations/00_development.md](docs/operations/00_development.md).

## License

By contributing, you agree your contributions are licensed under the [MIT License](LICENSE).
