#!/bin/sh
# pre-push guard, run by lefthook. Git passes one line per ref being pushed:
#   <local ref> <local sha> <remote ref> <remote sha>
# Blocks:
# - any ref outside refs/heads and refs/tags. Tools keep local-only refs in
#   this repo (checkpoints, notes) that must never reach the remote. This is
#   what `git push --mirror` or a refs/* refspec would send.
# - more than one branch in a single push, which is what `git push --all` does.
# - commits whose messages or added lines name anything on the private
#   deny-list (see .lefthook/lib/check-private.sh).
# See "Git" in AGENTS.md.
set -eu

zero=0000000000000000000000000000000000000000
branches=0
blocked=""
ranges=""

while read -r _local_ref local_sha remote_ref remote_sha; do
  [ -z "${remote_ref:-}" ] && continue
  case "$remote_ref" in
    refs/heads/*) branches=$((branches + 1)) ;;
    refs/tags/*) ;;
    *) blocked="$blocked $remote_ref" ;;
  esac
  [ "$local_sha" = "$zero" ] && continue # deleting a remote ref
  if [ "$remote_sha" = "$zero" ]; then
    ranges="$ranges $local_sha"
  else
    ranges="$ranges $remote_sha..$local_sha"
  fi
done

if [ -n "$blocked" ]; then
  echo "push blocked: refs outside refs/heads and refs/tags:$blocked" >&2
  echo "Don't use --mirror or refs/* refspecs. Push one branch: git push origin <branch>" >&2
  exit 1
fi

if [ "$branches" -gt 1 ]; then
  echo "push blocked: $branches branches in one push." >&2
  echo "Don't use --all. Push one branch at a time: git push origin <branch>" >&2
  exit 1
fi

if [ -n "$ranges" ]; then
  # shellcheck disable=SC2086
  sh .lefthook/lib/check-private.sh commits $ranges --not --remotes
fi
