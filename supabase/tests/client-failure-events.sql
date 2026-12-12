-- Synthetic client failure reporting: schema, grants, sanitization, rate limit, retention.
\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
  columns text[];
  event_id uuid;
  second_id uuid;
  rate_count integer;
  i integer;
  is_definer boolean;
  has_empty_path boolean;
BEGIN
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.client_failure_events'::regclass) THEN
    RAISE EXCEPTION 'client_failure_events must force RLS';
  END IF;

  SELECT array_agg(column_name::text ORDER BY ordinal_position) INTO columns
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'client_failure_events';
  IF columns <> ARRAY[
    'id', 'at', 'actor_id', 'install_id', 'source', 'phase', 'code', 'http_status', 'message', 'platform', 'app_version'
  ]::text[] THEN
    RAISE EXCEPTION 'client_failure_events schema drift: %', columns;
  END IF;

  IF has_table_privilege('anon', 'public.client_failure_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.client_failure_events', 'SELECT')
     OR has_table_privilege('anon', 'public.client_failure_events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.client_failure_events', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.client_failure_events', 'SELECT') THEN
    RAISE EXCEPTION 'client_failure_events must be service-role readable and deny client table access';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.report_client_failure(text, text, text, integer, text, text, text, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.report_client_failure(text, text, text, integer, text, text, text, uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.purge_client_failure_events(interval)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.purge_client_failure_events(interval)', 'EXECUTE') THEN
    RAISE EXCEPTION 'report_client_failure grants must allow clients; purge must stay service-role';
  END IF;

  SELECT p.prosecdef, (p.proconfig @> ARRAY['search_path=""'])
    INTO is_definer, has_empty_path
  FROM pg_proc p
  WHERE p.oid = 'public.report_client_failure(text, text, text, integer, text, text, text, uuid)'::regprocedure;
  IF NOT coalesce(is_definer, false) OR NOT coalesce(has_empty_path, false) THEN
    RAISE EXCEPTION 'report_client_failure must be SECURITY DEFINER with an empty search_path';
  END IF;

  -- Anonymous install-scoped report with sanitization.
  SET LOCAL ROLE anon;
  SELECT public.report_client_failure(
    'library.remote',
    'bookshelves',
    '42501',
    403,
    'Denied for https://example.test/x and a@b.co at /var/mobile/file',
    'ios',
    '1.0.0',
    '11111111-1111-4111-8111-111111111111'
  ) INTO event_id;
  RESET ROLE;

  IF event_id IS NULL THEN
    RAISE EXCEPTION 'anon report with install_id must insert';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.client_failure_events
    WHERE id = event_id
      AND (
        message ~* 'https?://'
        OR message ~* '@'
        OR message LIKE '%/var/%'
        OR source <> 'library.remote'
        OR phase <> 'bookshelves'
        OR code <> '42501'
        OR http_status <> 403
      )
  ) THEN
    RAISE EXCEPTION 'report_client_failure must sanitize and store allowlisted fields only';
  END IF;

  -- Unsupported source fails closed.
  BEGIN
    PERFORM public.report_client_failure(
      'not-a-source', null, null, null, 'x', 'ios', '1', '11111111-1111-4111-8111-111111111111'
    );
    RAISE EXCEPTION 'unsupported source must fail';
  EXCEPTION
    WHEN invalid_parameter_value THEN
      NULL;
  END;

  -- Rate limit: 60/hour per install; further calls return null.
  SET LOCAL ROLE anon;
  FOR i IN 1..60 LOOP
    PERFORM public.report_client_failure(
      'other', null, null, null, 'rate', 'ios', '1', '22222222-2222-4222-8222-222222222222'
    );
  END LOOP;
  SELECT public.report_client_failure(
    'other', null, null, null, 'rate-overflow', 'ios', '1', '22222222-2222-4222-8222-222222222222'
  ) INTO second_id;
  RESET ROLE;

  IF second_id IS NOT NULL THEN
    RAISE EXCEPTION 'rate limit must return null after 60 events per install hour';
  END IF;

  SELECT count(*) INTO rate_count
  FROM public.client_failure_events
  WHERE install_id = '22222222-2222-4222-8222-222222222222';
  IF rate_count <> 60 THEN
    RAISE EXCEPTION 'rate limit must keep exactly 60 rows, found %', rate_count;
  END IF;

  -- Retention purge.
  UPDATE public.client_failure_events
  SET at = now() - interval '15 days'
  WHERE id = event_id;
  IF public.purge_client_failure_events(interval '14 days') < 1 THEN
    RAISE EXCEPTION 'purge_client_failure_events must delete stale rows';
  END IF;
  IF EXISTS (SELECT 1 FROM public.client_failure_events WHERE id = event_id) THEN
    RAISE EXCEPTION 'purged event must be gone';
  END IF;

  RAISE NOTICE 'client failure events: PASS';
END $$;

ROLLBACK;
