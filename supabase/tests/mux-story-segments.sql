\set ON_ERROR_STOP on

-- Migration 0020: multi-segment Stories on Mux.
-- Synthetic accounts, titles and provider ids only; no bytes or provider calls.
-- Covers prepare_mux_story_upload (segment count fixed on first prepare), the
-- service-only story_mux_segments table, and finalize_mux_story_upload /
-- fail_mux_story_upload (publish only when every segment is ready, any failure or a
-- summed duration over 30 minutes fails the whole upload, single-asset reservations
-- from before 0020 still finalize).
-- Every call that inserts rows is a plain statement followed by separate checks,
-- because one SQL statement cannot see rows a volatile function it calls inserted.
BEGIN;

DO $$
DECLARE
  prep_sig constant text := 'public.prepare_mux_story_upload(uuid,uuid[],text,text,text,text,text,integer,text)';
  fin_sig constant text := 'public.finalize_mux_story_upload(text,text,text,text,uuid,integer,double precision)';
  fail_sig constant text := 'public.fail_mux_story_upload(text,text,text,uuid,integer)';
BEGIN
  -- Replaced signatures are gone, so a defaulted argument cannot make an ambiguous overload.
  IF to_regprocedure('public.prepare_mux_story_upload(uuid,uuid[],text,text,text,text,text)') IS NOT NULL
     OR to_regprocedure('public.prepare_mux_story_upload(uuid,uuid[],text,text,text,text,text,integer)') IS NOT NULL
     OR to_regprocedure('public.finalize_mux_story_upload(text,text,text,text,uuid)') IS NOT NULL
     OR to_regprocedure('public.fail_mux_story_upload(text,text,text,uuid)') IS NOT NULL
     OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'prepare_mux_story_upload') <> 1
     OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'finalize_mux_story_upload') <> 1
     OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'fail_mux_story_upload') <> 1 THEN
    RAISE EXCEPTION '0020 must replace the Mux prepare, finalize and fail functions without leaving an old overload';
  END IF;
  IF to_regprocedure(prep_sig) IS NULL
     OR NOT has_function_privilege('authenticated', prep_sig, 'EXECUTE')
     OR has_function_privilege('anon', prep_sig, 'EXECUTE')
     OR has_function_privilege('public', prep_sig, 'EXECUTE')
     OR NOT (SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
         FROM pg_proc p WHERE p.oid = to_regprocedure(prep_sig)) THEN
    RAISE EXCEPTION 'prepare_mux_story_upload must be SECURITY DEFINER with an empty search_path, for authenticated only';
  END IF;
  IF to_regprocedure(fin_sig) IS NULL OR to_regprocedure(fail_sig) IS NULL
     OR has_function_privilege('authenticated', fin_sig, 'EXECUTE')
     OR has_function_privilege('anon', fin_sig, 'EXECUTE')
     OR has_function_privilege('public', fin_sig, 'EXECUTE')
     OR NOT has_function_privilege('service_role', fin_sig, 'EXECUTE')
     OR has_function_privilege('authenticated', fail_sig, 'EXECUTE')
     OR has_function_privilege('anon', fail_sig, 'EXECUTE')
     OR has_function_privilege('public', fail_sig, 'EXECUTE')
     OR NOT has_function_privilege('service_role', fail_sig, 'EXECUTE')
     OR NOT (SELECT bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=""'])
         FROM pg_proc p WHERE p.oid IN (to_regprocedure(fin_sig), to_regprocedure(fail_sig))) THEN
    RAISE EXCEPTION 'finalize/fail must be SECURITY DEFINER with an empty search_path, for service_role only';
  END IF;

  -- The segment table is locked down like recordings and mux_webhook_events.
  IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c
          WHERE c.oid = 'public.story_mux_segments'::regclass)
     OR has_table_privilege('anon', 'public.story_mux_segments', 'SELECT')
     OR has_table_privilege('anon', 'public.story_mux_segments', 'INSERT')
     OR has_table_privilege('authenticated', 'public.story_mux_segments', 'SELECT')
     OR has_table_privilege('authenticated', 'public.story_mux_segments', 'INSERT')
     OR has_table_privilege('authenticated', 'public.story_mux_segments', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.story_mux_segments', 'DELETE')
     OR has_any_column_privilege('authenticated', 'public.story_mux_segments', 'SELECT')
     OR has_any_column_privilege('authenticated', 'public.story_mux_segments', 'INSERT')
     OR has_any_column_privilege('authenticated', 'public.story_mux_segments', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.story_uploads', 'mux_segment_count', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.story_uploads', 'mux_segment_count', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.story_mux_segments', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.story_mux_segments', 'INSERT')
     OR EXISTS (SELECT 1 FROM pg_policies p
                WHERE p.schemaname = 'public' AND p.tablename = 'story_mux_segments') THEN
    RAISE EXCEPTION 'story_mux_segments must have forced RLS, no policies and no client grants';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS 0020 replaces the Mux functions without an ambiguous overload and locks down story_mux_segments'; END $$;

-- prepare: the segment count is validated and fixed on first prepare.
DO $$
DECLARE
  shelf constant uuid := '00000000-0000-4000-8000-000000000010';
  multi_id uuid; bad_id uuid; legacy_id uuid;
  denied boolean; res public.story_uploads%rowtype;
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  SET LOCAL ROLE authenticated;

  multi_id := public.begin_story_upload(shelf, 'synthetic-seg-multi');
  PERFORM public.prepare_mux_story_upload(multi_id, ARRAY[shelf], 'Synthetic segment title',
    NULL, NULL, NULL, NULL, 3);
  SELECT * INTO res FROM public.story_uploads WHERE id = multi_id;
  IF res.mux_segment_count IS DISTINCT FROM 3 OR res.mux_story_type IS DISTINCT FROM 'personal'
     OR res.mux_target_bookshelf_ids IS DISTINCT FROM ARRAY[shelf] THEN
    RAISE EXCEPTION 'prepare must store the segment count: %', res.mux_segment_count;
  END IF;

  -- The same count retries; a different count (or none) raises like a changed title.
  PERFORM public.prepare_mux_story_upload(multi_id, ARRAY[shelf], 'Synthetic segment title',
    NULL, NULL, NULL, NULL, 3);
  denied := false;
  BEGIN
    PERFORM public.prepare_mux_story_upload(multi_id, ARRAY[shelf], 'Synthetic segment title',
      NULL, NULL, NULL, NULL, 2);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A retry with a different segment count must stay denied'; END IF;
  denied := false;
  BEGIN
    PERFORM public.prepare_mux_story_upload(multi_id, ARRAY[shelf], 'Synthetic segment title');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A retry without a segment count must stay denied once one was fixed'; END IF;
  SELECT * INTO res FROM public.story_uploads WHERE id = multi_id;
  IF res.mux_segment_count IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'The first prepared segment count must not change';
  END IF;

  -- Out-of-range counts are rejected and leave the reservation unprepared.
  bad_id := public.begin_story_upload(shelf, 'synthetic-seg-bad-count');
  denied := false;
  BEGIN
    PERFORM public.prepare_mux_story_upload(bad_id, ARRAY[shelf], NULL, NULL, NULL, NULL, NULL, 0);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A segment count of 0 must be rejected'; END IF;
  denied := false;
  BEGIN
    PERFORM public.prepare_mux_story_upload(bad_id, ARRAY[shelf], NULL, NULL, NULL, NULL, NULL, 21);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true;
  END;
  IF NOT denied OR (SELECT mux_target_bookshelf_ids FROM public.story_uploads WHERE id = bad_id) IS NOT NULL THEN
    RAISE EXCEPTION 'A segment count of 21 must be rejected before the reservation is prepared';
  END IF;

  -- Callers that send no count (the 0019 shape) keep the single-asset reservation.
  legacy_id := public.begin_story_upload(shelf, 'synthetic-seg-legacy-prepare');
  PERFORM public.prepare_mux_story_upload(legacy_id, ARRAY[shelf], 'Synthetic legacy');
  SELECT * INTO res FROM public.story_uploads WHERE id = legacy_id;
  IF res.mux_segment_count IS NOT NULL OR res.mux_target_bookshelf_ids IS DISTINCT FROM ARRAY[shelf] THEN
    RAISE EXCEPTION 'Prepare without a segment count must leave mux_segment_count null';
  END IF;

  -- Clients can neither read nor write segment state, nor finalize or fail an upload.
  denied := false;
  BEGIN
    PERFORM count(*) FROM public.story_mux_segments;
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated must not read story_mux_segments'; END IF;
  denied := false;
  BEGIN
    INSERT INTO public.story_mux_segments (story_id, segment_index, mux_upload_id)
      VALUES (multi_id, 0, 'synthetic-client-upload');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated must not insert story_mux_segments'; END IF;
  denied := false;
  BEGIN
    PERFORM public.finalize_mux_story_upload('synthetic-event-client', 'synthetic-client-upload',
      'synthetic-client-asset', 'syntheticClientPlayback', multi_id, 0, 5.0);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated must not execute finalize_mux_story_upload'; END IF;
  denied := false;
  BEGIN
    PERFORM public.fail_mux_story_upload('synthetic-event-client-fail', 'synthetic-client-upload',
      'synthetic-client-asset', multi_id, 0);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated must not execute fail_mux_story_upload'; END IF;
  RESET ROLE;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS 0020 fixes the segment count on first prepare and keeps segment state service-only'; END $$;

-- Publish only when every segment is ready; duplicate events are idempotent.
DO $$
DECLARE
  shelf constant uuid := '00000000-0000-4000-8000-000000000010';
  multi_id uuid;
  linked uuid[]; story public.stories%rowtype; res public.story_uploads%rowtype; denied boolean;
BEGIN
  SELECT id INTO multi_id FROM public.story_uploads WHERE submission_id = 'synthetic-seg-multi';
  -- Bind one Mux upload per segment as the mux-upload function would (service role writes).
  RESET ROLE;
  INSERT INTO public.story_mux_segments (story_id, segment_index, mux_upload_id) VALUES
    (multi_id, 0, 'synthetic-seg-upload-0'),
    (multi_id, 1, 'synthetic-seg-upload-1'),
    (multi_id, 2, 'synthetic-seg-upload-2');

  -- An event naming an unbound upload, an out-of-range index, or a missing index is denied.
  SET LOCAL ROLE service_role;
  denied := false;
  BEGIN
    PERFORM public.finalize_mux_story_upload('synthetic-event-wrong-upload', 'synthetic-seg-upload-unbound',
      'synthetic-seg-asset-0', 'syntheticSegPlayback0', multi_id, 0, 60.0);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'An unbound segment upload must not finalize'; END IF;
  denied := false;
  BEGIN
    PERFORM public.finalize_mux_story_upload('synthetic-event-wrong-index', 'synthetic-seg-upload-0',
      'synthetic-seg-asset-0', 'syntheticSegPlayback0', multi_id, 3, 60.0);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A segment index outside the count must not finalize'; END IF;
  denied := false;
  BEGIN
    PERFORM public.finalize_mux_story_upload('synthetic-event-no-index', 'synthetic-seg-upload-0',
      'synthetic-seg-asset-0', 'syntheticSegPlayback0', multi_id);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A segment reservation must not finalize from a bare event'; END IF;
  denied := false;
  BEGIN
    PERFORM public.finalize_mux_story_upload('synthetic-event-no-duration', 'synthetic-seg-upload-0',
      'synthetic-seg-asset-0', 'syntheticSegPlayback0', multi_id, 0);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A segment event needs its duration'; END IF;

  -- Segments become ready out of order; nothing is published until the last one.
  linked := public.finalize_mux_story_upload('synthetic-event-seg-1', 'synthetic-seg-upload-1',
    'synthetic-seg-asset-1', 'syntheticSegPlayback1', multi_id, 1, 600.5);
  RESET ROLE;
  IF linked IS DISTINCT FROM '{}'::uuid[]
     OR EXISTS (SELECT 1 FROM public.stories WHERE id = multi_id)
     OR EXISTS (SELECT 1 FROM public.story_bookshelves WHERE story_id = multi_id)
     OR EXISTS (SELECT 1 FROM public.recordings WHERE story_id = multi_id) THEN
    RAISE EXCEPTION 'One ready segment of three must not publish the Story';
  END IF;
  SELECT * INTO res FROM public.story_uploads WHERE id = multi_id;
  IF res.mux_status <> 'processing'
     OR (SELECT status FROM public.story_mux_segments WHERE story_id = multi_id AND segment_index = 1) <> 'ready' THEN
    RAISE EXCEPTION 'A partly ready upload must report processing, got %', res.mux_status;
  END IF;

  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-seg-0', 'synthetic-seg-upload-0',
    'synthetic-seg-asset-0', 'syntheticSegPlayback0', multi_id, 0, 300.25);
  RESET ROLE;
  IF linked IS DISTINCT FROM '{}'::uuid[] OR EXISTS (SELECT 1 FROM public.stories WHERE id = multi_id) THEN
    RAISE EXCEPTION 'Two ready segments of three must not publish the Story';
  END IF;

  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-seg-2', 'synthetic-seg-upload-2',
    'synthetic-seg-asset-2', 'syntheticSegPlayback2', multi_id, 2, 120.0);
  RESET ROLE;
  SELECT * INTO story FROM public.stories WHERE id = multi_id;
  IF linked IS DISTINCT FROM ARRAY[shelf] OR story.id IS NULL OR story.media_provider <> 'mux'
     OR story.story_type <> 'personal' OR story.title IS DISTINCT FROM 'Synthetic segment title'
     OR story.media_paths IS NOT NULL OR story.created_by <> '00000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'The last ready segment must publish one Mux Story with the prepared metadata';
  END IF;
  IF (SELECT count(*) FROM public.story_bookshelves WHERE story_id = multi_id AND bookshelf_id = shelf AND removed_at IS NULL) <> 1
     OR EXISTS (SELECT 1 FROM public.recordings WHERE story_id = multi_id) THEN
    RAISE EXCEPTION 'A multi-segment Story links its Bookshelf and has no single-asset recordings row';
  END IF;
  SELECT * INTO res FROM public.story_uploads WHERE id = multi_id;
  IF res.mux_status <> 'ready' OR res.mux_asset_id IS NOT NULL THEN
    RAISE EXCEPTION 'A published multi-segment upload is ready and keeps its assets on the segment rows';
  END IF;
  IF (SELECT count(*) FROM public.mux_webhook_events WHERE story_id = multi_id) <> 3 THEN
    RAISE EXCEPTION 'Each segment event is recorded once';
  END IF;

  -- A duplicate webhook delivery changes nothing and is acknowledged.
  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-seg-2', 'synthetic-seg-upload-2',
    'synthetic-seg-asset-2', 'syntheticSegPlayback2', multi_id, 2, 120.0);
  RESET ROLE;
  IF linked IS DISTINCT FROM ARRAY[shelf]
     OR (SELECT count(*) FROM public.stories WHERE id = multi_id) <> 1
     OR (SELECT count(*) FROM public.story_bookshelves WHERE story_id = multi_id) <> 1
     OR (SELECT count(*) FROM public.mux_webhook_events WHERE event_id = 'synthetic-event-seg-2') <> 1
     OR (SELECT count(*) FROM public.story_mux_segments WHERE story_id = multi_id AND status = 'ready') <> 3 THEN
    RAISE EXCEPTION 'A duplicate webhook event must be idempotent';
  END IF;
  -- A retried event for an earlier segment after publication is idempotent too.
  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-seg-0-redelivery', 'synthetic-seg-upload-0',
    'synthetic-seg-asset-0', 'syntheticSegPlayback0', multi_id, 0, 300.25);
  RESET ROLE;
  IF linked IS DISTINCT FROM ARRAY[shelf] OR (SELECT count(*) FROM public.stories WHERE id = multi_id) <> 1 THEN
    RAISE EXCEPTION 'A redelivered segment event after publication must not publish twice';
  END IF;

  -- A segment cannot change its asset or playback id once recorded.
  SET LOCAL ROLE service_role;
  denied := false;
  BEGIN
    PERFORM public.finalize_mux_story_upload('synthetic-event-seg-0-other', 'synthetic-seg-upload-0',
      'synthetic-seg-asset-other', 'syntheticSegPlayback0', multi_id, 0, 300.25);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'A recorded segment must not accept another asset'; END IF;

  -- A late failure for an already published Story changes nothing.
  SET LOCAL ROLE service_role;
  PERFORM public.fail_mux_story_upload('synthetic-event-seg-late-fail', 'synthetic-seg-upload-1',
    'synthetic-seg-asset-1', multi_id, 1);
  RESET ROLE;
  IF (SELECT mux_status FROM public.story_uploads WHERE id = multi_id) <> 'ready'
     OR (SELECT status FROM public.story_mux_segments WHERE story_id = multi_id AND segment_index = 1) <> 'ready' THEN
    RAISE EXCEPTION 'A failure event must not undo a published Story';
  END IF;

  -- The story-cleanup read lists every segment's upload and asset, in order.
  SET LOCAL ROLE service_role;
  IF (SELECT array_agg(s.mux_asset_id ORDER BY s.segment_index) FROM public.story_mux_segments s
      WHERE s.story_id = multi_id)
     IS DISTINCT FROM ARRAY['synthetic-seg-asset-0', 'synthetic-seg-asset-1', 'synthetic-seg-asset-2'] THEN
    RAISE EXCEPTION 'Cleanup must see the assets of all segments';
  END IF;
  IF (SELECT array_agg(s.mux_upload_id ORDER BY s.segment_index) FROM public.story_mux_segments s
      WHERE s.story_id = multi_id)
     IS DISTINCT FROM ARRAY['synthetic-seg-upload-0', 'synthetic-seg-upload-1', 'synthetic-seg-upload-2'] THEN
    RAISE EXCEPTION 'Cleanup must see the uploads of all segments';
  END IF;
  RESET ROLE;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS 0020 publishes a multi-segment Story once, only when every segment is ready'; END $$;

-- Any errored segment fails the upload; replacing the failed segment lets it publish.
DO $$
DECLARE
  shelf constant uuid := '00000000-0000-4000-8000-000000000010';
  fail_id uuid;
  linked uuid[]; res public.story_uploads%rowtype;
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  SET LOCAL ROLE authenticated;
  fail_id := public.begin_story_upload(shelf, 'synthetic-seg-fail');
  PERFORM public.prepare_mux_story_upload(fail_id, ARRAY[shelf], 'Synthetic failing', NULL, NULL, NULL, NULL, 2);
  RESET ROLE;
  INSERT INTO public.story_mux_segments (story_id, segment_index, mux_upload_id) VALUES
    (fail_id, 0, 'synthetic-fail-upload-0'),
    (fail_id, 1, 'synthetic-fail-upload-1');

  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-fail-0', 'synthetic-fail-upload-0',
    'synthetic-fail-asset-0', 'syntheticFailPlayback0', fail_id, 0, 30.0);
  PERFORM public.fail_mux_story_upload('synthetic-event-fail-1', 'synthetic-fail-upload-1',
    'synthetic-fail-asset-1', fail_id, 1);
  RESET ROLE;
  SELECT * INTO res FROM public.story_uploads WHERE id = fail_id;
  IF res.mux_status <> 'errored'
     OR (SELECT status FROM public.story_mux_segments WHERE story_id = fail_id AND segment_index = 1) <> 'errored'
     OR (SELECT mux_asset_id FROM public.story_mux_segments WHERE story_id = fail_id AND segment_index = 1) <> 'synthetic-fail-asset-1'
     OR (SELECT status FROM public.story_mux_segments WHERE story_id = fail_id AND segment_index = 0) <> 'ready'
     OR EXISTS (SELECT 1 FROM public.stories WHERE id = fail_id) THEN
    RAISE EXCEPTION 'One errored segment must fail the whole upload without publishing, got %', res.mux_status;
  END IF;

  -- A duplicate failure event is idempotent; a late ready event for the failed segment changes nothing.
  SET LOCAL ROLE service_role;
  PERFORM public.fail_mux_story_upload('synthetic-event-fail-1', 'synthetic-fail-upload-1',
    'synthetic-fail-asset-1', fail_id, 1);
  linked := public.finalize_mux_story_upload('synthetic-event-fail-1-late', 'synthetic-fail-upload-1',
    'synthetic-fail-asset-1', 'syntheticFailPlayback1', fail_id, 1, 30.0);
  RESET ROLE;
  IF linked IS DISTINCT FROM '{}'::uuid[] OR EXISTS (SELECT 1 FROM public.stories WHERE id = fail_id)
     OR (SELECT mux_status FROM public.story_uploads WHERE id = fail_id) <> 'errored'
     OR (SELECT count(*) FROM public.mux_webhook_events WHERE event_id = 'synthetic-event-fail-1') <> 1 THEN
    RAISE EXCEPTION 'Duplicate or late events for a failed segment must not publish or change state';
  END IF;

  -- mux-upload replaces only the failed segment and reopens the reservation.
  UPDATE public.story_mux_segments
    SET mux_upload_id = 'synthetic-fail-upload-1-retry', mux_asset_id = NULL, mux_playback_id = NULL,
        status = 'waiting', duration_seconds = NULL
    WHERE story_id = fail_id AND segment_index = 1;
  UPDATE public.story_uploads SET mux_status = 'waiting' WHERE id = fail_id AND mux_status = 'errored';
  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-fail-1-retry', 'synthetic-fail-upload-1-retry',
    'synthetic-fail-asset-1-retry', 'syntheticFailPlayback1Retry', fail_id, 1, 45.0);
  RESET ROLE;
  IF linked IS DISTINCT FROM ARRAY[shelf] OR NOT EXISTS (SELECT 1 FROM public.stories WHERE id = fail_id)
     OR (SELECT mux_status FROM public.story_uploads WHERE id = fail_id) <> 'ready' THEN
    RAISE EXCEPTION 'A replaced segment must be able to complete the upload';
  END IF;
  -- The old failed upload's late events are denied once its id is replaced.
  SET LOCAL ROLE service_role;
  BEGIN
    PERFORM public.finalize_mux_story_upload('synthetic-event-fail-1-stale', 'synthetic-fail-upload-1',
      'synthetic-fail-asset-1', 'syntheticFailPlayback1', fail_id, 1, 30.0);
    RESET ROLE;
    RAISE EXCEPTION 'A replaced segment upload must no longer finalize';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS 0020 fails the whole upload when one segment errors and recovers after replacement'; END $$;

-- The 30 minute cap applies to the SUM of segment durations.
DO $$
DECLARE
  shelf constant uuid := '00000000-0000-4000-8000-000000000010';
  over_id uuid; edge_id uuid; single_id uuid;
  linked uuid[];
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  SET LOCAL ROLE authenticated;
  over_id := public.begin_story_upload(shelf, 'synthetic-seg-over');
  PERFORM public.prepare_mux_story_upload(over_id, ARRAY[shelf], NULL, NULL, NULL, NULL, NULL, 2);
  edge_id := public.begin_story_upload(shelf, 'synthetic-seg-edge');
  PERFORM public.prepare_mux_story_upload(edge_id, ARRAY[shelf], NULL, NULL, NULL, NULL, NULL, 2);
  single_id := public.begin_story_upload(shelf, 'synthetic-seg-single-over');
  PERFORM public.prepare_mux_story_upload(single_id, ARRAY[shelf], NULL, NULL, NULL, NULL, NULL, 1);
  RESET ROLE;
  INSERT INTO public.story_mux_segments (story_id, segment_index, mux_upload_id) VALUES
    (over_id, 0, 'synthetic-over-upload-0'), (over_id, 1, 'synthetic-over-upload-1'),
    (edge_id, 0, 'synthetic-edge-upload-0'), (edge_id, 1, 'synthetic-edge-upload-1'),
    (single_id, 0, 'synthetic-single-over-upload-0');

  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-over-0', 'synthetic-over-upload-0',
    'synthetic-over-asset-0', 'syntheticOverPlayback0', over_id, 0, 1000.0);
  linked := public.finalize_mux_story_upload('synthetic-event-over-1', 'synthetic-over-upload-1',
    'synthetic-over-asset-1', 'syntheticOverPlayback1', over_id, 1, 801.0);
  RESET ROLE;
  IF linked IS DISTINCT FROM '{}'::uuid[] OR EXISTS (SELECT 1 FROM public.stories WHERE id = over_id)
     OR (SELECT mux_status FROM public.story_uploads WHERE id = over_id) <> 'errored' THEN
    RAISE EXCEPTION 'Segments summing to more than 30 minutes must error the upload';
  END IF;

  -- Exactly 30 minutes is allowed.
  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-edge-0', 'synthetic-edge-upload-0',
    'synthetic-edge-asset-0', 'syntheticEdgePlayback0', edge_id, 0, 900.0);
  linked := public.finalize_mux_story_upload('synthetic-event-edge-1', 'synthetic-edge-upload-1',
    'synthetic-edge-asset-1', 'syntheticEdgePlayback1', edge_id, 1, 900.0);
  RESET ROLE;
  IF linked IS DISTINCT FROM ARRAY[shelf] OR NOT EXISTS (SELECT 1 FROM public.stories WHERE id = edge_id) THEN
    RAISE EXCEPTION 'Segments summing to exactly 30 minutes must publish';
  END IF;

  -- A single asset over the cap fails the upload instead of violating the table check.
  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-single-over', 'synthetic-single-over-upload-0',
    'synthetic-single-over-asset-0', 'syntheticSingleOverPlayback0', single_id, 0, 1800.5);
  RESET ROLE;
  IF linked IS DISTINCT FROM '{}'::uuid[] OR EXISTS (SELECT 1 FROM public.stories WHERE id = single_id)
     OR (SELECT mux_status FROM public.story_uploads WHERE id = single_id) <> 'errored'
     OR (SELECT status FROM public.story_mux_segments WHERE story_id = single_id) <> 'errored' THEN
    RAISE EXCEPTION 'One segment over 30 minutes must error the upload';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS 0020 enforces the 30 minute cap on the sum of segment durations'; END $$;

-- Reservations prepared before 0020 (null count) and one-segment uploads still publish.
DO $$
DECLARE
  shelf constant uuid := '00000000-0000-4000-8000-000000000010';
  old_id uuid; one_id uuid;
  linked uuid[]; denied boolean;
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  SET LOCAL ROLE authenticated;
  old_id := public.begin_story_upload(shelf, 'synthetic-seg-old-reservation');
  PERFORM public.prepare_mux_story_upload(old_id, ARRAY[shelf], 'Synthetic old');
  one_id := public.begin_story_upload(shelf, 'synthetic-seg-one');
  PERFORM public.prepare_mux_story_upload(one_id, ARRAY[shelf], 'Synthetic one', NULL, NULL, NULL, NULL, 1);
  RESET ROLE;
  -- The old single-asset binding lives on the reservation, like before 0020.
  UPDATE public.story_uploads SET mux_upload_id = 'synthetic-old-upload' WHERE id = old_id;
  INSERT INTO public.story_mux_segments (story_id, segment_index, mux_upload_id)
    VALUES (one_id, 0, 'synthetic-one-upload-0');

  -- A bare event finalizes a null-count reservation (the old call shape); segment fields do not apply to it.
  SET LOCAL ROLE service_role;
  denied := false;
  BEGIN
    PERFORM public.finalize_mux_story_upload('synthetic-event-old-index', 'synthetic-old-upload',
      'synthetic-old-asset', 'syntheticOldPlayback', old_id, 1, 10.0);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A single-asset reservation must reject a segment index other than 0'; END IF;
  linked := public.finalize_mux_story_upload('synthetic-event-old', 'synthetic-old-upload',
    'synthetic-old-asset', 'syntheticOldPlayback', old_id);
  RESET ROLE;
  IF linked IS DISTINCT FROM ARRAY[shelf]
     OR (SELECT media_provider FROM public.stories WHERE id = old_id) <> 'mux'
     OR (SELECT mux_asset_id FROM public.recordings WHERE story_id = old_id) <> 'synthetic-old-asset'
     OR (SELECT mux_playback_id FROM public.recordings WHERE story_id = old_id) <> 'syntheticOldPlayback'
     OR (SELECT mux_status FROM public.story_uploads WHERE id = old_id) <> 'ready'
     OR (SELECT mux_asset_id FROM public.story_uploads WHERE id = old_id) <> 'synthetic-old-asset' THEN
    RAISE EXCEPTION 'A reservation prepared before 0020 must still finalize with a recordings row';
  END IF;
  -- The old failure shape still fails a null-count reservation only for its bound upload.
  -- (Covered for a published Story: it is left alone.)
  SET LOCAL ROLE service_role;
  PERFORM public.fail_mux_story_upload('synthetic-event-old-fail', 'synthetic-old-upload',
    'synthetic-old-asset', old_id);
  RESET ROLE;
  IF (SELECT mux_status FROM public.story_uploads WHERE id = old_id) <> 'ready' THEN
    RAISE EXCEPTION 'The old failure shape must not undo a published Story';
  END IF;

  -- A one-segment upload publishes at once and also gets the classic recordings row.
  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-one', 'synthetic-one-upload-0',
    'synthetic-one-asset', 'syntheticOnePlayback', one_id, 0, 42.5);
  RESET ROLE;
  IF linked IS DISTINCT FROM ARRAY[shelf]
     OR NOT EXISTS (SELECT 1 FROM public.stories WHERE id = one_id AND media_provider = 'mux')
     OR (SELECT mux_asset_id FROM public.recordings WHERE story_id = one_id) <> 'synthetic-one-asset'
     OR (SELECT mux_playback_id FROM public.recordings WHERE story_id = one_id) <> 'syntheticOnePlayback'
     OR (SELECT mux_status FROM public.story_uploads WHERE id = one_id) <> 'ready' THEN
    RAISE EXCEPTION 'A one-segment upload must publish through the same path with a recordings row';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS 0020 keeps single-asset and one-segment reservations publishing'; END $$;

-- Table constraints and cleanup of abandoned uploads.
DO $$
DECLARE
  shelf constant uuid := '00000000-0000-4000-8000-000000000010';
  abandoned_id uuid; denied boolean;
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  SET LOCAL ROLE authenticated;
  abandoned_id := public.begin_story_upload(shelf, 'synthetic-seg-abandoned');
  PERFORM public.prepare_mux_story_upload(abandoned_id, ARRAY[shelf], NULL, NULL, NULL, NULL, NULL, 2);
  RESET ROLE;
  INSERT INTO public.story_mux_segments (story_id, segment_index, mux_upload_id, mux_asset_id) VALUES
    (abandoned_id, 0, 'synthetic-abandoned-upload-0', 'synthetic-abandoned-asset-0'),
    (abandoned_id, 1, 'synthetic-abandoned-upload-1', NULL);

  denied := false;
  BEGIN
    INSERT INTO public.story_mux_segments (story_id, segment_index, mux_upload_id)
      VALUES (abandoned_id, 20, 'synthetic-abandoned-upload-20');
  EXCEPTION WHEN check_violation THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A segment index above 19 must be rejected'; END IF;
  denied := false;
  BEGIN
    INSERT INTO public.story_mux_segments (story_id, segment_index, mux_upload_id)
      VALUES (abandoned_id, 0, 'synthetic-abandoned-upload-dup');
  EXCEPTION WHEN unique_violation THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A segment index may be bound only once per reservation'; END IF;
  denied := false;
  BEGIN
    UPDATE public.story_mux_segments SET status = 'ready'
      WHERE story_id = abandoned_id AND segment_index = 1;
  EXCEPTION WHEN check_violation THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A ready segment must carry its asset, playback id and duration'; END IF;

  -- The expiry sweep queues the abandoned reservation; story-cleanup then reads its
  -- segments (all assets and uploads) before finish_story_deletion drops the reservation.
  UPDATE public.story_uploads SET expires_at = now() - interval '1 minute' WHERE id = abandoned_id;
  PERFORM private.enqueue_expired_story_uploads();
  IF NOT EXISTS (SELECT 1 FROM public.story_deletions d
                 WHERE d.story_id = abandoned_id AND d.reason = 'reservation_expired') THEN
    RAISE EXCEPTION 'An expired multi-segment reservation must be queued for cleanup';
  END IF;
  SET LOCAL ROLE service_role;
  IF (SELECT count(*) FROM public.story_mux_segments WHERE story_id = abandoned_id) <> 2 THEN
    RAISE EXCEPTION 'Cleanup must still see the segments of an expired reservation';
  END IF;
  RESET ROLE;

  -- Dropping the reservation removes its segment rows.
  DELETE FROM public.story_deletions WHERE story_id = abandoned_id;
  DELETE FROM public.story_uploads WHERE id = abandoned_id;
  IF EXISTS (SELECT 1 FROM public.story_mux_segments WHERE story_id = abandoned_id) THEN
    RAISE EXCEPTION 'Segment rows must be removed with their reservation';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS 0020 queues expired multi-segment reservations and cascades segment rows'; END $$;
ROLLBACK;
