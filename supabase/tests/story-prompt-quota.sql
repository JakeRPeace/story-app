\set ON_ERROR_STOP on

BEGIN;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000000901', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'quota-parent-a@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000902', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'quota-parent-b@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000903', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'quota-parent-c@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000904', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now());

INSERT INTO public.story_prompt_requests (user_id, created_at)
SELECT '00000000-0000-4000-8000-000000000902', clock_timestamp() - interval '2 minutes'
FROM generate_series(1, 40);

DO $$
DECLARE
  is_definer boolean;
  has_empty_path boolean;
  forced boolean;
  enabled boolean;
  policy_count integer;
BEGIN
  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO enabled, forced
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'story_prompt_requests';
  IF NOT coalesce(enabled, false) OR NOT coalesce(forced, false) THEN
    RAISE EXCEPTION 'story_prompt_requests must enable and force row level security';
  END IF;

  SELECT count(*) INTO policy_count
  FROM pg_policies p
  WHERE p.schemaname = 'public' AND p.tablename = 'story_prompt_requests';
  IF policy_count <> 0 THEN
    RAISE EXCEPTION 'story_prompt_requests must stay deny-by-default with no policies';
  END IF;

  IF has_table_privilege('anon', 'public.story_prompt_requests', 'SELECT')
     OR has_table_privilege('anon', 'public.story_prompt_requests', 'INSERT')
     OR has_table_privilege('authenticated', 'public.story_prompt_requests', 'SELECT')
     OR has_table_privilege('authenticated', 'public.story_prompt_requests', 'INSERT')
     OR has_table_privilege('authenticated', 'public.story_prompt_requests', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.story_prompt_requests', 'DELETE') THEN
    RAISE EXCEPTION 'Clients must not read or write story_prompt_requests directly';
  END IF;

  IF has_function_privilege('anon', 'public.consume_story_prompt_quota()', 'EXECUTE')
     OR has_function_privilege('public', 'public.consume_story_prompt_quota()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.consume_story_prompt_quota()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Only authenticated callers may execute consume_story_prompt_quota';
  END IF;

  SELECT p.prosecdef, coalesce(p.proconfig @> ARRAY['search_path=""'], false)
    INTO is_definer, has_empty_path
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'consume_story_prompt_quota'
    AND pg_get_function_identity_arguments(p.oid) = '';
  IF NOT coalesce(is_definer, false) OR NOT coalesce(has_empty_path, false) THEN
    RAISE EXCEPTION 'consume_story_prompt_quota must be SECURITY DEFINER with an empty search_path';
  END IF;
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000901","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000901';

DO $$
DECLARE
  result jsonb;
  i integer;
  denied boolean := false;
BEGIN
  FOR i IN 1..10 LOOP
    result := public.consume_story_prompt_quota();
    IF result ->> 'allowed' <> 'true' THEN
      RAISE EXCEPTION 'The first 10 story-prompt requests in a minute must be allowed';
    END IF;
  END LOOP;
  result := public.consume_story_prompt_quota();
  IF result ->> 'allowed' <> 'false' OR result ->> 'reason' <> 'minute' THEN
    RAISE EXCEPTION 'The 11th story-prompt request in a minute must be denied';
  END IF;
  BEGIN
    PERFORM 1 FROM public.story_prompt_requests;
  EXCEPTION WHEN insufficient_privilege THEN
    denied := true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'authenticated read the quota ledger';
  END IF;
  denied := false;
  BEGIN
    INSERT INTO public.story_prompt_requests (user_id)
    VALUES ('00000000-0000-4000-8000-000000000901');
  EXCEPTION WHEN insufficient_privilege THEN
    denied := true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'authenticated inserted a story-prompt quota row';
  END IF;
  RAISE NOTICE 'PASS story-prompt minute quota is enforced and the ledger is hidden';
END $$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000904","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000904';

DO $$
DECLARE
  denied boolean := false;
BEGIN
  BEGIN
    PERFORM 1 FROM public.story_prompt_requests;
  EXCEPTION WHEN insufficient_privilege THEN
    denied := true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'A stranger read the story-prompt quota ledger';
  END IF;
  denied := false;
  BEGIN
    INSERT INTO public.story_prompt_requests (user_id)
    VALUES ('00000000-0000-4000-8000-000000000902');
  EXCEPTION WHEN insufficient_privilege THEN
    denied := true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'A stranger inserted a story-prompt quota row';
  END IF;
  RAISE NOTICE 'PASS a stranger cannot read or write story-prompt quota rows';
END $$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000903","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000903';

DO $$
DECLARE
  result jsonb;
BEGIN
  result := public.consume_story_prompt_quota();
  IF result ->> 'allowed' <> 'true' THEN
    RAISE EXCEPTION 'One caller at the minute cap must not block another caller';
  END IF;
  RAISE NOTICE 'PASS story-prompt minute quota is per user';
END $$;

RESET ROLE;
UPDATE public.story_prompt_requests
SET created_at = clock_timestamp() - interval '2 minutes'
WHERE user_id = '00000000-0000-4000-8000-000000000901';

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000901","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000901';

DO $$
DECLARE
  result jsonb;
BEGIN
  result := public.consume_story_prompt_quota();
  IF result ->> 'allowed' <> 'true' THEN
    RAISE EXCEPTION 'A request must be allowed again after the minute window';
  END IF;
  RAISE NOTICE 'PASS story-prompt minute window reopens';
END $$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000902","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000902';

DO $$
DECLARE
  result jsonb;
BEGIN
  result := public.consume_story_prompt_quota();
  IF result ->> 'allowed' <> 'false' OR result ->> 'reason' <> 'daily' THEN
    RAISE EXCEPTION 'The 41st story-prompt request in 24 hours must be denied';
  END IF;
  RAISE NOTICE 'PASS story-prompt daily quota is 40 requests';
END $$;

RESET ROLE;
SET LOCAL ROLE anon;

DO $$
DECLARE
  denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.consume_story_prompt_quota();
  EXCEPTION WHEN insufficient_privilege THEN
    denied := true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'anon must not execute consume_story_prompt_quota';
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '';

DO $$
DECLARE
  denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.consume_story_prompt_quota();
  EXCEPTION WHEN insufficient_privilege THEN
    denied := true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'A session without auth.uid() must not consume story-prompt quota';
  END IF;
  RAISE NOTICE 'PASS story-prompt quota fails closed without a user id';
END $$;

RESET ROLE;
UPDATE auth.users
SET deleted_at = clock_timestamp()
WHERE id = '00000000-0000-4000-8000-000000000902';
UPDATE auth.users
SET banned_until = clock_timestamp() + interval '1 day'
WHERE id = '00000000-0000-4000-8000-000000000903';
INSERT INTO public.story_prompt_requests (user_id, created_at)
SELECT '00000000-0000-4000-8000-000000000903', clock_timestamp()
FROM generate_series(1, 5);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000902","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000902';

DO $$
DECLARE
  result jsonb;
BEGIN
  result := public.consume_story_prompt_quota();
  IF result ->> 'allowed' <> 'false' OR result ->> 'reason' <> 'inactive' THEN
    RAISE EXCEPTION 'A deleted user must not consume story-prompt quota, got %', result;
  END IF;
  RAISE NOTICE 'PASS a deleted user is not counted toward story-prompt quota';
END $$;

RESET ROLE;
DO $$
DECLARE
  deleted_rows bigint;
  banned_rows bigint;
BEGIN
  SELECT count(*) INTO deleted_rows FROM public.story_prompt_requests
  WHERE user_id = '00000000-0000-4000-8000-000000000902';
  SELECT count(*) INTO banned_rows FROM public.story_prompt_requests
  WHERE user_id = '00000000-0000-4000-8000-000000000903';
  IF deleted_rows <> 0 OR banned_rows <> 0 THEN
    RAISE EXCEPTION 'Quota rows for deleted or banned users must be removed';
  END IF;
  RAISE NOTICE 'PASS deleted and banned story-prompt quota rows are removed';
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000903","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000903';

DO $$
DECLARE
  result jsonb;
BEGIN
  result := public.consume_story_prompt_quota();
  IF result ->> 'allowed' <> 'false' OR result ->> 'reason' <> 'inactive' THEN
    RAISE EXCEPTION 'A banned user must not consume story-prompt quota, got %', result;
  END IF;
  RAISE NOTICE 'PASS a banned user is not counted toward story-prompt quota';
END $$;

RESET ROLE;
DO $$
DECLARE
  banned_rows bigint;
BEGIN
  SELECT count(*) INTO banned_rows FROM public.story_prompt_requests
  WHERE user_id = '00000000-0000-4000-8000-000000000903';
  IF banned_rows <> 0 THEN
    RAISE EXCEPTION 'A banned user must not gain a new story-prompt quota row';
  END IF;
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000901","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000901';

DO $$
DECLARE
  result jsonb;
BEGIN
  result := public.consume_story_prompt_quota();
  IF result ->> 'allowed' <> 'true' THEN
    RAISE EXCEPTION 'An active caller must still be allowed after inactive rows are removed, got %', result;
  END IF;
  RAISE NOTICE 'PASS active callers are not limited by deleted or banned quota rows';
END $$;

ROLLBACK;
