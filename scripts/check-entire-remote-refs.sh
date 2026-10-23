#!/usr/bin/env bash
set -euo pipefail

if (( $# > 1 )); then
  printf 'Usage: %s [remote]\n' "${0##*/}" >&2
  exit 2
fi

remote=${1:-origin}

if [[ -n ${ENTIRE_GUARD_TOKEN:-} ]]; then
  auth=$(printf 'x-access-token:%s' "$ENTIRE_GUARD_TOKEN" | base64 | tr -d '\n')
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $auth"
  unset ENTIRE_GUARD_TOKEN auth
fi
export GIT_TERMINAL_PROMPT=0

if ! refs=$(git ls-remote "$remote"); then
  printf 'Could not list refs on the remote; failing closed.\n' >&2
  exit 2
fi

if ! matches=$(printf '%s\n' "$refs" | awk 'NF >= 2 {print $2}' | grep -Ei '(^|/)entire(/|$)'); then
  matches=
fi

if [[ -z $matches ]]; then
  printf 'No Entire refs on the remote.\n'
  exit 0
fi

printf 'Found Entire refs on the remote:\n'
printf '%s\n' "$matches"
printf 'Delete them only with the repo owner\x27s approval; see AGENTS.md.\n' >&2
exit 1
