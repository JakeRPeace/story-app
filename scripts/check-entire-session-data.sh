#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'Usage: %s <base> <head>\n' "${0##*/}" >&2
  exit 2
}

[[ $# -eq 2 ]] || usage
base=$1
head=$2

declare -A seen_paths=()
flagged_paths=()

is_entire_session_data() {
  local path=$1
  local rest
  local basename_lower

  basename_lower=$(printf '%s' "${path##*/}" | tr '[:upper:]' '[:lower:]')

  if [[ "$path" == .entire/* ]]; then
    case "$path" in
      .entire/settings.json|.entire/.gitignore)
        return 1
        ;;
    esac
    if [[ "$path" =~ ^\.entire/redactors/[^/]+\.(yaml|yml|json)$ ]]; then
      return 1
    fi
    return 0
  fi

  if [[ "$path" == */.entire/* ]]; then
    return 0
  fi

  case "$basename_lower" in
    full.jsonl|transcript.jsonl)
      return 0
      ;;
  esac

  if [[ "$path" =~ (^|/)[0-9a-f]{2}/[0-9a-f]{10,}/(.*)$ ]] ||
     [[ "$path" =~ (^|/)[0-9A-Za-z]{2}/[0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{26}/(.*)$ ]]; then
    rest=${BASH_REMATCH[2]}
    case "$basename_lower" in
      full.jsonl|transcript.jsonl|prompt.txt|metadata.json|checkpoint.json|context.md|content_hash.txt)
        return 0
        ;;
    esac
    if [[ "$basename_lower" == *.jsonl ]]; then
      return 0
    fi
    if [[ "$rest" =~ (^|/)assets(/|$) ]]; then
      return 0
    fi
  fi

  return 1
}

record_path() {
  local path=$1
  [[ -n "$path" ]] || return 0
  if [[ -z "${seen_paths["$path"]+x}" ]]; then
    seen_paths["$path"]=1
    if is_entire_session_data "$path"; then
      flagged_paths+=("$path")
    fi
  fi
}

while IFS= read -r -d '' path; do
  record_path "$path"
done < <(git -c core.quotePath=false log --format= --name-only -z --no-renames --diff-filter=d "$base..$head" 2>/dev/null)
log_pid=$!
if ! wait "$log_pid"; then
  printf 'Could not collect paths from the commit range.\n' >&2
  exit 2
fi

while IFS= read -r -d '' path; do
  record_path "$path"
done < <(git -c core.quotePath=false diff --name-only -z --no-renames --diff-filter=d "$base...$head" 2>/dev/null)
diff_pid=$!
if ! wait "$diff_pid"; then
  printf 'Could not collect paths from the merge-base diff.\n' >&2
  exit 2
fi

if (( ${#flagged_paths[@]} > 0 )); then
  printf 'Entire session data found in this change:\n' >&2
  for path in "${flagged_paths[@]}"; do
    printf '  %q\n' "$path" >&2
  done
  exit 1
fi

printf 'No Entire session data in this change.\n'
exit 0
