# Release

[Principle 6](../product/02_principles.md#6-visible-momentum): a release every week. Dates are in
the [PRD](../product/01_prd.md#week-by-week-plan).

## Cadence

- Weekly releases from the private alpha (week 8) onwards, from `main`, even when the change list is
  small.
- Versioning: `0.MINOR.PATCH` until 1.0. v0.1.0 is the public launch; weekly releases bump the
  patch until v0.2.
- After launch, the top fixes ship as v0.1.1 within 3 days.

## Install

v0.1 must install in one command on macOS and Linux, tested on a clean machine. The release
workflow will build:

- **macOS:** dmg for arm64 and x64
- **Linux:** AppImage and deb for x64

The one-command install (an install script, a Homebrew cask, or both) is decided by week 8.

## Checklist (planned)

1. `main` is green in CI.
2. Run the app benchmark (`pnpm build && pnpm bench:app`) on the reference machine and update the
   table in the README. A number over its budget blocks the release. See
   [performance](../internals/06_performance.md).
3. Check both reviewer CLIs at their latest versions still return findings.
4. Bump the version in `apps/desktop/package.json`.
5. Tag `vX.Y.Z` and push. The release workflow builds the installers and drafts a GitHub release.
6. Install from the draft release on a clean machine.
7. Write the release notes: what changed for reviewers, in plain words, with the PRs linked.
8. Publish.

## Signing

macOS builds need a Developer ID certificate and notarization before public distribution. Until
that is set up, alpha builds are unsigned and the notes say how to open them. Signing is required
for the public launch.
