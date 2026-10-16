#!/usr/bin/env bash
set -euo pipefail

# Uses the Management API because a database password may be unavailable.
project_ref="${SUPABASE_PROJECT_REF:-rpnvfmdaceodbcvysdra}"
access_token="${SUPABASE_ACCESS_TOKEN:-}"
timestamp="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"

fail() {
  printf 'rls-check failed timestamp=%s\n' "$timestamp"
  exit 1
}

if [[ -z "$access_token" || ! "$project_ref" =~ ^[a-z0-9]+$ ]] || ! command -v curl >/dev/null 2>&1 || ! command -v jq >/dev/null 2>&1; then
  fail
fi

sql="SELECT c.relname AS table_name,
       c.relrowsecurity,
       c.relforcerowsecurity
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
ORDER BY c.relname;"
payload="$(jq -cn --arg query "$sql" '{query: $query, read_only: true}' 2>/dev/null)" || fail

response="$(printf 'Authorization: Bearer %s\n' "$access_token" | curl --silent --show-error --fail --request POST \
  --url "https://api.supabase.com/v1/projects/${project_ref}/database/query" \
  --header @- \
  --header 'Content-Type: application/json' \
  --data-binary "$payload" 2>/dev/null)" || fail

rows="$(jq -ce '
  def query_rows:
    if type == "array" then .
    elif type == "object" and (.rows | type) == "array" then .rows
    elif type == "object" and (.result | type) == "array" then .result
    elif type == "object" and (.data | type) == "array" then .data
    else error("unexpected query response")
    end;
  query_rows | map({
    table_name: (if has("table_name") then .table_name elif has("relname") then .relname else .name end),
    relrowsecurity: (if has("relrowsecurity") then .relrowsecurity else .rls_enabled end | tostring),
    relforcerowsecurity: (if has("relforcerowsecurity") then .relforcerowsecurity else .rls_forced end | tostring)
  })
' <<<"$response" 2>/dev/null)" || fail

jq -r --arg timestamp "$timestamp" '
  .[] | [
    .table_name,
    ("relrowsecurity=" + .relrowsecurity),
    ("relforcerowsecurity=" + .relforcerowsecurity),
    (if (.relrowsecurity == "true" or .relrowsecurity == "t")
      and (.relforcerowsecurity == "true" or .relforcerowsecurity == "t")
      then "ok" else "failed" end),
    ("timestamp=" + $timestamp)
  ] | join(" ")
' <<<"$rows" 2>/dev/null || fail

status="$(jq -r --argjson expected '["bookshelf_members", "bookshelves", "recordings", "stories", "story_bookshelves"]' '
  if type != "array" or length != 5 then false
  else
    (map(.table_name) | sort) == ($expected | sort)
    and all(.[]; (.relrowsecurity == "true" or .relrowsecurity == "t")
      and (.relforcerowsecurity == "true" or .relforcerowsecurity == "t"))
  end
' <<<"$rows" 2>/dev/null)" || fail

if [[ "$status" == true ]]; then
  printf 'rls-check ok timestamp=%s\n' "$timestamp"
else
  printf 'rls-check failed timestamp=%s\n' "$timestamp"
  exit 1
fi
