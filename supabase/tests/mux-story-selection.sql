\set ON_ERROR_STOP on

-- Migration 0019: Book Reading / Personal selection on the Mux path.
-- Synthetic accounts, titles and provider ids only; no bytes or provider calls.
-- Covers prepare_mux_story_upload (stores a normalized selection on the
-- reservation) and finalize_mux_story_upload (writes it onto the Story).
BEGIN;

DO $$
DECLARE
  -- Migrations 0020 and 0027 widen prepare_mux_story_upload (segment count, then story note).
  new_sig constant text := 'public.prepare_mux_story_upload(uuid,uuid[],text,text,text,text,text,integer,text)';
  fin_sig constant text := 'public.finalize_mux_story_upload(text,text,text,text,uuid,integer,double precision)';
BEGIN
  IF to_regprocedure('public.prepare_mux_story_upload(uuid,uuid[],text)') IS NOT NULL
     OR to_regprocedure('public.prepare_mux_story_upload(uuid,uuid[],text,text,text,text,text)') IS NOT NULL
     OR to_regprocedure('public.prepare_mux_story_upload(uuid,uuid[],text,text,text,text,text,integer)') IS NOT NULL
     OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'prepare_mux_story_upload') <> 1
     OR to_regprocedure(new_sig) IS NULL
     OR NOT has_function_privilege('authenticated', new_sig, 'EXECUTE')
     OR has_function_privilege('anon', new_sig, 'EXECUTE')
     OR has_function_privilege('public', new_sig, 'EXECUTE')
     OR NOT (SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
         FROM pg_proc p WHERE p.oid = to_regprocedure(new_sig)) THEN
    RAISE EXCEPTION 'prepare_mux_story_upload must have one SECURITY DEFINER signature, for authenticated only';
  END IF;
  IF to_regprocedure(fin_sig) IS NULL
     OR has_function_privilege('authenticated', fin_sig, 'EXECUTE')
     OR has_function_privilege('anon', fin_sig, 'EXECUTE')
     OR has_function_privilege('public', fin_sig, 'EXECUTE')
     OR NOT has_function_privilege('service_role', fin_sig, 'EXECUTE')
     OR NOT (SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
         FROM pg_proc p WHERE p.oid = to_regprocedure(fin_sig)) THEN
    RAISE EXCEPTION 'finalize_mux_story_upload must stay SECURITY DEFINER and service_role only';
  END IF;
  IF has_function_privilege('authenticated', 'private.normalize_story_selection(text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'private.normalize_story_selection(text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'The selection helper must not be callable by clients';
  END IF;
  IF has_column_privilege('authenticated', 'public.story_uploads', 'mux_story_type', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.story_uploads', 'mux_book_title', 'INSERT')
     OR has_column_privilege('authenticated', 'public.story_uploads', 'mux_prompt', 'UPDATE') THEN
    RAISE EXCEPTION 'Clients must not write the Mux selection columns';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS 0019 replaces prepare_mux_story_upload without an ambiguous overload and keeps grants'; END $$;

DO $$
DECLARE
  shelf constant uuid := '00000000-0000-4000-8000-000000000010';
  book_id uuid; personal_id uuid; plain_id uuid; bad_id uuid; long_id uuid;
  denied boolean; story public.stories%rowtype; res public.story_uploads%rowtype; linked uuid[];
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  SET LOCAL ROLE authenticated;

  -- Book Reading: normalized selection is stored on the reservation; prompt is ignored.
  book_id := public.begin_story_upload(shelf, 'synthetic-mux-selection-book');
  PERFORM public.prepare_mux_story_upload(book_id, ARRAY[shelf], 'Synthetic title',
    'book-reading', E'  Synthetic\tBook   Title\n', '  Sample Author ', 'Ignored prompt for a Book');
  SELECT * INTO res FROM public.story_uploads WHERE id = book_id;
  IF res.mux_story_type IS DISTINCT FROM 'book-reading'
     OR res.mux_book_title IS DISTINCT FROM 'Synthetic Book Title'
     OR res.mux_author IS DISTINCT FROM 'Sample Author'
     OR res.mux_prompt IS NOT NULL
     OR res.mux_story_title IS DISTINCT FROM 'Synthetic title'
     OR res.mux_target_bookshelf_ids IS DISTINCT FROM ARRAY[shelf] THEN
    RAISE EXCEPTION 'Book selection must be stored and normalized: % / % / % / %',
      res.mux_story_type, res.mux_book_title, res.mux_author, res.mux_prompt;
  END IF;

  -- First prepared selection wins on retry; a different title is still rejected.
  PERFORM public.prepare_mux_story_upload(book_id, ARRAY[shelf], 'Synthetic title',
    'personal', 'Other Book', 'Other Author', 'Other prompt');
  SELECT * INTO res FROM public.story_uploads WHERE id = book_id;
  IF res.mux_story_type <> 'book-reading' OR res.mux_book_title <> 'Synthetic Book Title'
     OR res.mux_author <> 'Sample Author' OR res.mux_prompt IS NOT NULL THEN
    RAISE EXCEPTION 'A retry must not change the first prepared selection';
  END IF;
  denied := false;
  BEGIN
    PERFORM public.prepare_mux_story_upload(book_id, ARRAY[shelf], 'Different title', 'book-reading', 'Synthetic Book Title');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A changed title after setup must stay denied'; END IF;

  -- Personal: prompt stored, Book fields ignored.
  personal_id := public.begin_story_upload(shelf, 'synthetic-mux-selection-personal');
  PERFORM public.prepare_mux_story_upload(personal_id, ARRAY[shelf], NULL,
    'personal', 'Ignored Book', 'Ignored Author', '  A synthetic prompt  ');
  SELECT * INTO res FROM public.story_uploads WHERE id = personal_id;
  IF res.mux_story_type <> 'personal' OR res.mux_book_title IS NOT NULL OR res.mux_author IS NOT NULL
     OR res.mux_prompt IS DISTINCT FROM 'A synthetic prompt' THEN
    RAISE EXCEPTION 'Personal selection must keep the prompt and ignore Book fields';
  END IF;

  -- Callers without selection arguments (the 0013 shape) still prepare a personal Story.
  plain_id := public.begin_story_upload(shelf, 'synthetic-mux-selection-plain');
  PERFORM public.prepare_mux_story_upload(plain_id, ARRAY[shelf], 'Synthetic plain');
  SELECT * INTO res FROM public.story_uploads WHERE id = plain_id;
  IF res.mux_story_type <> 'personal' OR res.mux_book_title IS NOT NULL OR res.mux_author IS NOT NULL
     OR res.mux_prompt IS NOT NULL THEN
    RAISE EXCEPTION 'Prepare without selection arguments must default to personal';
  END IF;

  -- Invalid type and over-long details are rejected and leave the reservation unprepared.
  bad_id := public.begin_story_upload(shelf, 'synthetic-mux-selection-invalid');
  denied := false;
  BEGIN
    PERFORM public.prepare_mux_story_upload(bad_id, ARRAY[shelf], NULL, 'podcast');
  EXCEPTION WHEN invalid_parameter_value THEN denied := true;
  END;
  IF NOT denied OR (SELECT mux_target_bookshelf_ids FROM public.story_uploads WHERE id = bad_id) IS NOT NULL THEN
    RAISE EXCEPTION 'An invalid story type must be rejected before the reservation is prepared';
  END IF;
  long_id := public.begin_story_upload(shelf, 'synthetic-mux-selection-long');
  denied := false;
  BEGIN
    PERFORM public.prepare_mux_story_upload(long_id, ARRAY[shelf], NULL, 'book-reading', repeat('x', 201));
  EXCEPTION WHEN invalid_parameter_value THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'An over-long Book title must be rejected'; END IF;
  denied := false;
  BEGIN
    PERFORM public.prepare_mux_story_upload(long_id, ARRAY[shelf], NULL, 'personal', NULL, NULL, repeat('y', 201));
  EXCEPTION WHEN invalid_parameter_value THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'An over-long prompt must be rejected'; END IF;

  -- Clients can never finalize.
  denied := false;
  BEGIN
    PERFORM public.finalize_mux_story_upload('synthetic-event-denied', 'synthetic-upload-book',
      'synthetic-asset-book', 'syntheticPlaybackBook', book_id);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated must not execute finalize_mux_story_upload'; END IF;

  -- Bind synthetic Mux upload ids as the server would, then finalize as service_role.
  RESET ROLE;
  UPDATE public.story_uploads SET mux_upload_id = 'synthetic-upload-book' WHERE id = book_id;
  UPDATE public.story_uploads SET mux_upload_id = 'synthetic-upload-personal' WHERE id = personal_id;
  UPDATE public.story_uploads SET mux_upload_id = 'synthetic-upload-plain' WHERE id = plain_id;

  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-book', 'synthetic-upload-book',
    'synthetic-asset-book', 'syntheticPlaybackBook', book_id);
  RESET ROLE;
  SELECT * INTO story FROM public.stories WHERE id = book_id;
  IF linked IS DISTINCT FROM ARRAY[shelf] OR story.story_type <> 'book-reading'
     OR story.book_title IS DISTINCT FROM 'Synthetic Book Title'
     OR story.author IS DISTINCT FROM 'Sample Author' OR story.prompt IS NOT NULL
     OR story.title IS DISTINCT FROM 'Synthetic title' OR story.media_provider <> 'mux'
     OR story.media_paths IS NOT NULL THEN
    RAISE EXCEPTION 'Mux Book Story must carry the prepared selection: % / % / % / %',
      story.story_type, story.book_title, story.author, story.prompt;
  END IF;

  -- A webhook retry is idempotent and does not rewrite the Story.
  SET LOCAL ROLE service_role;
  linked := public.finalize_mux_story_upload('synthetic-event-book-retry', 'synthetic-upload-book',
    'synthetic-asset-book', 'syntheticPlaybackBook', book_id);
  RESET ROLE;
  SELECT * INTO story FROM public.stories WHERE id = book_id;
  IF linked IS DISTINCT FROM ARRAY[shelf] OR story.story_type <> 'book-reading'
     OR story.book_title <> 'Synthetic Book Title' THEN
    RAISE EXCEPTION 'A finalize retry must keep the first selection';
  END IF;

  SET LOCAL ROLE service_role;
  PERFORM public.finalize_mux_story_upload('synthetic-event-personal', 'synthetic-upload-personal',
    'synthetic-asset-personal', 'syntheticPlaybackPersonal', personal_id);
  RESET ROLE;
  SELECT * INTO story FROM public.stories WHERE id = personal_id;
  IF story.story_type <> 'personal' OR story.book_title IS NOT NULL OR story.author IS NOT NULL
     OR story.prompt IS DISTINCT FROM 'A synthetic prompt' OR story.media_provider <> 'mux' THEN
    RAISE EXCEPTION 'Mux Personal Story must carry the prompt only';
  END IF;

  SET LOCAL ROLE service_role;
  PERFORM public.finalize_mux_story_upload('synthetic-event-plain', 'synthetic-upload-plain',
    'synthetic-asset-plain', 'syntheticPlaybackPlain', plain_id);
  RESET ROLE;
  SELECT * INTO story FROM public.stories WHERE id = plain_id;
  IF story.story_type <> 'personal' OR story.book_title IS NOT NULL OR story.author IS NOT NULL
     OR story.prompt IS NOT NULL OR story.title IS DISTINCT FROM 'Synthetic plain' THEN
    RAISE EXCEPTION 'A reservation without selection must publish a personal Story';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS 0019 stores, normalizes and finalizes the Mux Book/Personal selection with first-wins retries'; END $$;

-- A Reader without a reservation cannot prepare, even with selection arguments.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.prepare_mux_story_upload(gen_random_uuid(),
      ARRAY['00000000-0000-4000-8000-000000000010'::uuid], NULL, 'book-reading', 'Synthetic Book');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'prepare without a reservation must stay denied with selection arguments'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'PASS 0019 keeps reservation authorization'; END $$;
ROLLBACK;
