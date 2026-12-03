\set ON_ERROR_STOP on

-- Migration 0018: Book Reading / Personal Story selection on publish.
-- Synthetic accounts, titles and media paths only; no bytes or provider calls.
BEGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;

DO $$
BEGIN
  IF to_regprocedure('public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text)') IS NOT NULL
     OR NOT has_function_privilege('authenticated',
       'public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text,text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('anon',
       'public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text,text,text,text,text)', 'EXECUTE')
     OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'publish_story_upload_to_bookshelves') <> 1
     OR NOT (SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
         FROM pg_proc p WHERE p.oid = 'public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text,text,text,text,text)'::regprocedure) THEN
    RAISE EXCEPTION '0018 must replace the publish RPC with one SECURITY DEFINER signature for authenticated only';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS 0018 replaces the publish RPC without an ambiguous overload'; END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE
  shelf constant uuid := '00000000-0000-4000-8000-000000000010';
  book_id uuid; personal_id uuid; old_id uuid; legacy_id uuid; bad_id uuid; long_id uuid;
  paths text[]; linked uuid[]; denied boolean; story public.stories%rowtype;
BEGIN
  -- Book Reading: type, trimmed Book title and author are stored; prompt is ignored.
  book_id := public.begin_story_upload(shelf, 'synthetic-selection-book');
  paths := ARRAY[shelf::text || '/' || book_id::text || '/0000.mp4'];
  INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', paths[1]);
  linked := public.publish_story_upload_to_bookshelves(book_id, paths, ARRAY[shelf], 'Synthetic title', NULL,
    'book-reading', E'  Synthetic\tBook   Title\n', '  Sample Author ', 'Ignored prompt for a Book');
  SELECT * INTO story FROM public.stories WHERE id = book_id;
  IF linked IS DISTINCT FROM ARRAY[shelf] OR story.story_type <> 'book-reading'
     OR story.book_title IS DISTINCT FROM 'Synthetic Book Title'
     OR story.author IS DISTINCT FROM 'Sample Author'
     OR story.prompt IS NOT NULL OR story.title IS DISTINCT FROM 'Synthetic title' THEN
    RAISE EXCEPTION 'Book metadata must be stored and normalized: % / % / % / %',
      story.story_type, story.book_title, story.author, story.prompt;
  END IF;

  -- First published metadata wins on retry, like the title.
  linked := public.publish_story_upload_to_bookshelves(book_id, paths, ARRAY[shelf], 'Ignored retry title', NULL,
    'personal', 'Other Book', 'Other Author', 'Other prompt');
  SELECT * INTO story FROM public.stories WHERE id = book_id;
  IF linked IS DISTINCT FROM ARRAY[shelf] OR story.story_type <> 'book-reading'
     OR story.book_title <> 'Synthetic Book Title' OR story.author <> 'Sample Author'
     OR story.prompt IS NOT NULL OR story.title <> 'Synthetic title' THEN
    RAISE EXCEPTION 'A retry must not change the first published selection';
  END IF;

  -- Personal: prompt is stored; Book fields are ignored.
  personal_id := public.begin_story_upload(shelf, 'synthetic-selection-personal');
  paths := ARRAY[shelf::text || '/' || personal_id::text || '/0000.mp4'];
  INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', paths[1]);
  PERFORM public.publish_story_upload_to_bookshelves(personal_id, paths, ARRAY[shelf], NULL, NULL,
    'personal', 'Ignored Book', 'Ignored Author', '  A synthetic prompt  ');
  SELECT * INTO story FROM public.stories WHERE id = personal_id;
  IF story.story_type <> 'personal' OR story.book_title IS NOT NULL OR story.author IS NOT NULL
     OR story.prompt IS DISTINCT FROM 'A synthetic prompt' THEN
    RAISE EXCEPTION 'Personal Stories must keep the prompt and ignore Book fields';
  END IF;

  -- Old callers (five arguments, and the legacy single-shelf RPC) still publish personal Stories.
  old_id := public.begin_story_upload(shelf, 'synthetic-selection-old-caller');
  paths := ARRAY[shelf::text || '/' || old_id::text || '/0000.mp4'];
  INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', paths[1]);
  PERFORM public.publish_story_upload_to_bookshelves(old_id, paths, ARRAY[shelf], 'Synthetic old caller', NULL);
  SELECT * INTO story FROM public.stories WHERE id = old_id;
  IF story.story_type <> 'personal' OR story.book_title IS NOT NULL OR story.author IS NOT NULL
     OR story.prompt IS NOT NULL OR story.title <> 'Synthetic old caller' THEN
    RAISE EXCEPTION 'Callers without selection arguments must still publish personal Stories';
  END IF;
  legacy_id := public.begin_story_upload(shelf, 'synthetic-selection-legacy');
  paths := ARRAY[shelf::text || '/' || legacy_id::text || '/0000.mp4'];
  INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', paths[1]);
  -- Publish in its own statement: a query cannot see rows inserted by a
  -- function it calls, so the row check must run afterwards.
  IF public.publish_story_upload(legacy_id, paths, 'Synthetic legacy') IS DISTINCT FROM legacy_id THEN
    RAISE EXCEPTION 'The legacy single-shelf publish RPC must return the Story id';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = legacy_id AND story_type = 'personal') THEN
    RAISE EXCEPTION 'The legacy single-shelf publish RPC must keep working';
  END IF;

  -- Invalid story_type is rejected before any Story row exists and the reservation stays usable.
  bad_id := public.begin_story_upload(shelf, 'synthetic-selection-invalid');
  paths := ARRAY[shelf::text || '/' || bad_id::text || '/0000.mp4'];
  INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', paths[1]);
  denied := false;
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(bad_id, paths, ARRAY[shelf], NULL, NULL, 'podcast');
  EXCEPTION WHEN invalid_parameter_value THEN denied := true;
  END;
  IF NOT denied OR EXISTS (SELECT 1 FROM public.stories WHERE id = bad_id) THEN
    RAISE EXCEPTION 'An invalid story_type must be rejected without creating a Story';
  END IF;
  PERFORM public.publish_story_upload_to_bookshelves(bad_id, paths, ARRAY[shelf], NULL, NULL, NULL);
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = bad_id AND story_type = 'personal') THEN
    RAISE EXCEPTION 'An explicit NULL story_type must default to personal';
  END IF;

  -- Over-long details are rejected rather than silently truncated.
  long_id := public.begin_story_upload(shelf, 'synthetic-selection-long');
  paths := ARRAY[shelf::text || '/' || long_id::text || '/0000.mp4'];
  INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', paths[1]);
  denied := false;
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(long_id, paths, ARRAY[shelf], NULL, NULL,
      'book-reading', repeat('x', 201), NULL, NULL);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true;
  END;
  IF NOT denied OR EXISTS (SELECT 1 FROM public.stories WHERE id = long_id) THEN
    RAISE EXCEPTION 'An over-long Book title must be rejected';
  END IF;
  denied := false;
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(long_id, paths, ARRAY[shelf], NULL, NULL,
      'personal', NULL, NULL, repeat('y', 201));
  EXCEPTION WHEN invalid_parameter_value THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'An over-long prompt must be rejected'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'PASS 0018 stores Book/Personal selection, validates it, keeps first-wins retries and old callers'; END $$;

-- An unrelated Reader still cannot publish through the new signature.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(gen_random_uuid(),
      ARRAY['00000000-0000-4000-8000-000000000010/x/0000.mp4'],
      ARRAY['00000000-0000-4000-8000-000000000010'::uuid], NULL, NULL, 'book-reading', 'Synthetic Book', NULL, NULL);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A publish without a reservation must stay denied with selection arguments'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'PASS 0018 keeps reservation authorization'; END $$;
ROLLBACK;
