# IPC contracts

The renderer and the main process talk only through the bridge defined in
[`packages/contracts`](../../packages/contracts/src/index.ts) and exposed on `window.okaybox` by
[the preload](../../apps/desktop/src/preload.ts).

- [`domain.ts`](../../packages/contracts/src/domain.ts) and
  [`reviews.ts`](../../packages/contracts/src/reviews.ts): the data that crosses the boundary
- [`channels.ts`](../../packages/contracts/src/channels.ts): channel names
- [`bridge.ts`](../../packages/contracts/src/bridge.ts): the `DesktopBridge` interface

## Rules

- **Contracts first.** A new capability starts as a typed method in `bridge.ts` and a channel in
  `channels.ts`. Then the mapping in the preload, the handler in
  [`apps/desktop/src/ipc`](../../apps/desktop/src/ipc/handlers.ts), then UI in `apps/web`.
- **Calls never reject.** Every method resolves to a `Result<T>`: `{ ok: true, value }` or
  `{ ok: false, error: { code, message } }`. Electron mangles thrown errors across IPC, so
  handlers catch and map them.
- **Requests are `invoke`, updates are events.** Request/response uses `ipcRenderer.invoke` /
  `ipcMain.handle`. Anything that changes over time (sign-in, inbox refresh, reviewer progress,
  drafts) is an event; `on*` methods return an unsubscribe function.
- **Send only what the UI needs.** Don't ship whole GitHub payloads to the renderer. Map them to
  contract types in main.
- **Plain data only.** Values must survive structured clone: no class instances, functions or
  `Error` objects.
- **The preload stays thin.** It maps bridge methods to channels and nothing else. It is bundled on
  its own because a sandboxed preload can't load other files.
- **Validate in main.** Treat every renderer call as untrusted input. Check argument shapes before
  acting on them, especially anything that ends up in a command line or a GitHub request.
- **Reviewer ids are opaque.** The renderer never branches on a reviewer id.

## Channel naming

`okaybox:<area>:<verb>`, for example `okaybox:inbox:get`, `okaybox:reviewers:run`,
`okaybox:drafts:post`.

## Current state

The whole v0.1 surface is defined, wired through the preload and handled in main. A new method
returns `not_implemented` until its handler lands. `inbox.get` answers from the
on-disk cache;
`inbox.onChange` also carries main's own background refreshes, whether one is running, and why the
last one failed. PRs are cached in main's memory and on disk, with the ETag of their last check, so a PR opened before opens without a network call after a restart; diffs are cached on disk.
