# Guardrails

The checks that let agent-written code merge without a line-by-line review. Each guardrail is a
tool, not a convention: when the check passes, the rule holds. The rules come from
[AGENTS.md](../../AGENTS.md) and the [architecture](../internals/01_architecture.md).

| Command          | What it runs                                                             |
| ---------------- | ------------------------------------------------------------------------ |
| `pnpm typecheck` | `tsc` in every package, then the root `tsconfig.json` (scripts, hooks)   |
| `pnpm lint`      | oxlint with warnings as errors, Stylelint, then the inline-disable check |
| `pnpm fmt:check` | Prettier                                                                 |
| `pnpm test`      | Vitest across apps, packages and `scripts/`                              |
| `pnpm crap`      | Vitest with coverage, then the CRAP check                                |
| `pnpm knip`      | Unused files, exports and dependencies                                   |
| `pnpm dupes`     | Duplicate code                                                           |

## Lint

Config is `.oxlintrc.json`. `pnpm lint` runs with `--deny-warnings`, so warnings fail too.

| Check                   | What it stops                                                                                                                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Correctness             | oxlint's `correctness` category as errors, `suspicious` as warnings (which fail)                                                                                                                                                  |
| TypeScript              | `any`, non-null assertions (`x!`), `as` casts of object literals, value imports used only as types                                                                                                                                |
| Size caps               | Complexity above 10, or above 5 in renderer views (`apps/web/src/**/*.tsx`); nesting deeper than 3; more than 3 parameters; files over 250 lines (tests excepted)                                                                 |
| Deep imports            | `@okaybox/*/src/**` anywhere: use a package's entry point                                                                                                                                                                         |
| Packages import no app  | `@okaybox/desktop`, `@okaybox/web` or `apps/**` from any package                                                                                                                                                                  |
| Renderer has no Node    | In `apps/web/src`: Node built-ins (`node:*` or bare, like `fs`), `electron`, `@okaybox/source-control-github` and `@okaybox/reviewer-*`. The renderer goes through the bridge in `packages/contracts`, and never names a reviewer |
| Contracts stay portable | In `packages/contracts`: Node built-ins and `electron`, since the renderer imports it                                                                                                                                             |
| Shared is pure          | In `packages/shared`: Node built-ins, `electron`, `react` and `react-dom`                                                                                                                                                         |
| Inline config           | `oxlint-disable` and `eslint-disable` comments in source files (`scripts/guardrails/no-lint-disable.sh`). oxlint can't ignore them itself, so an exception has to be a change to `.oxlintrc.json`                                 |

When an override sets `no-restricted-imports`, it replaces the rule for those files rather than
adding to it. Each override therefore repeats the patterns that still apply.

## Stylesheets

`pnpm lint` also runs `pnpm stylelint` (config in `stylelint.config.mjs`) over every `.css` file.
Colours, `font`, `font-size`, `border-radius`, `box-shadow`, margins, paddings and gaps must come
from a token (`var(--…)`) or a keyword such as `0`, `auto` or `transparent`. Raw values, including
`rgb()`, `calc()` and other functions, are allowed only in `apps/web/src/tokens.css`. Shorthands are
checked by their parts, so `border: 1px solid #333` fails on its colour. `stylelint-disable`
comments are ignored, so an exception has to be a change to the config. Why: see
[UI](../internals/07_ui.md).

The screens styled before the tokens are listed in the config as `BEFORE_TOKENS` and skipped. Each
leaves the list when it moves onto the shared components; nothing new is added to it.

## CRAP score

CRAP = complexity² × (1 − coverage)³ + complexity, per function. Inline callbacks are scored on
their own, and a function's coverage counts only its own statements. Complexity counts the same
branches as the lint `complexity` rule, so both checks agree. `pnpm crap` runs Vitest with v8
coverage, then [`scripts/guardrails/crap.ts`](../../scripts/guardrails/crap.ts) parses each source
file with oxc-parser and fails on any function above its threshold:

| Files  | Threshold | Effect                                                                                                      |
| ------ | --------- | ----------------------------------------------------------------------------------------------------------- |
| `.ts`  | 15        | Untested functions pass up to complexity 3. At complexity 10, about two thirds of the lines must be covered |
| `.tsx` | 30        | Untested views pass up to complexity 5, the lint cap for renderer views                                     |

Simple code can stay untested; complex code can't. CI runs `pnpm crap` in place of `pnpm test`.
The script uses oxc-parser because TypeScript 7 has no JavaScript compiler API.

## Hooks

Git hooks are in `lefthook.yml` and install with `pnpm install`:

| Hook       | Runs                                                                                                                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pre-commit | The private deny-list check; gitleaks on staged files (see [Secrets](#secrets)); Prettier on staged files (fixes are re-staged); `pnpm lint` (with Stylelint) and `pnpm typecheck`                   |
| commit-msg | [`scripts/guardrails/commit-message.ts`](../../scripts/guardrails/commit-message.ts): a first line of at most 72 characters, no `feat:` or `fix(ui):` style prefix, and a blank line before any body |
| pre-push   | The ref and branch-count guard and the deny-list check on pushed commits; `pnpm crap`; `pnpm dupes`                                                                                                  |

Claude Code hooks (`.claude/settings.json`) keep agents on the same rails:

- **Skip block:** a Bash call that would skip git hooks is refused: the no-verify flag (quoted or
  not, or shortened as git allows) on any git subcommand, `git commit -n`, `LEFTHOOK=0` or
  `LEFTHOOK=false`, `LEFTHOOK_EXCLUDE`, `lefthook uninstall`, or pointing `core.hooksPath`
  elsewhere (with `git config`, `git -c`, `git --config-env` or `GIT_CONFIG_KEY_<n>`). It reads the
  command as Bash does, including `bash -c`, `eval` and heredocs fed to a shell. This blocks the
  common ways, not every way (a `lefthook-local.yml`, for one, is not covered); CI is the real
  gate. The parsing lives in [`scripts/guardrails/hook-skips.ts`](../../scripts/guardrails/hook-skips.ts),
  with tests.
- **Lint on edit:** every edited source file is linted with oxlint, and problems go straight back
  to the agent.

Hooks catch problems early; CI is the gate. It repeats formatting, typecheck, lint, the CRAP check,
knip, the duplicate check and the build on Linux and macOS, so code that skipped a hook can't
merge. A `secrets` job scans the tested branch's whole history with gitleaks. On pull requests that
change `apps/`, `packages/`, `scripts/bench/` or the lockfile, a `perf` job runs the
`packages/shared` benchmark against the base branch and fails at 10% slower, then reports the app
benchmark without failing (see [performance](../internals/06_performance.md#the-ci-gate)). Commit messages are checked only
by the local hook. PRs are squash-merged with their title as the commit message, so titles follow
the same style.

## Unused code

`pnpm knip` (config in `knip.json`) fails on unused files, exports and dependencies. Add a
dependency, including a workspace package, in the same change that first imports it.

## Duplicate code

`pnpm dupes` runs jscpd (config in `.jscpd.json`) over `apps`, `packages`, `scripts` and
`.claude/hooks`. It fails on any block of 5 or more lines and 50 or more tokens that appears twice.
Test files are left out, since repeated test setup is fine. Runs on pre-push and in CI.

## Secrets

gitleaks stops passwords, API keys and tokens from being committed. The pre-commit hook scans
staged changes when gitleaks is installed (a standalone binary, not an npm package: see
[installing](https://github.com/gitleaks/gitleaks#installing)); without it the hook prints a warning
and lets the commit through. The `secrets` CI job always runs: it downloads a pinned,
checksum-checked gitleaks and scans every commit of the tested branch (`HEAD`'s history, never other
branches), so a secret added and later deleted still fails. A secret that reached a pushed commit
must be rotated, not just removed.

A false positive, such as a public OAuth client ID, gets an allowlist in
[`.gitleaks.toml`](../../.gitleaks.toml) scoped to one rule, one file and one line pattern. Don't
use `.gitleaksignore`: its fingerprints name a commit, so a squash merge brings the finding back.

## Protected paths

The `protected-paths` CI job lists the changed files a person should read before merging. The
patterns are in `.github/protected-paths`. The job only writes the list to the run summary and
never fails. The groups:

- **Guardrails:** CI, git and Claude Code hooks, `scripts/guardrails/`, the speed gate in
  `scripts/bench/`, `AGENTS.md`, and the config
  of every check (oxlint, Stylelint, Vitest, tsconfigs, Prettier, jscpd, knip, gitleaks,
  `pnpm-workspace.yaml`).
  Weaken one and a check passes that should fail.
- **The process boundary:** `packages/contracts`, the preload, IPC handlers and the window setup
  (`contextIsolation`, `sandbox`). This is what the renderer can ask main to do.
- **GitHub:** `packages/source-control-github` holds the token and posts reviews.
- **Reviewers:** `packages/reviewer-*` start CLI processes, which must stay read-only in a separate
  checkout.
- **Packaging:** what ships to users (`apps/desktop/package.json`, tsdown and electron-builder
  config).

## When a check fails

Change the code to satisfy the check. Typical fixes:

- **Complexity:** split the function, or move the branching into a pure function in
  `packages/shared` that returns a value.
- **Raw CSS value:** use the token for it in `apps/web/src/tokens.css`. If none fits, add one there
  (a semantic role, not a one-off), or use a shared component from `apps/web/src/ui` instead.
- **Restricted import:** go through the layer that may make the call. The renderer that needs data
  asks main through a method in `packages/contracts`.
- **Parameters:** pass one object instead of a long list.
- **CRAP:** test the function, or split it so each part is simpler.
- **Duplicate code:** move the shared part into one function both copies may import.
- **Unused code:** delete it, or add it in the change that first uses it.
- **Secrets:** take the value out of the code and read it from the environment or the OS keychain.
  A real secret that was committed must be rotated.

Guardrail config changes only on purpose, in its own commit, and gets a person's review.
