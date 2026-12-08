/**
 * Claude Code reviewer. Runs `claude -p` with the findings schema and read-only tools inside a
 * local checkout of the pull request, with the PR's own hooks and MCP servers kept out.
 * First reviewer, week 5 in docs/product/01_prd.md. See docs/internals/03_reviewers.md.
 */
export { CLAUDE_ARGS, createClaudeReviewer, type ClaudeOptions } from "./adapter.ts";
