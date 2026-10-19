#!/usr/bin/env bash
# Shared by verification runners; sourcing this file performs no queries.
rls_script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
tests_dir="$rls_script_dir/../supabase/tests"
seed_path="$rls_script_dir/../supabase/seed.sql"

# Discover every top-level suite, including migration assertions. Storage runs
# inside rls.sql's transaction and must not be run a second time on its own.
list_sql_suites() {
  local path
  for path in "$tests_dir"/*.sql; do
    [[ -f "$path" && "${path##*/}" != storage-rls.sql ]] || continue
    printf '%s\n' "$path"
  done
}
# Expand psql's relative \ir directives for the Management API. This runs the
# same rls.sql include of storage-rls.sql as the local suite; storage-rls.sql
# chooses the correct ON CONFLICT target for either Storage objects index shape.
# Drop ON_ERROR_STOP, which is a psql setting rather than SQL; the Management
# API rejects a suite request when its SQL fails.
inline_psql_includes() {
  local source_path="$1"
  local line include_path
  while IFS= read -r line || [[ -n "$line" ]]; do
    case "$line" in
      '\set ON_ERROR_STOP on')
        continue
        ;;
      '\ir '*)
        include_path="${line#* }"
        inline_psql_includes "$(dirname -- "$source_path")/$include_path" || return 1
        ;;
      '\'*)
        echo 'Unsupported psql directive in hosted suite.' >&2
        return 1
        ;;
      *)
        printf '%s\n' "$line"
        ;;
    esac
  done < "$source_path"
}


# Insert seed.sql after the first top-level "BEGIN;" line of a suite.
inline_seed_after_begin() {
  local suite_sql="$1"
  [[ -r "$seed_path" ]] || { echo 'supabase/seed.sql is missing.' >&2; return 1; }
  awk -v seed_path="$seed_path" '
    !done && $0 ~ /^[[:space:]]*BEGIN;[[:space:]]*$/ {
      print
      while ((getline line < seed_path) > 0) print line
      close(seed_path)
      done = 1
      next
    }
    /^[[:space:]]*ROLLBACK;[[:space:]]*$/ { rolled_back = 1 }
    { print }
    END { if (!done || !rolled_back) exit 3 }
  ' <<<"$suite_sql" || { echo 'Suite must include BEGIN; and ROLLBACK; for synthetic fixtures.' >&2; return 1; }
}
