#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
dev_output_dir=$(mktemp -d /tmp/dev-login-dev-export.XXXXXX)
prod_output_dir=''
trap 'rm -rf "$dev_output_dir" "${prod_output_dir:-}"' EXIT
prod_output_dir=$(mktemp -d /tmp/dev-login-prod-export.XXXXXX)

patterns=(
  'familystory-dev-login-sentinel'
  'components/dev/'
  'dev-identities'
  'Continue as test user'
  'Sign in as demo'
)

npx expo export -p web --dev --output-dir "$dev_output_dir"

failed=0
for pattern in "${patterns[@]}"; do
  if grep -rqF --include='*.js' -- "$pattern" "$dev_output_dir"; then
    echo "dev control: found $pattern"
  else
    status=$?
    if [[ "$status" -ne 1 ]]; then
      exit 2
    fi
    echo "dev control: MISSING $pattern"
    failed=1
  fi
done
if [[ "$failed" -ne 0 ]]; then
  exit 1
fi

npx expo export -p web --output-dir "$prod_output_dir"

failed=0
for pattern in "${patterns[@]}"; do
  if grep -rqF --include='*.js' -- "$pattern" "$prod_output_dir"; then
    echo "prod: FOUND $pattern"
    failed=1
  else
    status=$?
    if [[ "$status" -ne 1 ]]; then
      exit 2
    fi
    echo "prod: absent $pattern"
  fi
done
if [[ "$failed" -ne 0 ]]; then
  exit 1
fi

echo 'OK'
