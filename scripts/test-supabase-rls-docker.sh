#!/usr/bin/env bash
set -euo pipefail

container_name="${SUPABASE_RLS_CONTAINER_NAME:-family-story-rls-pg}"
postgres_port=54322
postgres_password='local-test-only-password'
jwt_secret='family-story-test-only-jwt-secret-2026-10-15'
# Use Supabase's public GHCR images to avoid ECR pull throttling on shared CI runners.
postgres_image='ghcr.io/supabase/postgres:17.11.0.004'
gotrue_image='ghcr.io/supabase/gotrue:v2.197.0'
storage_image='supabase/storage-api:v1.74.0'
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd -- "$script_dir/.." && pwd)"
container_started=false
source "$script_dir/test-supabase-rls-common.sh"
if [[ "${1:-}" == --list-suites ]]; then list_sql_suites; exit 0; fi

if ! command -v docker >/dev/null 2>&1; then
  echo 'Docker is required for the direct-container Supabase RLS test.' >&2
  exit 127
fi

if ! docker info >/dev/null 2>&1; then
  echo 'Docker is installed but its daemon is unavailable for the Supabase RLS test.' >&2
  exit 1
fi

if docker container inspect "$container_name" >/dev/null 2>&1; then
  echo "Container name '$container_name' is already in use; choose another SUPABASE_RLS_CONTAINER_NAME." >&2
  exit 1
fi

cleanup() {
  if [[ "$container_started" == true ]]; then
    docker rm -f "$container_name" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

docker run --detach \
  --name "$container_name" \
  --publish "${postgres_port}:5432" \
  --env POSTGRES_PASSWORD="$postgres_password" \
  "$postgres_image" >/dev/null
container_started=true

ready=false
for attempt in $(seq 1 60); do
  if docker exec "$container_name" pg_isready -U supabase_admin -d postgres >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done
if [[ "$ready" != true ]]; then
  echo 'The PostgreSQL container did not become ready within 60 seconds.' >&2
  exit 1
fi

# pg_isready can succeed before image init scripts finish creating roles.
role_ready=false
for attempt in $(seq 1 60); do
  if docker exec "$container_name" psql -U supabase_admin -d postgres -Atqc "SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin'" | grep -qx 1; then
    role_ready=true
    break
  fi
  sleep 1
done
if [[ "$role_ready" != true ]]; then
  echo 'supabase_auth_admin was not created within 60 seconds.' >&2
  exit 1
fi

# Image initialization may still restart PostgreSQL after creating the roles.
set_role_password() {
  local role_name="$1"
  for attempt in $(seq 1 30); do
    if docker exec "$container_name" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
      -c "ALTER USER ${role_name} WITH PASSWORD '${postgres_password}'" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "Could not configure ${role_name} within 30 attempts." >&2
  return 1
}
set_role_password supabase_auth_admin

# Wait until the host-published port accepts password auth. Ready checks above
# only prove the in-container socket works; GoTrue dials 127.0.0.1 on the host.
host_ready=false
for attempt in $(seq 1 60); do
  if PGPASSWORD="$postgres_password" psql -h 127.0.0.1 -p "$postgres_port" -U supabase_auth_admin -d postgres -Atqc 'SELECT 1' >/dev/null 2>&1; then
    host_ready=true
    break
  fi
  sleep 1
done
if [[ "$host_ready" != true ]]; then
  echo "Host port 127.0.0.1:${postgres_port} did not accept supabase_auth_admin within 60 seconds." >&2
  exit 1
fi

docker run --rm \
  --add-host=host.docker.internal:host-gateway \
  --env GOTRUE_DB_DRIVER=postgres \
  --env "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:${postgres_password}@host.docker.internal:${postgres_port}/postgres?sslmode=disable" \
  --env "GOTRUE_JWT_SECRET=${jwt_secret}" \
  --env API_EXTERNAL_URL=http://127.0.0.1:9999 \
  --env GOTRUE_SITE_URL=http://127.0.0.1:3000 \
  "$gotrue_image" gotrue migrate

# Use the real pinned Storage schema rather than a hand-written objects mock.
# This runs the migration entrypoint only; no Storage/Metro server is started.
set_role_password supabase_storage_admin
docker run --rm \
  --add-host=host.docker.internal:host-gateway \
  --env "DATABASE_URL=postgres://supabase_storage_admin:${postgres_password}@host.docker.internal:${postgres_port}/postgres?sslmode=disable" \
  --env "AUTH_JWT_SECRET=${jwt_secret}" \
  --env STORAGE_BACKEND=file \
  --env STORAGE_FILE_BACKEND_PATH=/tmp/storage \
  --env DB_SUPER_USER=supabase_storage_admin \
  --entrypoint node \
  "$storage_image" dist/scripts/migrate-call.js

shopt -s nullglob
migrations=("$repo_root"/supabase/migrations/*.sql)
if [[ ${#migrations[@]} -eq 0 ]]; then
  echo 'No Supabase SQL migrations were found.' >&2
  exit 1
fi
for migration in "${migrations[@]}"; do
  echo "Applying $(basename "$migration")"
  docker exec -i "$container_name" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < "$migration"
  # Reapply at its position in history so later migrations retain ownership
  # of any RPC they replace. Never replay 0010 over a newer migration.
  if [[ "${migration##*/}" == 0010_story_insert_lockdown.sql ]]; then
    echo 'Reapplying 0010_story_insert_lockdown.sql to verify idempotency'
    docker exec -i "$container_name" psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < "$migration"
    docker exec -i "$container_name" psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
      < "$repo_root/supabase/tests/migration-0010-idempotent.sql"
  fi
done

docker exec -i "$container_name" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < "$repo_root/supabase/seed.sql"
docker cp "$repo_root/supabase/tests" "$container_name:/tmp/family-story-rls-tests"
# Every current suite, including new migration checks, is discovered at run time.
while IFS= read -r suite; do
  docker exec "$container_name" psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
    -f "/tmp/family-story-rls-tests/${suite##*/}"
  printf '%s: PASS\n' "${suite##*/}"
done < <(list_sql_suites)

"$repo_root/scripts/test-reader-invitations-parallel.sh" "$container_name"

docker exec "$container_name" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
  -c "SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') ORDER BY relname"

rls_flags="$(docker exec "$container_name" psql -U supabase_admin -d postgres -A -t -v ON_ERROR_STOP=1 \
  -c "SELECT CASE WHEN count(*) > 0 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity) THEN 'ok' ELSE 'failed' END FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')")"
if [[ "$rls_flags" != 'ok' ]]; then
  echo 'At least one public table is missing enabled or forced RLS.' >&2
  exit 1
fi

echo 'Supabase RLS checks passed; all public tables have RLS enabled and forced.'
