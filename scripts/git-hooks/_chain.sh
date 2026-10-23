#!/bin/sh
# Chain to the clone's hook. The recursion guard skips a common hooks directory
# that resolves to this wrapper directory and skips identical hook/wrapper
# files, including copies, hard links, and symlinks. Worktrees use their shared
# common Git directory, so their hooks are found there as well.

skip_chain() {
  [ -t 0 ] || cat >/dev/null
  if [ "$hook_name" = fsmonitor-watchman ]; then
    exit 1
  fi
  exit 0
}

if [ "$#" -lt 1 ]; then
  printf 'Usage: %s <hook-name> [args...]\n' "${0##*/}" >&2
  exit 2
fi

hook_name=$1
shift
case "$hook_name" in
  ''|*[!a-z0-9-]*)
    printf 'Usage: %s <hook-name> [args...]\n' "${0##*/}" >&2
    exit 2
    ;;
esac

if common_dir=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null); then
  :
elif common_dir=$(git rev-parse --git-common-dir 2>/dev/null); then
  :
else
  skip_chain
fi

hook="$common_dir/hooks/$hook_name"
self="$(dirname -- "$0")/$hook_name"
if [ ! -f "$hook" ] || [ ! -x "$hook" ]; then
  skip_chain
fi

hook_dir=$(CDPATH='' cd -P -- "$(dirname -- "$hook")" 2>/dev/null && pwd -P)
wrapper_dir=$(CDPATH='' cd -P -- "$(dirname -- "$0")" 2>/dev/null && pwd -P)
if [ -n "$hook_dir" ] && [ "$hook_dir" = "$wrapper_dir" ]; then
  skip_chain
fi

if cmp -s -- "$hook" "$self"; then
  skip_chain
fi

exec "$hook" "$@"
