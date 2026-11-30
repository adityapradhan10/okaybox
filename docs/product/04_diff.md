# The diff

okaybox's diff aims to be better than GitHub's for the way people review agent-written code: open
only where needed, skip what doesn't need a human, see exactly what changed.

## In v0.1

### File tree

A tree of changed files beside the diff, with each file's additions and deletions, how many drafts
and GitHub threads it has, and a marker for files already viewed. Viewed marks are GitHub's own viewed flags, so they match
github.com, and a file that changes after it was viewed shows as unviewed again. `n`/`p` move between files.
The tree and the diff stay in sync: selecting a file scrolls the diff, scrolling the diff moves the
selection.

### Syntax highlighting

Every hunk is highlighted for its language. Highlighting must fit the
[performance budget](../internals/06_performance.md): the first screen paints plain text if
highlighting isn't ready, then upgrades in place without shifting layout.

### Word-level highlighting

Inside a changed line, only the words that changed are highlighted. A deleted line and the added
line that replaces it are paired, then diffed word by word. If the two lines share too little text
(under about a third), the pairing is dropped and the whole line shows as changed, because a
highlight on nearly every word is noise.

### Keyboard navigation

`j`/`k` between hunks, `n`/`p` between files, `c` to comment on the current line. See
[keyboard](./06_keyboard.md).

### Drafts in the diff

Drafts show inline under the last line they're on, with the same buttons and keys as the drafts
list: edit, approve or discard without leaving the diff. Opening a draft from the list (its place,
or `Enter`) opens the diff at its lines. Outdated drafts, whose code changed since, stay in their
group in the list. See
[reviewers, drafts and compare](./05_reviewers.md).

`c` writes the viewer's own comment on the lines they picked by clicking or dragging line numbers,
or else on the first changed line of the current hunk. A range stays within one hunk and on one
side, since that's what GitHub takes. The comment becomes a draft like any other, marked "Your
comment": editable, discardable, and posted only with the review.

## After v0.1

These are part of [principle 3](./02_principles.md#3-a-better-diff-than-githubs) and follow soon
after launch.

### Generated and lock files collapsed

Collapsed by default, with line counts still shown:

- **Lock files:** `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `Cargo.lock`, `go.sum`,
  `poetry.lock`, `uv.lock` and the rest.
- **Generated:** `*.min.js`, `*.map`, `*.pb.go`, `*_pb2.py`, `__generated__/`, snapshot files, and
  files with an `@generated` or `DO NOT EDIT` marker at the top. `.gitattributes`
  `linguist-generated` entries are respected.
- **Vendored:** `vendor/`, `third_party/`, `node_modules/`.
- **Binary files.**

### Moved code

A block of at least three lines that is deleted in one place and added verbatim somewhere else,
ignoring indentation, is a move. Both sides collapse to one row:

```
⇣ 24 lines moved to src/billing/invoice.ts:88        [expand]
```

A deletion replaced by the same text in the same place is a re-indent, not a move. The word diff
handles it.

### Since my last review

One toggle (`s`) switches between the full diff and only what changed since the commit the user
last reviewed, taken from their own latest GitHub review on the PR. If the history was rewritten and
the old commit is gone, okaybox says so and shows the full diff. It never silently shows the wrong
range.

## Rendering

Only the rows on screen are drawn, so large diffs don't block input. A file over 5,000 changed lines
starts collapsed and unparsed until `Enter` expands it; a file GitHub sends no patch for
shows as one row with `o` to open it on GitHub. GitHub's review threads show on their lines,
read-only.

[`@pierre/diffs`](https://www.npmjs.com/package/@pierre/diffs) (Apache-2.0, Shiki-based highlighting
in workers) draws it. Only [`DiffView.tsx`](../../apps/web/src/diff/DiffView.tsx) imports it, so it
can be replaced if a later feature above doesn't fit.

Word-level highlights are the library's `word-alt` mode. It has no "under about a third" cutoff, so
a small `pnpm patch` ([`patches/`](../../patches)) adds one, and stops the word diff after 64 edits
so long rewritten lines stay cheap. pnpm
refuses to install if the patch stops applying, so an upgrade has to redo it. Drop it once the
library ships a similarity option, or a sub-line decoration API that takes our own ranges.
