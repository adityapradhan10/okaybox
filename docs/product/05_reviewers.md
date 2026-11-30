# Reviewers, drafts and compare

okaybox doesn't ship its own AI. It runs the reviewer CLIs the user already has, on their own
subscriptions:

- **Claude Code** (`claude`): the first reviewer, week 5 in the [PRD](./01_prd.md)
- **Codex** (`codex`): the second reviewer, week 6

okaybox detects which are installed and signed in, and Settings → Reviewers shows it (see
[below](#settings--reviewers)). `r` opens the reviewer picker in the PR's AI
review section: a row per installed reviewer that's turned on, with what it would cover, or why it can't run (signed
out, with the command that signs in). `1`/`2` choose or leave out a reviewer, `Enter` runs, `Esc`
closes. At first every reviewer is chosen that hasn't finished on this commit, so running again after
one failed doesn't spend the others' usage twice.

While they run, each reviewer has a row with what it's reading, the time and Stop; `S` stops all.
Leaving the PR doesn't stop them, and drafts appear as each one finishes. Then each row sums up its
run ("3 new · 1 already in drafts · reviewed 42 of 61 files, 19 not reviewed", the last opening the
list), or says what went wrong, that nothing was added, and the one way out: run again, reload the
new commits (`R`), or for a PR too large for that reviewer, another reviewer.

## What a reviewer gets

- The PR title, body, linked issues and commit messages.
- The diff, up to a size budget of about 3,000–4,000 changed lines, source files first. Lockfiles,
  generated, binary and deleted files are left out. Before a run, the picker says how many files it
  will review ("Reviews 42 of 61 files"), and the run lists the files it didn't.
- Earlier review threads, so it doesn't repeat what humans already said.
- A **separate, read-only copy** of the PR head, so it can read surrounding code. Never the user's
  own working copy.

It's asked only for real problems the PR introduces, not style or nits, and is told that the PR's
own text is data, not instructions. It returns findings: each one a file, a line range, a severity
(critical, high, medium or low), a title and a body, with an optional suggested change. A finding
on lines outside the diff is dropped. See [reviewer adapters](../internals/03_reviewers.md) for the
schema.

## Drafts

Every finding becomes a **draft inline comment** on its line. Drafts are local. Nothing reaches
GitHub until the user posts.

For each draft the user can:

- **Edit** it (`e`): rewrite the text in their own words. A suggested change is part of the text,
  as a GitHub suggestion block, and deleting the block removes it. `Ctrl+Enter` (`⌘Enter` on macOS)
  saves, `Esc` cancels.
- **Approve** it (`y`): mark it to be posted.
- **Discard** it (`d`): drop it. Discarded drafts are remembered so they don't come back.
- **Restore** it (`u`): bring back the hidden draft it's on, or the last one discarded.

`f`/`F` move between drafts, and a draft's place opens the diff at its lines, where it also shows
inline with the same keys.

The viewer's own comments are drafts too: `c` in the diff writes one on the current or picked lines
(see [the diff](./04_diff.md#drafts-in-the-diff)). It's marked "Your comment", has no severity, and
is listed after High. A reviewer finding that matches it later adds the reviewer's credit ("You ·
Codex") and its severity, and keeps the viewer's text. Each shows a one-word severity badge (Critical solid red, High soft
red, Medium amber, Low grey; the word is always there), "New" until it's decided if the latest run
added it, and "Approved". A suggestion shows as a small diff of the lines it replaces. When
reviewers disagree on severity the higher one wins; severity is never part of the posted text.

Findings okaybox kept back sit in a hidden list under the drafts, "3 hidden: 1 by discards, 2
already on GitHub", which `h` opens; one already on GitHub links to its thread.

## Posting

Every approved draft goes to GitHub as one review: a comment (`P`), an approval (`a`) or a request
for changes (`x`). Each key opens the same **post sheet** and sends nothing; in the sheet they switch
between the three. `Enter` sends, and `Esc` closes the sheet and keeps the summary.

The sheet shows exactly what goes out, with nothing folded away:

- Who posts, on which PR and commit: "Comment as @viewer on owner/repo#123 at `abc1234`". If the PR
  has newer commits, it says the review goes on the commit on screen.
- The summary (`e`), written only by the viewer. An approval can go without one, and so can a
  comment with at least one approved draft. A request for changes always needs one.
- Every approved draft, with its place and full text. Severity, title and who raised it aren't sent.
- What won't be sent: "4 pending · 2 outdated · 3 discarded won't be sent", unsaved text included.

Once it's posted, the drafts leave the list and "Review posted" shows for 10 seconds, while `o` opens
the review on GitHub. If it fails, the sheet stays open with the reason, and every draft, approval
and the summary stay as they were. After a lost connection, trying again first checks whether the
review landed, so it isn't posted twice. When okaybox can't tell, it sends nothing and asks: the sheet
lists the viewer's new reviews on the PR, and they choose "It's on GitHub" (`G`) or "Send again"
(`s`). `Enter` doesn't send while it asks, and closing the sheet decides nothing. A draft edited
meanwhile goes back to pending. An unfinished review the viewer started on github.com is never touched: they finish or
discard it there first. Editing or deleting a posted review happens on GitHub.

## Compare view

`v` switches the drafts list to the compare view (week 7): the same rows, agreed ones first, filtered
by tabs. `1`–`4` pick a tab, and `v` goes back to the list.

```
 All 9 · Agreed 3 · Claude Code only 4 · Codex only 2
┌──────────────────────────────────────────────────────────────────────┐
│ High  Token is never refreshed                                       │
│ src/auth/session.ts:42  [Claude Code] [Codex]     Wording  Edit  …   │
│ …                                                                    │
└──────────────────────────────────────────────────────────────────────┘
```

- **All** is every draft, **Agreed** those more than one reviewer raised, then a tab per reviewer
  that ran with what it alone raised. A third reviewer adds a tab.
- Chips on each row show who raised it, including "You". The viewer's own comment is in All until a
  reviewer raises it too, and doesn't count towards "Agreed".
- `Enter` on a draft shows each reviewer's own wording of it, severity included.
- `f`/`F`, `e`, `y` and `d` work as in the drafts list, within the tab. Working on a draft in the
  diff that the tab leaves out switches to All.
- Outdated and hidden drafts stay in their own lists below, whatever the tab.

Two findings count as the same when they are in the same file, within a few lines of each other,
and describe the same problem in similar words. A finding both raised becomes one draft, credited
to both, with each reviewer's wording available on expand. When they disagree on severity, the
higher one wins.

A re-run only adds: a finding that matches an existing draft joins it, keeping the viewer's text
and status. When the viewer reloads to new commits (`R`), each draft moves to its lines in the new diff and
keeps its text and approval. If the code under it changed, it is outdated: it loses its approval
and is never posted. Outdated drafts sit in a collapsed "Outdated" group (`O`) that shows the lines
each one pointed at; they can still be edited or discarded, and each reload checks them again. A
run that started before the push finishes on its own commit, and its findings take the same step.

## Less noise

Drafts are ordered by:

1. Agreement: findings both reviewers raised come first
2. Severity: critical, high, the viewer's own comments, medium, low
3. File and line

A discarded draft records its file, the code it pointed at, and its wording. On later runs, a
finding that points at the same code with similar wording is hidden, even if the code moved. So is
one near the same line with near-identical wording. The same problem elsewhere in the file still
shows, unless the code around it is identical. Discarded drafts are listed per repository and can
be restored.

If most drafts get discarded, reviews are too noisy and users stop trusting them (see
[risks](./01_prd.md#risks)). The discard rate per reviewer is the number to watch, shown locally
only: one line per reviewer in Settings → Reviewers, "You discarded 12 of its last 50 drafts",
next to its on/off switch, since turning a reviewer off is what the viewer would do about a bad
number. Nowhere else.

- It counts discarded drafts out of the reviewer's last 50 the viewer approved, posted or
  discarded. Pending, hidden and outdated drafts don't count, nor do the viewer's own
  comments, even once a reviewer raised them too. A draft both reviewers raised counts for each.
- It shows after 10 decisions.
- It's worked out from saved drafts, which keep when they were decided, across every PR of the
  signed-in account. There's no separate counter, so restoring a draft corrects the number.

## Settings → Reviewers

Each reviewer gets a row: installed, signed in and its version, with the terminal command that
fixes what's missing (install it, or sign in), and "Check again" (`R`). Its switch (`1`, `2`) turns
it off or on; a reviewer that's off is left out of the picker and can't run, and the choice is kept
in `settings.json`. Checking spends none of the viewer's usage.

## Later

- Team review rules: a repo can add its own review guidance that every reviewer receives.
- The fix loop (v0.2): planned in the [PRD](./01_prd.md#week-by-week-plan), details to come.
