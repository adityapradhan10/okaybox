# Issue tracker

Work for okaybox is tracked in the repo's GitHub Issues. Use the `gh` CLI (2.94 or later) for every
operation; it infers the repo from `git remote`.

File issues only in `adityapradhan10/okaybox`. Before the first `gh issue create` of a session, check the
target with `gh repo view --json nameWithOwner`.

Issue text reaches GitHub without passing a git hook, so check it for private names first:

```sh
sh .lefthook/lib/check-private.sh text < body.md
```

## Where things go

- **Issues** are for bugs and planned work. The bug form adds `bug` and `needs-triage`. Blank
  issues are off in the web UI; agents create issues with `gh` and a body file.
- **Discussions** hold everything that isn't yet work: **Ideas** (feature requests, with a form),
  **Q&A** and **Announcements**. An accepted idea gets `accepted` and a linked issue.
- **Pull requests** follow the [template](../../.github/pull_request_template.md): intent, scope,
  decisions, evidence.

## Labels

[`.github/labels.json`](../../.github/labels.json) defines every label we use; the `Labels` workflow
syncs name, color and description on each push to `main` that changes it. Add a label there, never
with `gh label create`.

- **Kind**: `bug`, `enhancement`, `documentation`, `good first issue`.
- **Triage**: `needs-triage` on new bugs and ideas. Remove it once the item has a kind, or close it.
  `needs more info` waits on the reporter; the `stale-needs-more-info` workflow closes the issue
  7 days later unless they reply.
- **Ideas**: `accepted` on an idea discussion that became an issue.
- **Author trust**: `vouch:trusted`, `vouch:unvouched` or `vouch:denounced` on every issue and PR,
  set by the `Vouch` workflow from [`.github/VOUCHED.td`](../../.github/VOUCHED.td). People with
  write access and bots are trusted without being listed. To vouch for or denounce someone, edit
  that file; open items are relabelled when it lands on `main`. Don't set these by hand.
- **PR size**: `size:XS` to `size:XXL`, set by the `PR size` workflow from changed lines, leaving
  out tests and `pnpm-lock.yaml`. Don't set them by hand.
- **Wayfinder**: `wayfinder:<type>`, see [Wayfinding operations](#wayfinding-operations).

## Conventions

- **Create**: `gh issue create --title "..." --body-file body.md`.
- **Read**: `gh issue view <n> --json number,title,body,labels,assignees,comments`.
- **List**: `gh issue list --state open --label <label> --json number,title,labels,assignees`.
- **Sub-issue**: `gh issue create --parent <parent> ...`, or afterwards
  `gh issue edit <parent> --add-sub-issue <child>`.
- **Blocking**: GitHub's native issue dependencies, which show in the issue UI.
  `gh issue create --blocked-by <n>,<n> ...` or `gh issue edit <child> --add-blocked-by <blocker>`.
  A ticket is unblocked when every blocker is closed.
- **Count open blockers**: `gh issue view <n> --json blockedBy --jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`
  (0 means startable).
- **Comment**: `gh issue comment <n> --body-file comment.md`.
- **Labels**: `gh issue edit <n> --add-label "..."` / `--remove-label "..."`.
- **Close**: comment with the explanation first, then `gh issue close <n>` (add
  `--reason "not planned"` for work ruled out). `gh issue close --comment` on an already-closed issue
  drops the comment silently.

## Wayfinding operations

Used by the `wayfinder` skill. The **map** is one issue; its **tickets** are its sub-issues.

- **Labels**: `wayfinder:map`, `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`,
  `wayfinder:task`, defined with the rest in [Labels](#labels).

- **Map**: `gh issue create --label wayfinder:map --title "<destination in a few words>" --body-file map.md`.
- **Ticket**: `gh issue create --parent <map> --label wayfinder:<type> --title "<the question>" --body-file ticket.md`.
- **Blocking**: wire edges in a second pass, once every ticket has a number, with `--add-blocked-by`.
- **Frontier**: the map's open sub-issues, in map order, minus any with an open blocker or an
  assignee:

  ```sh
  gh issue view <map> --json subIssues --jq '.subIssues.nodes[] | select(.state == "OPEN") | .number'
  ```

  Then check each with **Count open blockers** and `--json assignees`. The first one left wins.

- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body-file answer.md`, then `gh issue close <n>`, then append
  `- [<title>](<url>): <one-line gist>` to the map's **Decisions so far** (re-read the map body
  first; other sessions may have edited it).
