#!/bin/sh
# Blocks text that names anything on the local deny-list from reaching the repo
# or GitHub. The list lives outside version control, in .git/info/deny-words
# (one case-insensitive phrase per line, # for comments), so the repo never has
# to name what it must not name. No list, nothing to check.
#
# Usage:
#   check-private.sh staged              added lines in the staged diff
#   check-private.sh commits <rev>...    messages and added lines of commits
#                                        (rev-list arguments, e.g. A..B or B --not --remotes)
#   check-private.sh text < file         any text, e.g. a PR title and body
set -eu

list="$(git rev-parse --git-path info/deny-words)"
[ -s "$list" ] || exit 0

patterns="$(mktemp)"
trap 'rm -f "$patterns"' EXIT
grep -v '^[[:space:]]*#' "$list" | sed '/^[[:space:]]*$/d' > "$patterns" || true
[ -s "$patterns" ] || exit 0

mode="${1:-}"
[ $# -gt 0 ] && shift

text() {
  case "$mode" in
    staged)
      git diff --cached -U0 --no-color --no-ext-diff | grep '^+' | grep -v '^+++' || true
      ;;
    commits)
      git log --no-color --format='%B' "$@"
      git log --no-color -p --format= "$@" | grep '^+' | grep -v '^+++' || true
      ;;
    text)
      cat
      ;;
    *)
      echo "check-private.sh: unknown mode '$mode'" >&2
      exit 2
      ;;
  esac
}

hits="$(text "$@" | grep -oiF -f "$patterns" | tr 'A-Z' 'a-z' | sort -u || true)"
if [ -n "$hits" ]; then
  echo "blocked: text names something on the private deny-list ($list):" >&2
  echo "$hits" | sed 's/^/  - /' >&2
  echo "Remove it and describe the idea on its own merits. See \"Private names\" in AGENTS.md." >&2
  exit 1
fi
