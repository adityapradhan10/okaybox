# Architecture

okaybox is a single-user desktop app. There is no okaybox server. The Electron main process owns
every side effect; the renderer is a UI over a typed bridge.

```
┌──────────────────────────── Electron ─────────────────────────────┐
│                                                                   │
│  apps/web (renderer)             apps/desktop (main)              │
│  React UI, no Node   ── bridge ──▶ ipc/handlers                   │
│        │            (contracts)     │                             │
│        │                            ├─ source-control-github ───▶ api.github.com
│        │                            ├─ reviewer-claude ─────────▶ claude CLI
│        │                            ├─ reviewer-codex ──────────▶ codex CLI
│        │                            ├─ checkouts (git)            │
│        │                            └─ store (userData)           │
│        └──────── shared (pure: diff, compare, rejected) ──────────┤
└───────────────────────────────────────────────────────────────────┘
```

## Ownership boundaries

Lint enforces the import side of these boundaries (no Node in the renderer, `shared` stays pure,
packages never import an app). See [guardrails](../operations/03_guardrails.md#lint).

- **Main process (`apps/desktop`).** Owns the window, IPC handlers, the GitHub token, child
  processes (`git`, reviewer CLIs), checkouts and on-disk state. Bundles the workspace packages it
  uses. `src/main.ts` boots, `src/window/` owns the window, `src/ipc/` owns handlers.
- **Renderer (`apps/web`).** Owns UI state and key bindings. Has no Node access
  (`contextIsolation`, `sandbox`, no `nodeIntegration`). Talks to main only through the bridge.
- **Contracts (`packages/contracts`).** The typed boundary between main and renderer: domain
  types, channel names and the bridge interface. See [IPC contracts](./02_ipc-contracts.md).
- **Shared (`packages/shared`).** Pure logic used on both sides: key bindings, matching findings across
  reviewers, discarded-draft fingerprints. No Node, Electron or DOM imports.
- **Source control (`packages/source-control-github`).** Sign-in, inbox, PRs, diffs and posting
  reviews. See [GitHub](./04_github.md).
- **Reviewers (`packages/reviewer-*`).** `reviewer-core` defines the adapter interface and the
  findings schema. Each CLI gets its own adapter package. Orchestration and UI read adapter
  capabilities, never reviewer names. See [reviewer adapters](./03_reviewers.md).

## Data flow: opening the app

1. Main checks for a stored token. Without one, the renderer shows "Sign in with GitHub".
2. The renderer asks for the inbox. Main returns the cached inbox right away.
3. Main refreshes from GitHub in the background and pushes the new inbox as an event.

Cache first, network second is what makes start-up and opening a PR feel instant
([principle 1](../product/02_principles.md#1-speed-you-can-feel)).

## Data flow: reviewing a PR

1. The renderer asks for the PR and its diff. Cached copies come back first.
2. Main splits the diff by file. The renderer parses each file it shows and colours it in workers.
3. The viewer picks reviewers. Main makes sure a read-only checkout of the PR head exists, then
   starts each chosen reviewer in parallel, in its own child process. Progress streams as events;
   each run can be stopped. Runs belong to main, so leaving the PR doesn't stop them.
4. Each adapter validates its output against the findings schema.
5. As each reviewer finishes, main folds its findings that match a draft on the PR into it, and
   stores the rest as new drafts: hidden when they match a discarded draft or an existing thread,
   pending otherwise. When the viewer loads new commits, drafts move to the same lines or become
   outdated, and never posted.
6. The user edits, approves or discards drafts, then posts. Main sends approved drafts to GitHub as
   one review.

## Why these choices

- **Electron.** One codebase for macOS and Linux, Chromium for diff rendering, and easy
  child-process management for CLIs.
- **Direct GitHub API calls from main.** A `fetch` to GitHub is faster than spawning `gh` per call,
  and works for users without `gh`. Users who have `gh` can reuse its login.
- **Reviewer CLIs instead of model APIs.** The user's own subscriptions, no API keys, and each
  agent's own tools for reading the checkout.
- **No local database to start with.** Files under `userData` are enough for one user's inbox and
  drafts. Revisit if measurements say otherwise.
