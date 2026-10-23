#!/bin/sh

if [ "$#" -lt 1 ]; then
  printf 'Usage: %s <hook-name> [args...]\n' "${0##*/}" >&2
  exit 2
fi

hook_name=$1
shift
case "$hook_name" in
  ''|*[!a-z-]*)
    printf 'Usage: %s <hook-name> [args...]\n' "${0##*/}" >&2
    exit 2
    ;;
esac

if ! common_dir=$(git rev-parse --git-common-dir 2>/dev/null); then
  exit 0
fi
hook="$common_dir/hooks/$hook_name"
wrapper="$(dirname -- "$0")/$hook_name"
if [ -f "$hook" ] && [ -x "$hook" ] && ! [ "$hook" -ef "$wrapper" ]; then
  exec "$hook" "$@"
fi
exit 0
