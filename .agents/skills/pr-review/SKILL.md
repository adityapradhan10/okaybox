---
name: pr-review
description: Review a pull request or branch diff against okaybox's review aspects and report a few verified findings. Use when the user asks to review a PR, a branch, or changes before opening a PR.
---

# PR review

Review a change for the bugs that matter: few findings, each a real bug traced to a concrete
failure. Zero findings is a good result; there is no quota.

The checklist lives in [`aspects.json`](aspects.json) (shape in
[`aspects.schema.json`](aspects.schema.json)). Each aspect says when it applies, the question to
ask, what to look for, and what is _not_ a finding.

## 1. Gather the change

- **PR number given:**
  `gh pr view <n> --json title,body,baseRefName,headRefOid,files,closingIssuesReferences` and
  `gh pr diff <n>`.
- **No PR:** diff the current branch against its base, `git diff origin/main...HEAD`. For a stacked
  branch, diff against the branch below it instead.

Then read:

- The linked issue, so you know what the change is meant to do, and the
  [PRD](../../../docs/product/01_prd.md) scope for it.
- Every changed file in full, plus the callers and callees of changed functions. A hunk alone hides
  most bugs.
- The repo rules the change touches: [`AGENTS.md`](../../../AGENTS.md) (especially _Hit every
  surface_), the [principles](../../../docs/product/02_principles.md), and the internal doc for each
  area the change touches (the table in `AGENTS.md` under _Internal docs by area_).
- Earlier review threads on the PR (`gh api repos/{owner}/{repo}/pulls/<n>/comments`). A finding
  already answered with a reason stays closed unless the code changed. A reply that says "Fixed in
  `<sha>`" gets checked against that commit.

Done when you can state in one sentence what the change does and which repo rules apply to it.

## 2. Apply the aspects

Pick every aspect whose `when` matches the change. Check each changed file against each picked
aspect: ask its `ask`, hunt its `lookFor` signals. Note candidates as you go.

Done when every changed file has been checked against every picked aspect.

## 3. Verify each candidate

A candidate becomes a finding only when you can write its **failure scenario**: concrete inputs or
state, the path through the code, and the wrong result. "Could be a problem" is not a scenario.
Prove it where cheap: run the test, run a `node -e` snippet, or trace it end to end in the source.
Never run the change against the user's real PRs in a way that posts to GitHub, and never write to
the live install's data directory.

Drop the candidate when:

- It matches the aspect's `notAFinding`.
- Another repo rule forces the code this way.
- Nothing reads the value yet. Building it now is scope creep; note it for the issue that adds the
  reader.
- The product has no design or decision for it. Raise it as a question to the user, not a finding.
- The source of truth (the PRD, the design canvas, an internal doc) says the code is right.
- The input cannot occur. Suggest a comment documenting the assumption if it is not obvious.
- Lint, typecheck, knip or the CRAP check already catch it, unless the change makes CI fail.

Done when every surviving finding has a scenario you would defend in a reply thread.

## 4. Write the findings

Rank P1 before P2.

- **P1:** breaks a user flow, loses or exposes data, opens a security hole (the token reaching the
  renderer, a post to GitHub without approval), lets a check pass that should fail, or fails CI or
  the build. Fix before merge.
- **P2:** a real bug with narrower reach: an edge input, one platform only, a missing key binding,
  accessibility, visual drift, a misleading doc, a missing test for code that gates CI. Fix, or
  reply with a reason.

Each finding, anchored to one file and line in the diff:

````md
**P1** · security · **<Title: the consequence, in 3 to 6 plain words>**

<What the code does, naming the symbol.> <The failure scenario: concrete inputs, what goes wrong,
for whom.> <One fix direction, not a full patch.>

```suggestion
<only when the fix is a few lines inside the commented range>
```

**How this was verified:** <only when you ran it or traced it end to end>

**Rule:** <doc and section, only when the finding is a repo rule>
````

Add `· security` only for security findings. Write titles as what the viewer or user sees ("Sign-out
leaves the old inbox"), not as the code defect ("Missing reset call").

Then a summary:

- **Confidence score `<n>/5`**: 5 safe to merge, 4 only P2s left, 3 one P1, 2 or lower several
  P1s or any security P1.
- **Impact**: Low (docs, agent instructions), Medium (renderer features, shared UI, product docs),
  High (guardrails, CI, hooks, the IPC contracts and preload) or Critical (sign-in, tokens, the
  process boundary, posting to GitHub, running reviewer CLIs).
- One line on what the change does, then the findings as a numbered list of titles.
- A mermaid diagram when the change adds a flow across processes (sequence). Skip it otherwise.

## 5. Report

Show the findings and summary in chat. Post to the PR only when the user asked for it in the
current conversation: one review with event `COMMENT`, each finding as an inline comment on its
line, the summary as the review body. Build the payload as JSON and send it with
`gh api repos/{owner}/{repo}/pulls/<n>/reviews --input <file>`. A line outside the diff goes in the
review body instead. Check the text for private names first
(`sh .lefthook/lib/check-private.sh text < <file>`).

When a review finds a class of bug no aspect covers, propose a new aspect, or an `examples` entry
on an existing one, in a follow-up PR.
