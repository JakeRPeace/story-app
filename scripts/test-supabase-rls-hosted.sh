#!/usr/bin/env bash
set -euo pipefail

# Uses the Management API because a database password may be unavailable.
project_ref="${SUPABASE_PROJECT_REF:-}"
access_token="${SUPABASE_ACCESS_TOKEN:-}"
timestamp="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "$script_dir/test-supabase-rls-common.sh"
mode="${1:---read-only}"
case "$mode" in
  --list-suites) list_sql_suites; exit 0 ;;
  --read-only|--run-synthetic-suites) ;;
  *) echo 'Usage: test-supabase-rls-hosted.sh [--read-only|--run-synthetic-suites|--list-suites]' >&2; exit 2 ;;
esac

if [[ -z "$project_ref" ]]; then
  echo 'Set SUPABASE_PROJECT_REF in the environment to the hosted project ref.' >&2
  exit 2
fi

rls_sql="SELECT c.relname AS table_name,
       c.relrowsecurity,
       c.relforcerowsecurity,
       count(*) OVER () AS public_table_count
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
ORDER BY c.relname;"

helpers_sql="SELECT n.nspname AS schema_name,
       p.proname AS function_name,
       p.prosecdef,
       r.rolbypassrls AS owner_bypasses_rls,
       COALESCE(EXISTS (
         SELECT 1
         FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS setting(value)
         WHERE setting.value = 'search_path=' || chr(34) || chr(34)
            OR setting.value = 'search_path=' || chr(39) || chr(39)
       ), false) AS empty_search_path
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
JOIN pg_roles AS r ON r.oid = p.proowner
WHERE n.nspname = 'private'
  AND p.proname IN ('is_current_user_bookshelf_member', 'can_current_user_access_story',
    'is_current_user_bookshelf_reader', 'can_read_story_media', 'can_write_story_media',
    'can_publish_story_upload', 'lock_story_upload_reservation',
    'cleanup_expired_story_uploads', 'enqueue_expired_story_uploads', 'finish_story_deletion',
    'can_current_user_record_to_bookshelf', 'can_current_user_read_reader_profile',
    'audit_story_deletion_queue')
  AND p.prokind = 'f'
ORDER BY p.proname;"

bucket_sql="SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'story-media';"

grants_sql="WITH required_tables(table_name) AS (
  VALUES ('bookshelf_members'), ('bookshelves'), ('recordings'), ('stories'), ('story_bookshelves'), ('story_uploads'), ('story_deletions')
),
table_privileges(privilege_name) AS (
  VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')
  UNION ALL
  SELECT 'MAINTAIN' WHERE current_setting('server_version_num')::integer >= 170000
)
SELECT NOT EXISTS (
         SELECT 1
         FROM information_schema.role_table_grants AS g
         WHERE g.grantee = 'anon'
           AND g.table_schema = 'public'
           AND g.table_name IN (SELECT table_name FROM required_tables)
       ) AS no_anon_role_table_grants,
       NOT EXISTS (
         SELECT 1
         FROM required_tables AS t
         CROSS JOIN table_privileges AS p
         WHERE to_regclass(format('%I.%I', 'public', t.table_name)) IS NOT NULL
           AND has_table_privilege('anon', format('%I.%I', 'public', t.table_name), p.privilege_name)
       ) AS no_anon_table_privileges,
       NOT EXISTS (
         SELECT 1
         FROM required_tables AS t
         WHERE t.table_name NOT IN ('recordings', 'story_deletions') -- both tables are deny-all by design
           AND NOT EXISTS (
           SELECT 1
           FROM pg_policies AS p
           WHERE p.schemaname = 'public'
             AND p.tablename = t.table_name
         )
       ) AS client_tables_have_policies,
       has_column_privilege('authenticated', 'public.stories', 'title', 'UPDATE')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'author', 'UPDATE')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'created_by', 'UPDATE')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'id', 'UPDATE')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'story_type', 'UPDATE')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'prompt', 'UPDATE')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'book_title', 'UPDATE')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'created_at', 'UPDATE')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'media_paths', 'UPDATE')
         AND NOT has_column_privilege('anon', 'public.stories', 'title', 'UPDATE')
         AS authenticated_can_update_only_story_title,
       NOT has_table_privilege('authenticated', 'public.stories', 'INSERT')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'id', 'INSERT')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'created_by', 'INSERT')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'story_type', 'INSERT')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'title', 'INSERT')
         AND NOT has_column_privilege('authenticated', 'public.stories', 'media_paths', 'INSERT')
         AND NOT EXISTS (
           SELECT 1 FROM pg_policies AS p
           WHERE p.schemaname = 'public' AND p.tablename = 'stories'
             AND p.cmd IN ('INSERT', 'ALL')
         ) AS authenticated_cannot_insert_stories,
       NOT EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'stories' AND column_name = 'note'
       ) AS stories_note_column_absent,
       NOT has_table_privilege('authenticated', 'public.story_bookshelves', 'INSERT')
         AND NOT has_column_privilege('authenticated', 'public.story_bookshelves', 'story_id', 'INSERT')
         AND NOT has_column_privilege('authenticated', 'public.story_bookshelves', 'bookshelf_id', 'INSERT')
         AND NOT EXISTS (
           SELECT 1 FROM pg_policies AS p
           WHERE p.schemaname = 'public' AND p.tablename = 'story_bookshelves'
             AND p.cmd = 'INSERT'
             AND (p.roles::text[] @> ARRAY['authenticated'] OR p.roles::text[] @> ARRAY['public'])
         ) AS authenticated_cannot_insert_story_links,
       NOT EXISTS (
         SELECT 1
         FROM required_tables AS t
         WHERE to_regclass(format('%I.%I', 'public', t.table_name)) IS NULL
       ) AS all_required_tables_exist;"

can_query=false
if [[ -n "$access_token" && "$project_ref" =~ ^[a-z0-9]+$ ]] \
  && command -v curl >/dev/null 2>&1 \
  && command -v jq >/dev/null 2>&1; then
  can_query=true
fi

query_management_api() {
  local sql="$1"
  local read_only="${2:-true}"
  local payload

  payload="$(jq -cn --arg query "$sql" --argjson read_only "$read_only" '{query: $query, read_only: $read_only}' 2>/dev/null)" || return 1
  printf 'Authorization: Bearer %s\n' "$access_token" | curl --silent --show-error --fail --connect-timeout 10 --max-time 60 --request POST \
    --url "https://api.supabase.com/v1/projects/${project_ref}/database/query" \
    --header @- \
    --header 'Content-Type: application/json' \
    --data-binary "$payload" 2>/dev/null
}

query_rows() {
  jq -ce '
    def query_rows:
      if type == "array" then .
      elif type == "object" and (.rows | type) == "array" then .rows
      elif type == "object" and (.result | type) == "array" then .result
      elif type == "object" and (.data | type) == "array" then .data
      else error("unexpected query response")
      end;
    query_rows
  ' <<<"$1" 2>/dev/null
}

run_sql_suite() {
  local source_path="$1"
  local pass_column="$2"
  local sql response rows status

  sql="$(inline_psql_includes "$source_path")" || return 1
  # Hosted has no seed.sql applied: inline the synthetic seed right after the
  # suite's opening BEGIN; so it rolls back with the suite's transaction.
  if [[ "${source_path##*/}" != migration-*.sql ]]; then
    sql="$(inline_seed_after_begin "$sql")" || return 1
  fi
  sql+=$'\nSELECT true AS '
  sql+="$pass_column"
  sql+=$';\n'
  if ! response="$(query_management_api "$sql" false)" || ! rows="$(query_rows "$response")"; then
    return 1
  fi
  status="$(jq -r --arg column "$pass_column" '
    def is_true:
      if type == "boolean" then .
      elif type == "string" then ascii_downcase == "true" or ascii_downcase == "t"
      else false
      end;
    type == "array" and length == 1 and (.[0][$column] | is_true)
  ' <<<"$rows" 2>/dev/null)" || status="false"
  [[ "$status" == true ]]
}

rls_ok=false
if [[ "$can_query" == true ]]; then
  response=""
  rows=""
  if response="$(query_management_api "$rls_sql")" && rows="$(query_rows "$response")"; then
    normalized_rows="$(jq -ce '
      . | map({
        table_name: (if has("table_name") then .table_name elif has("relname") then .relname else .name end),
        relrowsecurity: (if has("relrowsecurity") then .relrowsecurity else .rls_enabled end | tostring),
        relforcerowsecurity: (if has("relforcerowsecurity") then .relforcerowsecurity else .rls_forced end | tostring),
        public_table_count: .public_table_count
      })
    ' <<<"$rows" 2>/dev/null)" || normalized_rows=""

    if [[ -n "$normalized_rows" ]] && jq -r --arg timestamp "$timestamp" '
      .[] | [
        .table_name,
        ("relrowsecurity=" + .relrowsecurity),
        ("relforcerowsecurity=" + .relforcerowsecurity),
        (if (.relrowsecurity == "true" or .relrowsecurity == "t")
          and (.relforcerowsecurity == "true" or .relforcerowsecurity == "t")
          then "ok" else "failed" end),
        ("timestamp=" + $timestamp)
      ] | join(" ")
    ' <<<"$normalized_rows" 2>/dev/null; then
      status="$(jq -r '
        if type != "array" or length == 0 or (.[0].public_table_count | tonumber) != length then false
        else
          all(.[]; (.relrowsecurity == "true" or .relrowsecurity == "t")
            and (.relforcerowsecurity == "true" or .relforcerowsecurity == "t"))
        end
      ' <<<"$normalized_rows" 2>/dev/null)" || status="false"
      [[ "$status" == true ]] && rls_ok=true
    fi
  fi
fi

helpers_ok=false
if [[ "$can_query" == true ]]; then
  response=""
  rows=""
  if response="$(query_management_api "$helpers_sql")" && rows="$(query_rows "$response")"; then
    status="$(jq -r '
      def is_true: . == true or . == "true" or . == "t";
      if type != "array" or length != 13 then false
      else
        (map(.function_name // .proname) | sort)
          == (["can_current_user_access_story", "is_current_user_bookshelf_member", "is_current_user_bookshelf_reader",
            "can_read_story_media", "can_write_story_media", "can_publish_story_upload",
            "lock_story_upload_reservation", "cleanup_expired_story_uploads",
            "enqueue_expired_story_uploads", "finish_story_deletion",
            "can_current_user_record_to_bookshelf", "can_current_user_read_reader_profile",
            "audit_story_deletion_queue"] | sort)
        and all(.[];
          (.schema_name == "private" or .nspname == "private")
          and ((if has("prosecdef") then .prosecdef else .security_definer end) | is_true)
          and (.owner_bypasses_rls | is_true)
          and ((if has("empty_search_path") then .empty_search_path else .has_empty_search_path end) | is_true)
        )
      end
    ' <<<"$rows" 2>/dev/null)" || status="false"
    [[ "$status" == true ]] && helpers_ok=true
  fi
fi

if [[ "$helpers_ok" == true ]]; then
  printf "rls-helpers ok is_current_user_bookshelf_member=definer,search_path='' can_current_user_access_story=definer,search_path='' timestamp=%s\n" "$timestamp"
else
  printf 'rls-helpers failed timestamp=%s\n' "$timestamp"
fi

grants_ok=false
if [[ "$can_query" == true ]]; then
  response=""
  rows=""
  if response="$(query_management_api "$grants_sql")" && rows="$(query_rows "$response")"; then
    status="$(jq -r '
      def is_true:
        if type == "boolean" then .
        elif type == "string" then ascii_downcase == "true" or ascii_downcase == "t"
        else false
        end;
      if type != "array" or length != 1 then false
      else
        .[0] as $check
        | [
            ($check.no_anon_role_table_grants | is_true),
            ($check.no_anon_table_privileges | is_true),
            ($check.client_tables_have_policies | is_true),
            ($check.authenticated_can_update_only_story_title | is_true),
            ($check.authenticated_cannot_insert_stories | is_true),
            ($check.stories_note_column_absent | is_true),
            ($check.authenticated_cannot_insert_story_links | is_true),
            ($check.all_required_tables_exist | is_true)
          ] | all
      end
    ' <<<"$rows" 2>/dev/null)" || status="false"
    [[ "$status" == true ]] && grants_ok=true
  fi
fi

if [[ "$grants_ok" == true ]]; then
  printf 'rls-grants ok anon_role_table_grants=none anon_table_privileges=none client_tables_have_policies=true authenticated_story_update=title-only story_insert=publish-rpc-only story_note_column=absent story_link_insert=publish-rpc-only timestamp=%s\n' "$timestamp"
else
  printf 'rls-grants failed timestamp=%s\n' "$timestamp"
fi

bucket_ok=false
if [[ "$can_query" == true ]]; then
  response=""
  rows=""
  if response="$(query_management_api "$bucket_sql" true)" && rows="$(query_rows "$response")"; then
    if jq -er --arg timestamp "$timestamp" '
      if type == "array" and length == 1 and .[0].id == "story-media"
        and (.[0].public == false or .[0].public == "false" or .[0].public == "f")
        and (.[0].file_size_limit | tonumber) == 52428800
        and .[0].allowed_mime_types == ["video/mp4"] then
        .[0] | [
          "rls-storage-bucket story-media",
          ("public=" + (.public | tostring)),
          ("file_size_limit=" + (.file_size_limit | tostring)),
          ("allowed_mime_types=" + (.allowed_mime_types | tojson)),
          ("timestamp=" + $timestamp)
        ] | join(" ")
      else error("story-media bucket unavailable")
      end
    ' <<<"$rows" 2>/dev/null; then
      bucket_ok=true
    fi
  fi
fi
if [[ "$bucket_ok" != true ]]; then
  printf 'rls-storage-bucket story-media failed timestamp=%s\n' "$timestamp"
fi

# Read-only mode never sends fixture SQL, grants, DDL, or migration replays.
if [[ "$mode" == --read-only ]]; then
  metadata_ok=false
  if [[ "$can_query" == true ]] && response="$(query_management_api "$(cat "$tests_dir/verification/hosted-metadata.sql")" true)" \
    && rows="$(query_rows "$response")"; then
    # The SQL produces only safe metadata. Still select allowed fields rather
    # than printing an arbitrary response or scheduler command/header text.
    if jq -ce 'if length == 1
      and (.[0].migration_versions | type == "array" and length > 0 and all(.[]; type == "string" and test("^[0-9]+$")))
      and (.[0].cleanup_cron_available | type == "boolean")
      and (.[0].pg_net_installed | type == "boolean")
      and (.[0].cleanup_rpc_count | type == "number")
      and (.[0].private_helper_count | type == "number")
      then .[0] | {
      migration_versions, cleanup_cron_available, cleanup_job_count,
      cleanup_active_15_minute_jobs, cleanup_header_job_count,
      cleanup_sweep_body_job_count, pg_net_installed,
      cleanup_rpc_count, private_helper_count
    } else error("unexpected metadata shape") end' <<<"$rows" 2>/dev/null; then
      metadata_ok=true
    fi
  fi
  printf 'hosted-read-only metadata=%s behavior_suites=NOT_RUN timestamp=%s\n' "$metadata_ok" "$timestamp"
  [[ "$rls_ok" == true && "$helpers_ok" == true && "$grants_ok" == true && "$bucket_ok" == true && "$metadata_ok" == true ]]
  exit
fi

all_suites_ok=true
rls_suite_ok=false
while IFS= read -r suite; do
  if [[ "$can_query" == true ]] && run_sql_suite "$suite" suite_checks_passed; then
    printf '%s: PASS\n' "${suite##*/}"
    if [[ "${suite##*/}" == rls.sql ]]; then
      rls_suite_ok=true
      echo 'storage-rls.sql: PASS (included by rls.sql)'
    fi
  else
    all_suites_ok=false
    printf '%s: FAIL\n' "${suite##*/}" >&2
  fi
done < <(list_sql_suites)

if [[ "$rls_suite_ok" == true ]]; then
  printf 'rls-storage ok bucket=private member_read=allowed nonmember_read=denied nonowner_write=denied anon_read=denied retry=one-story timestamp=%s\n' "$timestamp"
else
  printf 'rls-storage failed timestamp=%s\n' "$timestamp"
fi

if [[ "$rls_ok" == true && "$helpers_ok" == true && "$grants_ok" == true && "$bucket_ok" == true && \
  "$all_suites_ok" == true && "$rls_suite_ok" == true ]]; then
  printf 'rls-check ok timestamp=%s\n' "$timestamp"
else
  printf 'rls-check failed timestamp=%s\n' "$timestamp"
  exit 1
fi
