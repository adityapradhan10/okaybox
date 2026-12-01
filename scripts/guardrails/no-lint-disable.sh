#!/bin/sh
# Fails when a tracked source file turns lint off with an inline comment (oxlint-disable,
# eslint-disable). oxlint can't ignore those comments itself, so this check does: an exception
# has to be a change to .oxlintrc.json, which a person reviews. See docs/operations/03_guardrails.md.
set -eu
if git grep -nE '(oxlint|eslint)-disable' -- '*.ts' '*.tsx' '*.js' '*.mjs' '*.cjs'; then
  echo "Inline lint-disable comments are not allowed. Fix the code, or ask for a config change." >&2
  exit 1
fi
