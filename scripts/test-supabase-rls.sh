#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "$script_dir/test-supabase-rls-common.sh"
if [[ "${1:-}" == --list-suites ]]; then list_sql_suites; exit 0; fi

for command_name in docker supabase psql; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "$command_name is required for the local Supabase RLS test." >&2
    exit 127
  fi
done

if ! docker info >/dev/null 2>&1; then
  echo "Docker must be running. Start Docker before the local Supabase stack." >&2
  exit 1
fi

if ! supabase status >/dev/null 2>&1; then
  echo "The local Supabase stack must be running. Run 'supabase start' and 'supabase db reset' first." >&2
  exit 1
fi

database_url="${SUPABASE_TEST_DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

while IFS= read -r suite; do
  psql -X "$database_url" -v ON_ERROR_STOP=1 -f "$suite"
  printf '%s: PASS\n' "${suite##*/}"
done < <(list_sql_suites)
