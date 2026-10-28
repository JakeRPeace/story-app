#!/usr/bin/env bash
set -euo pipefail

if (( $# > 1 )); then
  printf 'Usage: %s [remote]\n' "${0##*/}" >&2
  exit 2
fi

remote=${1:-origin}

if ! stderr_file=$(mktemp "${TMPDIR:-/tmp}/check-entire-remote-refs.XXXXXX" 2>/dev/null); then
  printf 'Could not list refs on the remote; failing closed.\n' >&2
  exit 2
fi
trap 'rm -f "$stderr_file"' EXIT
trap 'exit 2' HUP INT TERM

report_safe_git_diagnostic() {
  local first_line
  if IFS= read -r first_line <"$stderr_file"; then
    case "$first_line" in
      'fatal: unable to access '*)
        printf 'fatal: unable to access remote (details redacted).\n' >&2
        ;;
    esac
  fi
}

if [[ -n ${ENTIRE_GUARD_TOKEN:-} ]]; then
  auth=$(printf 'x-access-token:%s' "$ENTIRE_GUARD_TOKEN" | base64 | tr -d '\n')
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $auth"
  unset ENTIRE_GUARD_TOKEN auth
fi
export GIT_TERMINAL_PROMPT=0

if refs=$(git ls-remote "$remote" 2>"$stderr_file"); then
  :
else
  printf 'Could not list refs on the remote; failing closed.\n' >&2
  report_safe_git_diagnostic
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
