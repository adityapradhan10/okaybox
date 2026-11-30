# Keyboard

okaybox is keyboard first. Every action has a key binding and a command palette entry. This is the
default keymap for v0.1, and it may change during the alpha. Each binding lands with its feature;
the command palette and the `?` sheet list the actions that exist so far.

These are defaults. In Settings → Keyboard you can change any binding or turn it off. A binding
that's off keeps its command palette entry, and a new key that's already taken is refused with the
name of the action that has it. Any action can get a key, including those that start without one.

- A new key is one press, with or without modifiers. `Enter` and `Space` on their own stay with
  buttons, `Tab` moves on, and `Esc` cancels; an action that starts on `Esc` or `Enter` gets it back with Reset.
- Actions that share a default key (`R`, `o`, `Enter`, `Esc`, `⌘Enter`, `e`, `1`–`3`) may share another one too. Any other key belongs to
  one action, wherever that action applies.
- Reset puts one default back, unless another action has taken it. "Reset all" also has a command
  palette entry.

## Where keys show

Keyboard first means every action has a key, not that every control prints one. Keys show where
people look for them:

- **Tooltips.** Hovering a control, or tabbing to it, shows its name and its key as caps:
  "Refresh `R`". The tooltip names the control's action (`tip()`, see
  [07_ui.md](../internals/07_ui.md#keys-in-popups)), so it follows the viewer's bindings and leaves
  out a key that's turned off.
- **The command palette**, each entry with its key.
- **The `?` key sheet**, every binding by scope.
- **Settings → Keyboard**, where bindings change.
- **Choice lists that pick by number**, such as `1`–`3` beside each row of the reviewer picker: the
  number is how you pick the row.

Nothing else prints a key: not buttons, rows, section headers, footers or notices. A key may show
inline only where it is the only way to do something, or as a one-time hint on a first-run screen,
such as `Esc` on the sign-in code screen.

## Global

| Key             | Action                            |
| --------------- | --------------------------------- |
| `⌘K` / `Ctrl+K` | Command palette                   |
| `?`             | Show key bindings                 |
| `g i`           | Go to inbox                       |
| `J` / `K`       | Next / previous PR in the inbox   |
| `Enter`         | Open the focused PR               |
| `R`             | Refresh the inbox                 |
| `/`             | Filter the inbox                  |
| `z`             | Collapse or expand a folder       |
| `⌘,` / `Ctrl+,` | Open settings                     |
| `⌘B` / `Ctrl+B` | Hide or show the sidebar          |
| `⌘[` / `Ctrl+[` | Go back                           |
| `⌘]` / `Ctrl+]` | Go forward                        |
| `Esc`           | Close the topmost panel or dialog |
| `Esc`           | Clear the inbox filters           |

`z` acts on the folder header that has focus, or else the open PR's folder. `J` and `K` skip
collapsed folders and PRs filtered out. `/` opens a searchable list of every filter: repository,
author, reviewer and assignee. Esc clears the filters once nothing else is open to close. The
palette also has one entry each for your pull requests, others' pull requests, review requested
from you and assigned to you, and "Hide your own pull requests" (or "Show your own pull requests").

## Pull request

| Key     | Action                                    |
| ------- | ----------------------------------------- |
| `r`     | Open the reviewer picker, or close it     |
| `S`     | Stop all reviewers                        |
| `a`     | Open the post sheet to approve the PR     |
| `x`     | Open the post sheet to request changes    |
| `P`     | Open the post sheet to comment            |
| `v`     | Compare reviewers, or go back to the list |
| `o`     | Open the PR on GitHub                     |
| `g o`   | Go to Overview                            |
| `g t`   | Go to Timeline                            |
| `g m`   | Go to Commits                             |
| `g f`   | Go to Files                               |
| `C`     | Show or hide every check                  |
| `b`     | Copy the branch name                      |
| `B`     | Copy the head commit's SHA                |
| `L`     | Show line breakdown, or hide it           |
| `g g`   | Show the other reviewer's summary         |
| `m`     | Mark a file viewed, or unmark it          |
| `R`     | Load new commits, or retry a failed load  |
| `Enter` | Open the diff                             |
| `Esc`   | Close the PR                              |

`R` refreshes the inbox the rest of the time. It also loads the new commits a reviewer found.

On your own PR, `a` and `x` are off: GitHub doesn't let you approve or request changes on it, so
the post sheet offers only Comment and says why.

In the reviewer picker, `1`, `2` and `3` choose or leave out a reviewer by its place in the list,
`Enter` runs the chosen ones and `Esc` closes it. `Tab` and `Space` reach every row. Each run's
Stop, and its list of files not reviewed or its output, have command palette entries.

`R` refreshes the inbox the rest of the time.

`m` marks the file focused in the Files tree, or else the file the diff is on. In the tree, `↑`
and `↓` move between rows, `→` expands a folder (or goes to its first row), `←` collapses it (or
goes to the folder a row is in), and `Enter` opens a file's diff or flips a folder.

The tabs are Overview, Timeline, Commits and Files, and the tab stays as you left it from one PR to
the next. `C` opens the merge box's checks on the Overview, going there from another tab. The AI
review is on the Overview, under the Summary: `r`, `v` and `f`/`F` (outside the diff) go there. The
merge box's Comments goes to the Timeline, where the review threads and comments are; `o` opens a
focused thread on GitHub. `←` and `→` move between tabs while one has focus.
`g g` works when two reviewers each wrote a summary.

`L` shows the header's lines changed by kind of file (code, tests, docs, config, generated), as
hovering or tabbing to the size does; `Esc` hides it before it closes the PR. Mocks and fixtures
count as tests.

## Diff

| Key       | Action                                                          |
| --------- | --------------------------------------------------------------- |
| `j` / `k` | Next / previous hunk                                            |
| `n` / `p` | Next / previous file                                            |
| `t`       | Focus the file tree, going to Files, or go back to the diff     |
| `c`       | Comment on the lines you picked, or the current line            |
| `Enter`   | Show a large file's lines, or hide them                         |
| `o`       | Open the focused thread on GitHub, or a file okaybox can't show |
| `Esc`     | Close the diff                                                  |

`j`/`k` go on into the next or previous file at either end of one. A file whose lines don't show
counts as one hunk. The hunk you're on is marked beside its lines, and scrolling moves the mark.

`Enter` on a focused button or link presses it. Everywhere else in the diff, `o` opens the PR.

Clicking a line number picks that line, and dragging over line numbers picks a range in one hunk;
`c` comments on the picked lines. With none picked, the current line is the first changed line of
the hunk you're on. Your comment opens under its lines: `⌘Enter` adds it as a draft, `Esc` cancels.
Moving with `j`/`k` or `n`/`p` lets go of the picked lines.

## Drafts

| Key          | Action                                                    |
| ------------ | --------------------------------------------------------- |
| `f` / `F`    | Next / previous draft                                     |
| `Enter`      | Show the draft in the diff, at its lines                  |
| `e`          | Edit draft                                                |
| `Ctrl+Enter` | Save the draft's text, while editing (`⌘Enter` on macOS)  |
| `Ctrl+Enter` | Add your comment as a draft, while writing it             |
| `Esc`        | Cancel editing, from the draft's text                     |
| `y`          | Approve draft, or take the approval back                  |
| `d`          | Discard draft                                             |
| `u`          | Restore the hidden draft, or the last one discarded       |
| `h`          | Show or hide the hidden drafts                            |
| `O`          | Show or hide the outdated drafts                          |
| `1`–`4`      | Compare view tabs: All, Agreed, then each reviewer        |
| `Enter`      | In the compare view, show or hide each reviewer's wording |

The same keys act on a draft inline in the diff. While the diff is open, `f`/`F` go to the next or
previous draft there, scrolling to its lines; an outdated draft is focused in the list.
`Enter` works on a draft focused in the list.

In the compare view, `Enter` shows the wording instead, and a draft's place still opens the diff. On
your own comment, which no reviewer worded, `Enter` opens the diff there too. A tab past the fourth,
with a third reviewer, is in the command palette.

## Post sheet

| Key             | Action                                              |
| --------------- | --------------------------------------------------- |
| `P` / `a` / `x` | Switch to comment, approve or request changes       |
| `e`             | Edit the summary                                    |
| `Enter`         | Send the review                                     |
| `⌘Enter`        | Send the review, from the summary                   |
| `o`             | Open the PR on GitHub                               |
| `G`             | The last try is on GitHub: mark its drafts posted   |
| `s`             | The last try isn't on GitHub: send again            |
| `Esc`           | Close the sheet, sending nothing; the summary stays |

The keys that send, and `e`, work only in the sheet and have no command palette entry: the review is
sent only with what it holds on screen. Until the review has what it needs (an approved draft or a
summary, and a summary on a request for changes), the send button is off with the reason beside it
and in its tooltip, and `Enter` and `⌘Enter` do nothing; `e` goes to the summary. For 10 seconds
after posting, `o` opens the review.

`G` and `s` work only while the sheet asks whether a try that lost its connection reached GitHub.
Then `Enter` sends nothing, so pressing it again can't post twice.

## Settings

| Key       | Action                                                      |
| --------- | ----------------------------------------------------------- |
| `↑` / `↓` | Previous / next section, while focus is on the section list |
| `←` / `→` | Move between colour schemes, in Appearance; `Enter` picks   |
| `↑` / `↓` | Move through the reviewers, in Reviewers                    |
| `R`       | Check reviewers again, in Reviewers                         |
| `1`–`3`   | Turn that reviewer on or off, in Reviewers                  |

`Esc` cancels the "Clear local data" question first, then closes Settings. An open PR stays open
behind it. Each section, "Clear local data", each colour scheme ("Color scheme: System",
"Color scheme: Light", "Color scheme: Dark"), and in Reviewers "Check reviewers again" and each
reviewer's switch, also has a command palette entry. "Account menu" opens the avatar's menu in the sidebar's bottom row, and
"Sign out" signs out from the palette; both start without a key.

## Keys that reach GitHub

A stray keypress must never do something other people can see. Two kinds of key reach GitHub:

- **Seen by others:** approving (`a`), requesting changes (`x`) and posting (`P`). Each opens
  the post sheet, which shows what will be sent and waits for `Enter`. Nothing is sent on the first keypress.
- **Private to the viewer:** marking a file viewed (`m`). It syncs with GitHub's viewed flag at once,
  with no confirmation, because only the viewer sees it and pressing `m` again undoes it.

On Linux, `⌘` is `Ctrl`.
