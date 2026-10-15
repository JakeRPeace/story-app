#!/usr/bin/env bash
set -euo pipefail

if ! command -v psql >/dev/null 2>&1; then
  echo "psql is required. Start the local Supabase stack, then install/use PostgreSQL client tools." >&2
  exit 127
fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
database_url="${SUPABASE_TEST_DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

exec psql "$database_url" -v ON_ERROR_STOP=1 -f "$script_dir/../supabase/tests/rls.sql"
