# GitHub

All GitHub access lives in `packages/source-control-github` and runs in the main process. The
renderer never sees the token.

## Sign in

Decided 30 Nov 2026; see the [PRD decisions](../product/01_prd.md#decisions). Ships in week 1.

### Order of sources

1. **A `gh` login.** If the [GitHub CLI](https://cli.github.com) is signed in to github.com, the
   first screen offers one "Continue as @login" button per account, `gh`'s active account first.
   Accounts come from `gh auth status --json hosts`, never with `--show-token`. okaybox remembers
   the chosen login in `account.json` and reads its token at each launch with
   `gh auth token --hostname github.com --user <login>`; the token stays in main's memory and `gh`
   keeps it in the OS keyring. A `gh` signed in only to an enterprise host counts as no `gh` login.
2. **"Sign in with GitHub"** through the okaybox OAuth app and GitHub's
   [device flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow):
   okaybox requests a device code with the app's public client ID (in
   [`deviceFlow.ts`](../../packages/source-control-github/src/deviceFlow.ts)), copies the user code
   to the clipboard, opens `github.com/login/device` in the browser, shows the code, and polls until
   the user approves, waiting `interval` seconds between polls and slowing down on `slow_down`.
   Esc or Cancel stops it. An expired or denied code returns to the sign-in screen with the reason.

### One viewer, and `gh` is left alone

One viewer is signed in at a time, from one source. Signing in with one source deletes a stored
device-flow token. okaybox never changes `gh`'s state: no `gh auth switch`, no `gh auth logout`, so
the terminal's active account stays as it was.

- **Sign out** forgets the viewer and deletes a stored device-flow token, and returns to the sign-in
  screen without a message. A `gh` login stays signed in to `gh`.
- **Lost or revoked token.** If the remembered `gh` login or the stored device-flow token is gone at
  launch, or GitHub answers `GET /user` with 401, okaybox returns to the sign-in screen with one
  line saying why, and deletes what it stored. It never continues as another account. A stored
  token that can't be decrypted right now (keyring locked or unavailable) isn't gone: okaybox says
  so on the sign-in screen and keeps it for the next launch.
- **Launch is local.** The remembered viewer is restored from `account.json` and its token (from
  `gh auth token`, about 40 ms, or decrypted from `auth`) without waiting for GitHub; `GET /user`
  checks the token in the background and refreshes the avatar. Offline, the viewer stays signed in.

### Why an OAuth app, not a GitHub App

GitHub recommends GitHub Apps for most new integrations (fine-grained permissions, expiring
tokens). But a GitHub App's user access token can only reach resources that both the user and the
app can access, and the app only reaches accounts where it is installed. For okaybox's core feature,
an inbox of review requests across all the user's repos, that would mean every organization the
user works in has to install okaybox first.

An OAuth app's token reaches every repository the user can, subject to the org approval below.

Revisit a GitHub App after v0.1 if fine-grained, expiring tokens matter more to users than reach.

### Why the device flow

GitHub's web flow needs the client secret at the token exchange, even with PKCE, and a desktop app
can't keep a secret: anything shipped in the app can be extracted. The device flow needs only the
public client ID. The GitHub CLI signs in the same way. GitHub's best-practice guide reserves the
device flow for constrained clients, so revisit if GitHub ever lets public clients use PKCE without
a secret.

### Scopes

`repo` and `read:org`. Classic OAuth scopes have no read-only option for private repositories, so
`repo` is the minimum that lets okaybox read private PRs and post reviews. `read:org` lets the inbox
include review requests made to the user's teams. These match what `gh` asks for by default.

### Organization approval

Organizations with OAuth app access restrictions (on by default for new orgs) hide their data from
an OAuth app until an owner approves it. SAML SSO orgs also need the token authorized for that org.
A `gh` login is usually unaffected by approval, since most orgs have already approved GitHub CLI.

okaybox finds these orgs in the partial errors GitHub returns beside the data (`graphql.ts` keeps
them; [`orgs.ts`](../../packages/source-control-github/src/orgs.ts) reads them):

- The org lookup asks for each of the viewer's orgs' teams. A blocked org answers with its `login`
  and an error under its node. The search's errors add any org they name.
- An error with `extensions.saml_failure` or "SAML enforcement" in its message is **SSO**. One
  saying "OAuth App access restrictions" is **approval**, and names the org in backticks.
- While any org is blocked, the org lookup runs again on each refresh, so a fixed org shows up
  without restarting. Otherwise it runs once per viewer.

Each org's fix is a link: approval goes to the authorized app's page,
`github.com/settings/connections/applications/<client id>` (okaybox's for a device sign-in, GitHub
CLI's for a `gh` login), where the viewer requests access for each org. SSO goes to
`github.com/orgs/<org>/sso`; the token is authorized after a fresh sign-in (`gh auth refresh` for a
`gh` login). The inbox names unreadable orgs and links to Settings → GitHub, which lists every org
with its status, its fix, and a toggle that hides its PRs (kept in `settings.json`).

### Storing the token

A device-flow token is encrypted with Electron's `safeStorage` (Keychain on macOS, the Secret
Service keyring on Linux), using the async API. On Linux, if
`safeStorage.getSelectedStorageBackend()` returns `basic_text`, there is no keyring and encryption
would use a hard-coded key: the token stays in memory for the session, `account.json` isn't
written, and the account menu says "Signed in for this session", with a dot on the avatar. The same happens when saving
fails, for example when the user denies the Keychain prompt. Signing out deletes it. If
`safeStorage` reports the key rotated, the token is re-encrypted on read. See [storage and privacy](./05_storage-and-privacy.md).

## Calls

All calls go to `api.github.com` with the viewer's token, from main. Batch with GraphQL where
possible. All of these are built.

| Need         | Call                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Viewer       | `GET /user`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Inbox        | GraphQL `search(type: ISSUE_ADVANCED, query: "is:pr is:open archived:false (review-requested:@me OR author:@me)", first: 100)` with `viewerDidAuthor`, pages fetched one at a time, 1 point each ([`inbox.ts`](../../packages/source-control-github/src/inbox.ts)); see [what the inbox lists](#what-the-inbox-lists)                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Waiting time | In the same query: `timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT, REVIEW_REQUEST_REMOVED_EVENT, READY_FOR_REVIEW_EVENT, ASSIGNED_EVENT, UNASSIGNED_EVENT], last: 30)`, replayed for the newest request still standing for the viewer or a team. If none matches, up to 3 earlier pages of 100 for that PR alone, 1 point each. The viewer's own PR waits from its newest ready-for-review event, or from when it was opened                                                                                                                                                                                                                                                                                                                                     |
| Filters      | In the same query: `reviewDecision` and `updatedAt`, and the requests still standing and the assignees, replayed from the same timeline. Separate `assignees` and `reviewRequests` connections would make each page cost 3 points instead of 1 (checked with `rateLimit(dryRun: true)`), so an assignment or request older than the last 30 events can be missing                                                                                                                                                                                                                                                                                                                                                                                                   |
| Orgs, teams  | GraphQL `viewer.organizations { login teams(userLogins: [login]) }`, 1 point; see [organization approval](#organization-approval)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| PR detail    | GraphQL: header fields with `state` and the author's `avatarUrl(size: 64)`, `mergeable`, `reviewDecision`, `closingIssuesReferences`, `latestOpinionatedReviews` with approvers' avatars, `reviewRequests(first: 20)` (users, bots and teams) and `latestReviews(first: 100)` for the Reviewers row, `labels(first: 20)` with their colours, every check run and status from `statusCheckRollup.contexts(first: 100)`, `commits(last: 100)` with authors' avatars, `reviewThreads`, and `files` with `viewerViewedState`; 1 point (checked with `rateLimit(dryRun: true)`), plus 1 per further 100 checks or files ([`pullRequest.ts`](../../packages/source-control-github/src/pullRequest.ts), [`checks.ts`](../../packages/source-control-github/src/checks.ts)) |
| Timeline     | GraphQL `timelineItems(last: 100)` of commits, force pushes, review requests and removals, reviews, comments, labels, title and base changes, draft and ready, merged, closed and reopened, with `createdAt` and the author for "opened"; 1 point, when the Timeline tab first shows the PR ([`history.ts`](../../packages/source-control-github/src/history.ts)). Kept with the PR in main and on disk until the PR is fetched again. Older events are counted and left on GitHub; a review or comment sends only its first line, as plain text                                                                                                                                                                                                                    |
| PR changed?  | `GET /repos/{o}/{r}/pulls/{n}` with `If-None-Match`; `304` costs nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Diff         | `GET /repos/{o}/{r}/pulls/{n}` with `Accept: application/vnd.github.diff`, then the check above ([`diff.ts`](../../packages/source-control-github/src/diff.ts))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Commits      | GraphQL `commits(last: 100) { totalCount nodes { commit { oid message } } }`, 1 point, when a reviewer run starts ([`commits.ts`](../../packages/source-control-github/src/commits.ts))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Viewed files | GraphQL `PullRequestChangedFile.viewerViewedState`; `markFileAsViewed` / `unmarkFileAsViewed`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Own reviews  | GraphQL `reviews(last: 100, author: <viewer>)`, 1 point, before each post and after a lost one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Post review  | `POST /repos/{o}/{r}/pulls/{n}/reviews` with `event`, `body`, `commit_id` and `comments[]` ([`postReview.ts`](../../packages/source-control-github/src/postReview.ts))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

`review-requested:@me` includes requests to the viewer's teams. When no standing request matches
the viewer or their teams, even after the earlier events (a nested team, or a very long history),
the inbox uses the newest team
request, or when the PR was opened, and marks the waiting time approximate (`~` in the sidebar).
A 401 from any call sends the viewer back to sign-in with the reason.

### Images

Avatars and the images in a PR's description come from GitHub's servers, and the description is
written by other people. The renderer never loads them itself: its CSP allows images only from
`'self'`, `data:` and `okaybox-image:`. `proxiedImage` (in `packages/shared`) turns an allowed
address into `okaybox-image://github/?url=…`, and main's handler
([`apps/desktop/src/images`](../../apps/desktop/src/images)) fetches it:

- **Hosts:** only `https` on `avatars.githubusercontent.com`, `github.com`,
  `private-user-images.githubusercontent.com`, `user-images.githubusercontent.com`,
  `raw.githubusercontent.com` and `camo.githubusercontent.com`, with no user, password or port.
  Anything else is never fetched; the sanitizer drops its `src`.
- **The token** goes only to `github.com` and `raw.githubusercontent.com`, which need it for images
  in private repositories. The other hosts get no credentials.
- **Redirects** are followed by hand, at most 5, and only to an allowed host; the token is sent
  again only if the next host is one that takes it.
- **Answers:** only `image/png`, `jpeg`, `gif`, `webp`, `avif` and `svg+xml`, at most 10 MB (by
  `Content-Length` and while streaming), within 20 seconds. Served with `nosniff` and
  `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'`, so an SVG can't run
  script or load anything.
- **Otherwise**, or signed out, or offline, the handler serves a neutral placeholder.

Fetched images are cached on disk per account (see [storage](./05_storage-and-privacy.md)).

Markdown from GitHub (a description, a comment) goes through `marked` and then DOMPurify
([`apps/web/src/markdown`](../../apps/web/src/markdown)): scripts, event handlers, `style`, forms,
frames, embeds, SVG and MathML go; images keep only an allowed `src`, rewritten to
`okaybox-image:`; links keep only `https`, and open in the browser through main's window-open
handler. A reviewer's Mermaid diagram is drawn with `securityLevel: "strict"` and plain-text
labels, without its `%%{init}%%` directives, and its SVG goes through DOMPurify with links,
`foreignObject` and images removed. It shows as an `<img>` of that SVG, so a `style` in the
diagram can't restyle the app.

### What the inbox lists

Decided on 9 Dec 2026.

- **Review requests and the viewer's own open PRs**, in the one search above. A solo developer's
  coding agent often opens PRs under the developer's own account, so they never request a review;
  `author:@me` finds them at no extra cost. `viewerDidAuthor` marks each one as the viewer's own.
- **Own PRs can be turned off** in Settings → GitHub, or from the command palette. On by default;
  a developer on a team may not want the PRs waiting on others listed. Main leaves them out, as
  it does hidden orgs, and the cache keeps them, so turning them back on needs no refresh.
- **A folder per repository.** Review requests come first, the one that has waited longest at the
  top, then the viewer's own PRs, most recently updated first. Folders keep the order of their
  first PR, so the top row is still the request that has waited longest. Waiting time and its
  amber are only for review requests; an own PR shows its review state instead. A folder collapses
  with a click or `z`; a collapsed one shows its count, and a dot when a request in it has waited
  two days or more.
- **Filters.** The sidebar's filter menu, or `/` for a searchable picker, narrows the list by
  repository, author (you, others or one login), reviewer (you or one requested reviewer) and
  assignee. Active filters show as chips, each removable; Esc or "Clear filters" drops them all.
  `J` and `K` skip collapsed folders and PRs filtered out. Collapsed folders and the repository
  filter are kept in `settings.json`; the other filters last until the app closes.
- **Why not `involves:@me`:** it adds every PR the viewer was mentioned in or commented on, which
  is noise, not work waiting on them.
- **Revisit when** alpha users have agents that open PRs as a bot account that never requests
  their review: then add PRs in repositories the viewer picks (`repo:a OR repo:b`, same cost, plus a
  picker and teammates' PRs), left out of v0.1. And when people ask to see several repositories
  at once: then the `/` picker takes more than one.

### Inbox cache and refresh

Built in
[`inboxService.ts`](../../apps/desktop/src/inbox/inboxService.ts) and
[`inboxPacer.ts`](../../apps/desktop/src/inbox/inboxPacer.ts).

- **Cache.** Each successful refresh writes the viewer's inbox to `userData/cached`.
  `inbox.get` returns it at launch without a network call, so the first-run skeleton is the only
  loading state. A viewer change or sign-out drops the previous viewer's inbox from memory; their
  file stays until "Clear local data".
- **When.** Launch and sign-in, `R`, window focus if the last refresh started more than 30 s ago,
  and a timer: 2 min while focused, 10 min while not. The timer pauses while the system sleeps and
  skips refreshes while offline. One refresh runs at a time; pages and earlier-event lookups are
  fetched one after another.
- **Back-off.** On a rate limit, wait for `x-ratelimit-reset` or `retry-after`; otherwise, and on
  other GitHub errors, wait 60 s, doubling after each further failure up to 15 min. The failure
  after that stops background refresh until a refresh by hand works. `R` during a rate limit
  answers from the stored retry time without asking GitHub again. When the query's `rateLimit`
  shows less than 10% of the hourly budget left, background refresh waits for `resetAt`, since
  `gh` and other tools share the budget.
- **Offline or rate limited.** The cached list stays, with a notice saying how old it is and when
  okaybox tries again; waiting times keep counting.

### Posting a review

Built in
[`postService.ts`](../../apps/desktop/src/reviews/postService.ts), the only code that sends
something other people see. The GitHub behaviour below was checked on a throwaway private PR on
8 Dec 2026.

- **One request** carries the event, the summary and every approved draft, so the review lands as a
  single notification, and either all of it posts or none does. One line GitHub can't find refuses
  the whole review.
- **What the viewer saw, or nothing.** The renderer sends the commit on screen and each draft's id
  and text. Main posts only if they match its own approved, non-outdated drafts on the head it last
  returned, and each draft's lines are in that commit's diff.
- **On the commit on screen.** The sheet keeps the commit it opened on. If a reload brings in another
  behind it, it refuses to send until it's opened again. `commit_id` is that head, even when the PR
  has newer commits. GitHub accepts an older commit, approvals included.
- **The summary.** GitHub takes Comment and Request changes with an empty `body` as long as there's
  an inline comment, and refuses both without either. okaybox always asks for a summary with
  Request changes.
- **Unfinished review.** While the viewer has a pending review on github.com, GitHub refuses any
  other ("User can only have one pending review per pull request"), approvals included. Main looks
  for one before sending, says so, and never touches it.
- **Not twice.** GitHub has no idempotency key. Before sending, main lists the viewer's reviews on the
  PR and saves the try under `userData/posting`, with their ids and hashes of the summary and each
  draft's text. It's dropped once GitHub answers. No answer in 30 s, a dropped connection or a 5xx
  means the review may have landed. Main then looks for a clear match: a review that wasn't there
  before, of the same kind, on the same commit (or one a force push took), with the same summary
  and the same comment texts. If it's there, its drafts become posted; one edited since goes back to
  pending. If not, the try stays saved, and the next post, after a restart too, looks again and then
  sends nothing: it answers with the viewer's reviews on the PR since the try, and the sheet asks.
  "It's on GitHub" (`drafts.markPosted`) marks the try's drafts posted without sending; "Send again"
  posts with `sendAgain`, which replaces the saved tries with the new one. Comparing the text, not
  just the number of comments, keeps a similar review the viewer posted on github.com from being
  taken for the lost one; a deleted comment or a slow GitHub now means a question, not a second
  post.
- **Own PRs take only a comment.** GitHub refuses an approval ("Can not approve your own pull
  request") and a request for changes ("Can not request changes on your own pull request") from a
  PR's author with a 422, checked on a throwaway PR on 9 Dec 2026. On the viewer's own PR the sheet
  offers only Comment and says why, and `a` and `x` are off.
- **Failures** leave every draft as it was. A secondary rate limit and a permission error are both
  403s, so posting tells them apart by GitHub's message, not the status.
- **Suggestions.** GitHub's API accepts a suggestion block on deleted lines or across hunks, but
  across hunks it shows no lines to replace. okaybox keeps leaving out such suggestions from
  reviewers.

## Traps

- **Reviewed PRs leave the search.** GitHub stops listing a requested reviewer once they review, so
  a PR drops out of `review-requested:@me` after the user's first review. That is the right v0.1
  inbox; the re-review queue after v0.1 needs its own query. The viewer's own PRs stay until they
  are merged or closed.
- **Advanced search reads a space as AND.** `ISSUE_ADVANCED` takes `OR` and parentheses, but a
  space between two qualifiers means both, even between `repo:` qualifiers, where the old search
  read it as either. Spell out `OR`.
- **Always say `is:pr`.** Search queries that don't separate issues from PRs have been reported to
  fail with some token types.

- **Waiting time.** A review can be requested, removed and requested again. Use the latest request
  that still applies. If the request came through a team, use the team request.
- **`__typename` is aliased.** The lint config forbids identifiers with a leading underscore, so
  queries ask for `typename: __typename`.
- **Stale drafts.** Drafts are anchored to a head commit and the hashes of their lines. On `R`
  reload, each moves to the same lines in the new diff, or becomes outdated and is never posted (see
  [matching findings](./03_reviewers.md#matching-findings)). If the PR has new commits when the user
  posts before reloading, the review goes on the commit on screen, and the post sheet says so.
- **Large diffs.** The diff endpoint answers `406 too_large` for PRs over 300 files. Fall back to
  `pulls/{n}/files` (100 a page, at most 3,000 files). Files it returns without a `patch` show as one
  collapsed row, "too large to show · `o` opens on GitHub"; past 3,000 files, a banner says the list
  is cut off. Under 300 files the endpoint has no size cap (a 22 MB, 363,000-line diff came back
  `200`), so okaybox applies its own: a file over 5,000 changed lines starts collapsed until
  expanded.
- **The diff is always the newest one.** The diff endpoint takes no commit, so after fetching, main
  checks the PR again and refuses the diff if the head moved. Otherwise a diff could be cached under
  the wrong commits.
- **Threads.** A PR shows its first 100 threads, each with up to 20 comments; the rest are on GitHub.
- **Pushes.** GraphQL no longer says when a commit was pushed (`pushedDate` is gone), so the
  Timeline shows commits next to each other as one push, at the first one's commit date.
  An outdated thread has no line in the current diff, so it sits at the top of its file.
- **Stale data.** The inbox refreshes on the pacing in [Inbox cache and refresh](#inbox-cache-and-refresh). A PR opens from cache (memory, or
  `userData/cached/prs` after a restart, kept while the PR is in the inbox), then one
  conditional `GET pulls/{n}` with the stored ETag checks it; a `304` doesn't count against the rate
  limit (GraphQL has no conditional requests). If the head commit moved, show "new commits · `R`
  reload" rather than swapping the diff under the viewer. Diffs are cached by base and head SHA, so
  a cached diff is never stale.
- **Required approvals need admin.** `baseRef.branchProtectionRule` (and rulesets) come back
  `null` unless the viewer can administer the repo, so "1 of 2 needed" shows only then. Otherwise
  the approvals cell says whether GitHub still wants a review, from `reviewDecision`.
- **`mergeable` starts `UNKNOWN`.** GitHub computes it on the first request after a push, so a
  first open can show conflicts as "Checking" until the PR is fetched again.
- **Viewed files.** `viewerViewedState` is `VIEWED`, `UNVIEWED` or `DISMISSED`. `DISMISSED` means
  the file changed since it was viewed; show it as unviewed. `m` updates the tree at once and sends
  the mutation in the background; if the mutation fails, roll the mark back and say why. Marks go
  out one at a time in the order pressed, so `m` twice ends where the viewer left it. The mutations
  take the PR's node id, so the PR query asks for `id`. The flag is per user and needs no extra scope.
- **Rate limits in a 200.** GitHub can report a spent GraphQL budget as HTTP 200 with a
  `RATE_LIMITED` error and no data. Treat it like a 403 or 429 rate limit, not a failed query.
- **SSO.** Org repos with SAML SSO need the token authorized for that org. The error message
  doesn't name the org, so only the org lookup, which knows which node failed, can attribute it.
- **`gh auth status` is slow.** It checks every account's token online, about 1 s. Only the
  sign-in screen calls it; restoring a remembered login uses `gh auth token`, which is local.
- **gh 2.81 or later.** `gh auth status --json` arrived in gh 2.81, and distro packages often ship
  older versions. When the JSON can't be read, okaybox checks `gh --version` and, for an older gh,
  asks the user to update it instead of saying gh isn't signed in.
- **PATH from a launcher.** An app started from the macOS Dock or a Linux desktop launcher doesn't
  get the login shell's `PATH`, so main appends `/opt/homebrew/bin`, `/usr/local/bin` and
  `~/.local/bin` when it runs a CLI. If `gh` still isn't there (Homebrew on Linux, Nix, a version
  manager), main asks the login shell for its `PATH` once, as it does for reviewer CLIs. Without
  this, a `gh` the app can't find reads as "not signed in", with no way past the sign-in screen
  when device sign-in is down.
- **Enterprise hosts.** Not in v0.1. The adapter keeps the API base URL configurable so it can be
  added.
