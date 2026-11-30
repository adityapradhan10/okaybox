# Development

## Prerequisites

- Node 24+ (`.nvmrc`)
- pnpm 11+ (`corepack enable` picks up the version in `package.json`)
- macOS or Linux
- For running the app against real data later: a GitHub account (or a signed-in `gh`), and
  `claude` and/or `codex` signed in

## Setup

```sh
pnpm install
```

`pnpm install` also installs the git hooks through [lefthook](https://lefthook.dev)
(`lefthook.yml`). They block pushes of anything but a single branch or tags, and commits or pushes
that name anything on the local private deny-list. They also scan for secrets, format, lint,
typecheck and check commit messages on commit, and run the CRAP and duplicate checks on push. See
[Git](../../AGENTS.md#git), [Private names](../../AGENTS.md#private-names) and
[guardrails](./03_guardrails.md). Install [gitleaks](https://github.com/gitleaks/gitleaks#installing)
for the local secret scan; without it the hook warns and CI still scans.

pnpm only runs install scripts for packages listed under `allowBuilds` in `pnpm-workspace.yaml`.
Electron is one of them, because its install script downloads the binary.

## Run

```sh
pnpm dev                # most machines
pnpm dev --no-sandbox   # Ubuntu 24.04 and later, if Electron's sandbox aborts at launch
```

[`scripts/dev.ts`](../../scripts/dev.ts) starts the renderer's Vite dev server, builds the main
process with tsdown, then launches Electron with `OKAYBOX_DEV_SERVER_URL` set. The renderer
hot-reloads. After changing main or preload code, restart `pnpm dev`. Ctrl+C stops all of it.

- **Port.** The dev server takes port 5733, or the next free one when another checkout's dev run
  holds it, so two checkouts can run at once. Vite refuses a second dev run of the same checkout.
- **Data.** Dev runs store data under `okaybox-dev` in the user config directory, never the real
  install's directory. A second dev run at the same time uses `okaybox-dev-2`, since two apps can't
  share one folder. `pnpm dev` prints the port and the folder before it launches Electron. See
  [storage](../internals/05_storage-and-privacy.md).
- **Sandbox.** Ubuntu 24.04 and later restrict unprivileged user namespaces, which an unpackaged
  Electron's sandbox needs, so it aborts at launch ("SUID sandbox helper … not configured
  correctly"); `pnpm dev` warns before launching when the machine has the restriction.
  `--no-sandbox` is opt-in and dev-only: it turns Chromium's sandbox off for that run, says so on
  launch, and runs a less isolated renderer than users get. It lives only in `scripts/dev.ts`,
  which a packaged build doesn't include, so it can't reach one.
- **Build output.** `pnpm dev` rebuilds `main.cjs` and `preload.cjs` without cleaning
  `apps/desktop/dist`, so the built renderer survives and `pnpm start` still works after a dev run,
  failed or not.

## Check

```sh
pnpm typecheck   # tsc in every package, plus scripts and hooks
pnpm lint        # oxlint, warnings fail
pnpm fmt:check   # prettier
pnpm test        # vitest across apps, packages and scripts
pnpm crap        # tests with coverage, then the CRAP check
pnpm knip        # unused files, exports and dependencies
pnpm dupes       # duplicate code
```

What each check enforces, and what to do when one fails: [guardrails](./03_guardrails.md).

Tests live next to the code as `*.test.ts`. Pure logic in `packages/shared` should have unit tests;
UI behavior is checked by running the app.

## Build

```sh
pnpm build        # renderer (Vite) + main/preload (tsdown), output in apps/desktop/dist
pnpm start        # run the built app
pnpm dist:linux   # AppImage + deb in apps/desktop/release
pnpm dist:mac     # dmg (arm64 + x64), run on macOS
```

## The bridge before features exist

Every bridge method is wired from the renderer to main, and each main handler returns
`not_implemented` until its feature lands. Build UI against `window.okaybox` and handle the error
case; it is the same path real failures take. See [IPC contracts](../internals/02_ipc-contracts.md).

## Repo layout

See [AGENTS.md](../../AGENTS.md#where-code-lives).

## Benchmarks

```sh
pnpm bench                       # packages/shared, this checkout alone
pnpm bench --base ../okaybox-main  # the CI gate: base and head alternate, fails at 10% slower
pnpm build && xvfb-run -a pnpm bench:app   # the app on fixture data (Linux; run directly on macOS)
pnpm bench:app --base ../okaybox-main      # head against base, with ratios. Build both first
```

`--base` takes another checkout of the repo, such as a `git worktree` of `main`. The app run takes
`--launches` (default 10), `--switches` (default 30) and `--no-sandbox` (see Headless Linux). What
each measures, and why: [performance](../internals/06_performance.md#how-we-measure).

## Headless Linux

To check that the app starts on a machine without a display:

```sh
pnpm build
cd apps/desktop && WAYLAND_DISPLAY= xvfb-run -a pnpm start --ozone-platform=x11
```

- **Wayland:** without `WAYLAND_DISPLAY=` and `--ozone-platform=x11`, Electron uses a running
  Wayland desktop and opens a real window.
- **Ubuntu 24.04 and later:** Electron's sandbox aborts at launch (see [Run](#run)). On a throwaway
  machine, run `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`. Otherwise add
  `--no-sandbox` for the check only: it runs a less isolated renderer than users get.
- **Dev mode headless:** `WAYLAND_DISPLAY= XDG_SESSION_TYPE=x11 xvfb-run -a pnpm dev --no-sandbox`.
  `pnpm dev` passes no `--ozone-platform`, so both variables are needed to keep Electron off a
  running Wayland desktop.
