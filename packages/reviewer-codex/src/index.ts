/**
 * Codex reviewer. Runs `codex exec` with `--sandbox read-only` and `--output-schema` inside a
 * local checkout of the pull request, where the PR's own `.codex` config is ignored.
 * Second reviewer, week 6 in docs/product/01_prd.md. See docs/internals/03_reviewers.md.
 */
export { codexArgs, createCodexReviewer, type CodexOptions } from "./adapter.ts";
