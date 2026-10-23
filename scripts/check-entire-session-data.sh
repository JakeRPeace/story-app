#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'Usage: %s <base-ref> [<head-ref, default HEAD>]\n' "${0##*/}" >&2
  exit 2
}

[[ $# -ge 1 && $# -le 2 ]] || usage
base_ref=$1
head_ref=${2:-HEAD}

is_entire_session_data() {
  local path=$1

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

  if [[ "$path" =~ ^[0-9A-Za-z]{2}/[0-9A-Za-z]{20,}/ ]]; then
    case "${path##*/}" in
      full.jsonl|transcript.jsonl|prompt.txt|metadata.json)
        return 0
        ;;
    esac
  fi

  return 1
}

changed_paths=$(git diff --name-only --no-renames "$base_ref...$head_ref")
found=0
while IFS= read -r path || [[ -n "$path" ]]; do
  [[ -n "$path" ]] || continue
  if is_entire_session_data "$path"; then
    printf 'Entire session data path: %s\n' "$path" >&2
    found=1
  fi
done <<< "$changed_paths"

if [[ $found -ne 0 ]]; then
  exit 1
fi
printf 'No Entire session data in this change.\n'
