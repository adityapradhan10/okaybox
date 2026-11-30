# Storage and privacy

[Principle 5](../product/02_principles.md#5-local-and-private): no account, no telemetry unless
opted in, and code goes only to agents the user already runs.

## What leaves the machine

| Destination                    | What                                                 | Through                                 |
| ------------------------------ | ---------------------------------------------------- | --------------------------------------- |
| `github.com`, `api.github.com` | Sign-in, API reads, viewed flags, reviews posted     | okaybox main process                    |
| GitHub's image hosts           | Avatars and description images, fetched by address   | okaybox main process (`okaybox-image:`) |
| Reviewer CLIs                  | PR context, diff, read access to a separate checkout | `claude`, `codex` as the user runs them |
| `github.com` (git)             | Fetching PR heads into checkouts                     | `git`                                   |
| Anything else                  | Nothing                                              | n/a                                     |

The image hosts are the six in [Images](./04_github.md#images); the renderer itself makes no
requests, and the token goes only to `github.com` and `raw.githubusercontent.com`.

okaybox makes no other network calls: no analytics, no crash reporting, no update pings unless the
user turns them on. A PR that adds a network destination must say so in its title and update this
table.

What a reviewer CLI does with the code it reads is up to that CLI and the user's subscription.
okaybox documents exactly what it hands over (see [reviewer adapters](./03_reviewers.md#input)).

## What stays on disk

Everything lives under Electron's `userData` directory:

- **macOS:** `~/Library/Application Support/okaybox`
- **Linux:** `$XDG_CONFIG_HOME/okaybox` (usually `~/.config/okaybox`)

Layout, partly planned:

```
userData/
  account.json    how the viewer signed in (gh login or device sign-in), login, avatar URL; never a token
  auth            device-flow GitHub token, encrypted with safeStorage
  cached/         inbox and org access per viewer, each opened PR's detail and ETag while it's in the
                  viewer's inbox, the newest 50 diffs, and images/: the newest 500 avatars and
                  description images, per viewer (folder 0700, files 0600)
  reviews/        reviewer runs, per PR and head commit (planned; runs live in memory for the session)
  drafts/         drafts, per GitHub account and PR, with their head commit, the lines they point at
                  and their hashes; posted ones stay, for the discard rate
  posting/        a review sent whose answer from GitHub isn't known yet, per GitHub account and PR:
                  its commit, draft ids, hashes of the drafts' text and the summary, and the ids
                  of the viewer's earlier reviews, never its text
  discarded/      discarded-draft fingerprints, per GitHub account and repo
  gists/          each reviewer's latest gist and diagram of a PR, per GitHub account and PR, with
                  the head commit it read; a re-run replaces it; never posted
  checkouts/      read-only checkouts of PR heads
  settings.json   the viewer's choices: orgs whose PRs are hidden, changed key bindings, reviewers
                  turned off, the theme, and the sidebar's layout (own PRs on or off, collapsed
                  folders, the one repository shown)
```

Outside `userData`, a Codex run keeps its findings schema and its answer in a private temporary
directory (`okaybox-codex-*` in the OS temp folder), removed when the run ends. If okaybox is
killed mid-run, the OS's temp cleanup removes it instead.

The cache folder isn't called `cache`: Chromium keeps its own `Cache` folder in `userData`, and on
macOS's case-insensitive disk the two names are the same folder.

Dev runs (`pnpm dev`) use `okaybox-dev` instead (`okaybox-dev-2` and so on for dev runs of other
checkouts at the same time), so development never touches a real install.

## Rules

- A token from a `gh` login is never stored by okaybox; it is read from `gh` at each launch.
- A device-flow token is only ever stored encrypted with `safeStorage`. If the OS keyring is
  unavailable (`basic_text` on Linux), okaybox keeps the token in memory for the session and says
  so, rather than writing it with a hard-coded key.
- The renderer never sees the token.
- Cache and checkouts can be deleted at any time. Drafts, discarded fingerprints, settings and
  `posting/` (it stops a review from posting twice) are the only user state.
- "Clear local data" (Settings → Privacy and data) signs out, deletes every entry in the layout
  above, and clears the window's web storage and cache. Inbox, PR, diff, settings and draft writes run in
  one queue with the delete, and a refresh, PR or diff fetch, draft change or reviewer run that
  started before it never writes, so nothing comes back. An image fetched before it is served but
  never cached. Reviewer runs are stopped. Put
  any new writer under `userData` behind the same queue
  ([`writeQueue.ts`](../../apps/desktop/src/data/writeQueue.ts)). Checkouts keep their own
  per-repo queues, so a slow fetch never holds up the others: the delete stops their git work
  first and starts none until it's done, and makes read-only checkouts writable before removing
  them. "Sign out" removes the device-flow
  token, or for a `gh` login forgets the chosen login; neither signs `gh` out.
- Drafts and discards belong to the GitHub account that made them, so one account never sees or posts
  what another approved. They stay on disk after signing out. They're filed by login, so renaming
  the account on GitHub leaves them behind. Signing out or switching accounts stops reviewer runs.

## Telemetry

None. If it is ever added: opt-in, off by default, documented field by field here, and never
containing code, repository names, file paths or PR content.
