#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
output_dir=$(mktemp -d /tmp/dev-login-export.XXXXXX)
trap 'rm -rf "$output_dir"' EXIT

npx expo export -p web --output-dir "$output_dir"

if grep -r --include='*.js' -E 'Continue as test user|dev-login-reader|dev-login-parent|dev-login-panel' "$output_dir"; then
  echo 'Dev login code found in production JavaScript.' >&2
  exit 1
else
  status=$?
  if [[ "$status" -ne 1 ]]; then
    exit "$status"
  fi
fi

echo 'OK'
