#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || -z "$1" ]]; then
  echo 'Usage: test-reader-invitations-parallel.sh CONTAINER_NAME' >&2
  exit 2
fi

container_name="$1"
temp_dir="$(mktemp -d "${TMPDIR:-/tmp}/reader-invitations-parallel.XXXXXX")"
parents=(
  00000000-0000-4000-8000-000000009501
  00000000-0000-4000-8000-000000009502
  00000000-0000-4000-8000-000000009503
  00000000-0000-4000-8000-000000009504
  00000000-0000-4000-8000-000000009505
  00000000-0000-4000-8000-000000009506
  00000000-0000-4000-8000-000000009507
  00000000-0000-4000-8000-000000009508
)
shelves=(
  00000000-0000-4000-8000-000000009511
  00000000-0000-4000-8000-000000009512
  00000000-0000-4000-8000-000000009513
  00000000-0000-4000-8000-000000009514
  00000000-0000-4000-8000-000000009515
  00000000-0000-4000-8000-000000009516
  00000000-0000-4000-8000-000000009517
  00000000-0000-4000-8000-000000009518
)

cleanup_fixtures() {
  docker exec -i "$container_name" psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
DELETE FROM public.reader_invitation_send_events
WHERE created_by IN (
  '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009502',
  '00000000-0000-4000-8000-000000009503', '00000000-0000-4000-8000-000000009504',
  '00000000-0000-4000-8000-000000009505', '00000000-0000-4000-8000-000000009506',
  '00000000-0000-4000-8000-000000009507', '00000000-0000-4000-8000-000000009508'
);
DELETE FROM public.reader_invitations
WHERE created_by IN (
  '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009502',
  '00000000-0000-4000-8000-000000009503', '00000000-0000-4000-8000-000000009504',
  '00000000-0000-4000-8000-000000009505', '00000000-0000-4000-8000-000000009506',
  '00000000-0000-4000-8000-000000009507', '00000000-0000-4000-8000-000000009508'
);
DELETE FROM public.bookshelf_members
WHERE bookshelf_id IN (
  '00000000-0000-4000-8000-000000009511', '00000000-0000-4000-8000-000000009512',
  '00000000-0000-4000-8000-000000009513', '00000000-0000-4000-8000-000000009514',
  '00000000-0000-4000-8000-000000009515', '00000000-0000-4000-8000-000000009516',
  '00000000-0000-4000-8000-000000009517', '00000000-0000-4000-8000-000000009518'
);
DELETE FROM public.bookshelves
WHERE id IN (
  '00000000-0000-4000-8000-000000009511', '00000000-0000-4000-8000-000000009512',
  '00000000-0000-4000-8000-000000009513', '00000000-0000-4000-8000-000000009514',
  '00000000-0000-4000-8000-000000009515', '00000000-0000-4000-8000-000000009516',
  '00000000-0000-4000-8000-000000009517', '00000000-0000-4000-8000-000000009518'
);
DELETE FROM auth.users
WHERE id IN (
  '00000000-0000-4000-8000-000000009501', '00000000-0000-4000-8000-000000009502',
  '00000000-0000-4000-8000-000000009503', '00000000-0000-4000-8000-000000009504',
  '00000000-0000-4000-8000-000000009505', '00000000-0000-4000-8000-000000009506',
  '00000000-0000-4000-8000-000000009507', '00000000-0000-4000-8000-000000009508'
);
COMMIT;
SQL
}

on_exit() {
  cleanup_fixtures >/dev/null 2>&1 || true
  rm -rf -- "$temp_dir"
}
trap on_exit EXIT
cleanup_fixtures

docker exec -i "$container_name" psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000009501', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parallel-parent-a@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent A"}', now(), now()),
  ('00000000-0000-4000-8000-000000009502', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parallel-parent-b@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent B"}', now(), now()),
  ('00000000-0000-4000-8000-000000009503', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parallel-parent-c@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent C"}', now(), now()),
  ('00000000-0000-4000-8000-000000009504', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parallel-parent-d@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent D"}', now(), now()),
  ('00000000-0000-4000-8000-000000009505', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parallel-parent-e@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent E"}', now(), now()),
  ('00000000-0000-4000-8000-000000009506', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parallel-parent-f@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent F"}', now(), now()),
  ('00000000-0000-4000-8000-000000009507', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parallel-parent-g@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent G"}', now(), now()),
  ('00000000-0000-4000-8000-000000009508', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parallel-parent-h@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent H"}', now(), now());
INSERT INTO public.bookshelves (id, owner_id, child_name)
VALUES
  ('00000000-0000-4000-8000-000000009511', '00000000-0000-4000-8000-000000009501', 'Synthetic Child A'),
  ('00000000-0000-4000-8000-000000009512', '00000000-0000-4000-8000-000000009502', 'Synthetic Child B'),
  ('00000000-0000-4000-8000-000000009513', '00000000-0000-4000-8000-000000009503', 'Synthetic Child C'),
  ('00000000-0000-4000-8000-000000009514', '00000000-0000-4000-8000-000000009504', 'Synthetic Child D'),
  ('00000000-0000-4000-8000-000000009515', '00000000-0000-4000-8000-000000009505', 'Synthetic Child E'),
  ('00000000-0000-4000-8000-000000009516', '00000000-0000-4000-8000-000000009506', 'Synthetic Child F'),
  ('00000000-0000-4000-8000-000000009517', '00000000-0000-4000-8000-000000009507', 'Synthetic Child G'),
  ('00000000-0000-4000-8000-000000009518', '00000000-0000-4000-8000-000000009508', 'Synthetic Child H');
INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES
  ('00000000-0000-4000-8000-000000009511', '00000000-0000-4000-8000-000000009501', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009512', '00000000-0000-4000-8000-000000009502', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009513', '00000000-0000-4000-8000-000000009503', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009514', '00000000-0000-4000-8000-000000009504', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009515', '00000000-0000-4000-8000-000000009505', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009516', '00000000-0000-4000-8000-000000009506', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009517', '00000000-0000-4000-8000-000000009507', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009518', '00000000-0000-4000-8000-000000009508', 'parent', 'active');
COMMIT;
SQL

run_create_session() {
  local session_number="$1"
  local parent_id="$2"
  local bookshelf_id="$3"
  local session_log="$temp_dir/create-$session_number.log"
  if ! docker exec -i "$container_name" psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 >"$session_log" 2>&1 <<SQL
BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
SELECT pg_sleep(0.05);
DO \$\$
BEGIN
  PERFORM public.create_reader_invitation('$parent_id', 'parallel+tag@example.com',
    'Synthetic Parallel Reader', ARRAY['$bookshelf_id'::uuid],
    encode(sha256(convert_to('parallel-create-$session_number', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:parallel-create-recipient', 'UTF8')), 'hex'));
  RAISE NOTICE 'OUTCOME=SUCCESS';
EXCEPTION WHEN SQLSTATE 'RL429' THEN
  RAISE NOTICE 'OUTCOME=RL429';
END
\$\$;
COMMIT;
SQL
  then
    return 1
  fi
  grep -q -F 'OUTCOME=SUCCESS' "$session_log" ||
    grep -q -F 'OUTCOME=RL429' "$session_log"
}

run_stage_session() {
  local session_number="$1"
  local parent_id="${parents[7]}"
  local invitation_id="$2"
  local session_log="$temp_dir/stage-$session_number.log"
  if ! docker exec -i "$container_name" psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 >"$session_log" 2>&1 <<SQL
BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
SELECT pg_sleep(0.05);
DO \$\$
BEGIN
  PERFORM public.stage_reader_invitation_resend('$parent_id', '$invitation_id',
    encode(sha256(convert_to('parallel-resend-staged-token', 'UTF8')), 'hex'),
    'synthetic-parallel-resend-ciphertext');
  RAISE NOTICE 'OUTCOME=SUCCESS';
EXCEPTION WHEN SQLSTATE 'RL429' THEN
  RAISE NOTICE 'OUTCOME=RL429';
END
\$\$;
COMMIT;
SQL
  then
    return 1
  fi
  grep -q -F 'OUTCOME=SUCCESS' "$session_log" ||
    grep -q -F 'OUTCOME=RL429' "$session_log"
}

wait_sessions() {
  local failed=0
  local process_id
  for process_id in "${pids[@]}"; do
    if ! wait "$process_id"; then failed=1; fi
  done
  if (( failed )); then
    for session_log in "$temp_dir"/*.log; do cat "$session_log" >&2; done
    echo 'A parallel invitation session failed or deadlocked.' >&2
    return 1
  fi
}

pids=()
for index in "${!parents[@]}"; do
  run_create_session "$index" "${parents[$index]}" "${shelves[$index]}" &
  pids+=("$!")
done
wait_sessions

create_successes=0
create_rate_limits=0
for session_log in "$temp_dir"/create-*.log; do
  if grep -q -F 'OUTCOME=SUCCESS' "$session_log"; then
    create_successes=$((create_successes + 1))
  elif grep -q -F 'OUTCOME=RL429' "$session_log"; then
    create_rate_limits=$((create_rate_limits + 1))
  else
    cat "$session_log" >&2
    echo 'A create session had no expected RL429 or success result.' >&2
    exit 1
  fi
done
if [[ "$create_successes" -ne 2 || "$create_rate_limits" -ne 6 ]]; then
  echo "Expected 2 concurrent creates and 6 RL429 responses; got $create_successes successes and $create_rate_limits limits." >&2
  exit 1
fi

recipient_create_count="$(docker exec "$container_name" psql -X -U supabase_admin -d postgres -A -t -v ON_ERROR_STOP=1 \
  -c "SELECT count(*) FROM public.reader_invitation_send_events WHERE kind = 'create' AND recipient_key_hmac = encode(sha256(convert_to('synthetic-hmac:parallel-create-recipient', 'UTF8')), 'hex')")"
if [[ "$recipient_create_count" -gt 3 ]]; then
  echo 'Concurrent create events exceeded the recipient 24-hour cap.' >&2
  exit 1
fi

invitation_id="$(docker exec -i "$container_name" psql -X -qAt -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
SELECT invitation_id FROM public.create_reader_invitation(
  '00000000-0000-4000-8000-000000009508', 'parallel-resend@example.com',
  'Synthetic Parallel Resend Reader', ARRAY['00000000-0000-4000-8000-000000009518'::uuid],
  encode(sha256(convert_to('parallel-resend-original', 'UTF8')), 'hex'),
  encode(sha256(convert_to('synthetic-hmac:parallel-resend-recipient', 'UTF8')), 'hex'));
UPDATE public.reader_invitation_send_events
SET created_at = clock_timestamp() - interval '61 seconds'
WHERE created_by = '00000000-0000-4000-8000-000000009508'
  AND recipient_key_hmac = encode(sha256(convert_to('synthetic-hmac:parallel-resend-recipient', 'UTF8')), 'hex');
COMMIT;
SQL
)"
if [[ ! "$invitation_id" =~ ^[0-9a-f-]{36}$ ]]; then
  echo 'Could not create the parallel resend fixture invitation.' >&2
  exit 1
fi

pids=()
for index in {1..8}; do
  run_stage_session "$index" "$invitation_id" &
  pids+=("$!")
done
wait_sessions

stage_successes=0
stage_rate_limits=0
for session_log in "$temp_dir"/stage-*.log; do
  if grep -q -F 'OUTCOME=SUCCESS' "$session_log"; then
    stage_successes=$((stage_successes + 1))
  elif grep -q -F 'OUTCOME=RL429' "$session_log"; then
    stage_rate_limits=$((stage_rate_limits + 1))
  else
    cat "$session_log" >&2
    echo 'A resend session had no expected RL429 or success result.' >&2
    exit 1
  fi
done
if [[ "$stage_successes" -ne 1 || "$stage_rate_limits" -ne 7 ]]; then
  echo "Expected 1 concurrent resend and 7 RL429 responses; got $stage_successes successes and $stage_rate_limits limits." >&2
  exit 1
fi
if grep -q -i 'deadlock detected' "$temp_dir"/*.log; then
  echo 'A concurrent invitation session reported a deadlock.' >&2
  exit 1
fi

docker exec -i "$container_name" psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <<SQL
DO \$\$
DECLARE
  create_count bigint;
  resend_count bigint;
  retry_count bigint;
  send_attempts integer;
BEGIN
  SELECT count(*) INTO create_count
  FROM public.reader_invitation_send_events
  WHERE kind = 'create'
    AND recipient_key_hmac = encode(sha256(convert_to('synthetic-hmac:parallel-create-recipient', 'UTF8')), 'hex');
  SELECT count(*) FILTER (WHERE kind = 'new_batch' OR kind = 'retry'),
         count(*) FILTER (WHERE kind = 'retry')
    INTO resend_count, retry_count
  FROM public.reader_invitation_send_events
  WHERE invitation_id = '$invitation_id'::uuid;
  SELECT staged_send_count INTO send_attempts
  FROM public.reader_invitations WHERE id = '$invitation_id'::uuid;
  IF create_count <> 2 OR create_count > 3
     OR resend_count <> 1 OR retry_count <> 0 OR send_attempts <> 1 THEN
    RAISE EXCEPTION 'Concurrent send caps failed: creates %, resend events %, retries %, staged attempts %',
      create_count, resend_count, retry_count, send_attempts;
  END IF;
END
\$\$;
SQL

cleanup_fixtures
echo 'reader-invitations-parallel: PASS'
