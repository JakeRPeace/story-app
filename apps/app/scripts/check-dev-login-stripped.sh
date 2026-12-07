#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
local_output_dir=$(mktemp -d /tmp/dev-login-local-export.XXXXXX)
prod_output_dir=''
trap 'rm -rf "$local_output_dir" "${prod_output_dir:-}"' EXIT
prod_output_dir=$(mktemp -d /tmp/dev-login-prod-export.XXXXXX)

# SDK 58 production bundles no longer embed source-path substrings like
# `components/dev/` or `dev-identities`. Grep stable runtime markers instead.
patterns=(
  'familystory-dev-login-sentinel'
  'Sign in as demo'
)

# Positive control: production web export with local auth (same path Playwright uses).
# Avoid `expo export --dev` — SDK 58 empty chunk hashes collide for same-basename routes.
# NODE_ENV=production would reject local providers. development is the opt-in that
# still allows this intentional debug-login export.
env -u EAS_BUILD_DISTRIBUTION \
  EAS_BUILD_PROFILE=development \
  EXPO_NO_DOTENV=1 \
  EXPO_PUBLIC_AUTH_PROVIDER=local \
  EXPO_PUBLIC_STORY_REPOSITORY=local \
  EXPO_PUBLIC_SUPABASE_URL='http://127.0.0.1:4394' \
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_qa_synthetic' \
  EXPO_PUBLIC_AUTH_LINK_HOST='auth.qa.example.com' \
  EXPO_PUBLIC_AUTH_REDIRECT_URL='https://auth.qa.example.com/auth/callback' \
  EXPO_PUBLIC_MUX_UPLOAD=off \
  EXPO_PUBLIC_READERS=on \
  npx expo export -p web --output-dir "$local_output_dir"

failed=0
for pattern in "${patterns[@]}"; do
  if grep -rqF --include='*.js' -- "$pattern" "$local_output_dir"; then
    echo "local control: found $pattern"
  else
    status=$?
    if [[ "$status" -ne 1 ]]; then
      exit 2
    fi
    echo "local control: MISSING $pattern"
    failed=1
  fi
done
if [[ "$failed" -ne 0 ]]; then
  exit 1
fi

# Negative control: an unset auth provider counts as Supabase and must strip local demo login.
# The panel is gated only by EXPO_PUBLIC_AUTH_PROVIDER=local (optional-dev-login.ts).
# Keep that comparison inline at module load so Metro can dead-code-eliminate the panel from this export.
env -u EXPO_PUBLIC_AUTH_PROVIDER -u EAS_BUILD_PROFILE -u EAS_BUILD_DISTRIBUTION \
  EXPO_NO_DOTENV=1 \
  EXPO_PUBLIC_STORY_REPOSITORY=supabase \
  EXPO_PUBLIC_SUPABASE_URL='http://127.0.0.1:4394' \
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_qa_synthetic' \
  EXPO_PUBLIC_AUTH_LINK_HOST='auth.qa.example.com' \
  EXPO_PUBLIC_AUTH_REDIRECT_URL='https://auth.qa.example.com/auth/callback' \
  EXPO_PUBLIC_MUX_UPLOAD=off \
  EXPO_PUBLIC_READERS=on \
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
