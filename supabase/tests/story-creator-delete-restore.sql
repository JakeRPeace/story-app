\set ON_ERROR_STOP on

-- Synthetic any-role creator deletion, visibility, audit, list, and requeue cases.
BEGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'parent-b@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'reader-b@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'removed-creator@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'removed-link-creator@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000201', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000202', 'reader', 'active'),
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000203', 'reader', 'active'),
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000204', 'reader', 'active')
ON CONFLICT (bookshelf_id, user_id) DO UPDATE SET role = excluded.role, status = excluded.status;

INSERT INTO public.stories (id, created_by, story_type, title, book_title, prompt, media_paths)
VALUES
  ('20000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', 'personal', 'Parent Story A', null, null, ARRAY['00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000101/0000.mp4']),
  ('20000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000002', 'personal', null, null, null, ARRAY['00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000102/0000.mp4']),
  ('20000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000001', 'personal', 'Parent Story B', null, null, ARRAY['00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000103/0000.mp4']),
  ('20000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-000000000203', 'personal', 'Removed Creator Story', null, null, ARRAY['00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000104/0000.mp4']),
  ('20000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-000000000204', 'personal', 'Removed Link Story', null, null, ARRAY['00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000105/0000.mp4']),
  ('20000000-0000-4000-8000-000000000106', '00000000-0000-4000-8000-000000000001', 'personal', 'Expired Story', null, null, ARRAY['00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000106/0000.mp4']),
  ('20000000-0000-4000-8000-000000000107', '00000000-0000-4000-8000-000000000001', 'personal', 'Claimed Story', null, null, ARRAY['00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000107/0000.mp4']),
  ('20000000-0000-4000-8000-000000000108', '00000000-0000-4000-8000-000000000001', 'personal', 'Leased Story', null, null, ARRAY['00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000108/0000.mp4']),
  ('20000000-0000-4000-8000-000000000109', '00000000-0000-4000-8000-000000000002', 'personal', 'Visible Again Story', null, null, ARRAY['00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4']),
  ('20000000-0000-4000-8000-000000000110', '00000000-0000-4000-8000-000000000001', 'personal', 'Requested By Guard Story', null, null, ARRAY['00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000110/0000.mp4']),
  ('20000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000001', 'book-reading', '   ', '  The Test Book  ', null, null),
  ('20000000-0000-4000-8000-000000000112', '00000000-0000-4000-8000-000000000001', 'book-reading', '  ', E' \t\001\n ', 'Prompt ignored because this is a Book', null),
  ('20000000-0000-4000-8000-000000000113', '00000000-0000-4000-8000-000000000001', 'book-reading', '  The   Test Story  ', '  Other Book  ', 'Ignored Book Prompt', null),
  ('20000000-0000-4000-8000-000000000114', '00000000-0000-4000-8000-000000000001', 'personal', '  ', null, '  A personal   prompt  ', null),
  ('20000000-0000-4000-8000-000000000115', '00000000-0000-4000-8000-000000000001', 'personal', '  ', '  Ignored Book Title  ', E' \t\001\n ', null),
  ('20000000-0000-4000-8000-000000000116', '00000000-0000-4000-8000-000000000001', 'personal', E' \t ', 'Ignored Personal Book Title', E'  A\t personal\nprompt\001 with\rcontrol  ', null),
  ('20000000-0000-4000-8000-000000000117', '00000000-0000-4000-8000-000000000001', 'personal', ' ', 'Ignored Personal Book Title', pg_catalog.repeat('x', 59) || ' tail', null),
  ('20000000-0000-4000-8000-000000000118', '00000000-0000-4000-8000-000000000001', 'book-reading', E' \t ', E'  The\t book\n read\001 aloud  ', 'Ignored Book Prompt', null),
  ('20000000-0000-4000-8000-000000000119', '00000000-0000-4000-8000-000000000001', 'book-reading', ' ', pg_catalog.repeat('b', 59) || ' tail', 'Ignored Book Prompt', null),
  ('20000000-0000-4000-8000-000000000120', '00000000-0000-4000-8000-000000000001', 'personal', ' ', 'Ignored Personal Book Title', pg_catalog.repeat('p', 60) || ' tail', null),
  ('20000000-0000-4000-8000-000000000121', '00000000-0000-4000-8000-000000000001', 'book-reading', ' ', pg_catalog.repeat('q', 60) || ' tail', 'Ignored Book Prompt', null),
  ('20000000-0000-4000-8000-000000000122', '00000000-0000-4000-8000-000000000001', 'personal', null, null, pg_catalog.repeat('😀', 61), null)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
SELECT ids.story_id, '00000000-0000-4000-8000-000000000010'::uuid
FROM (VALUES
  ('20000000-0000-4000-8000-000000000101'::uuid),
  ('20000000-0000-4000-8000-000000000102'::uuid),
  ('20000000-0000-4000-8000-000000000103'::uuid),
  ('20000000-0000-4000-8000-000000000104'::uuid),
  ('20000000-0000-4000-8000-000000000105'::uuid),
  ('20000000-0000-4000-8000-000000000106'::uuid),
  ('20000000-0000-4000-8000-000000000107'::uuid),
  ('20000000-0000-4000-8000-000000000108'::uuid),
  ('20000000-0000-4000-8000-000000000109'::uuid),
  ('20000000-0000-4000-8000-000000000110'::uuid),
  ('20000000-0000-4000-8000-000000000122'::uuid)
) AS ids(story_id)
ON CONFLICT (story_id, bookshelf_id) DO NOTHING;

-- Media authorization resolves the object path through its Story reservation.
INSERT INTO public.story_uploads (id, reader_id, bookshelf_id, submission_id, mux_upload_id, mux_asset_id)
VALUES ('20000000-0000-4000-8000-000000000109', '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000010', 'creator-delete-restore-109', null, null);

INSERT INTO storage.objects (bucket_id, name)
SELECT 'story-media', '00000000-0000-4000-8000-000000000010/' || ids.story_id::text || '/0000.mp4'
FROM (VALUES
  ('20000000-0000-4000-8000-000000000101'::uuid),
  ('20000000-0000-4000-8000-000000000102'::uuid),
  ('20000000-0000-4000-8000-000000000103'::uuid),
  ('20000000-0000-4000-8000-000000000109'::uuid),
  ('20000000-0000-4000-8000-000000000110'::uuid)
) AS ids(story_id);

-- Parent-created Stories and Reader-created Stories can both be deleted and restored.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SELECT public.request_story_deletion('20000000-0000-4000-8000-000000000101');
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
DECLARE requested timestamptz; due timestamptz;
BEGIN
  SELECT requested_at, next_attempt_at INTO requested, due FROM public.story_deletions
    WHERE story_id = '20000000-0000-4000-8000-000000000101';
  IF NOT FOUND OR due < requested + interval '720 hours' THEN
    RAISE EXCEPTION 'A Parent creator must receive a full 30-day restore window';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
INSERT INTO public.story_deletions (id, story_id, requested_by, reason, status, requested_at, next_attempt_at)
VALUES
  ('30000000-0000-4000-8000-000000000208', '20000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000209', '20000000-0000-4000-8000-000000000112', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000212', '20000000-0000-4000-8000-000000000113', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000213', '20000000-0000-4000-8000-000000000114', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000214', '20000000-0000-4000-8000-000000000115', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000215', '20000000-0000-4000-8000-000000000116', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000216', '20000000-0000-4000-8000-000000000117', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000217', '20000000-0000-4000-8000-000000000118', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000218', '20000000-0000-4000-8000-000000000119', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000220', '20000000-0000-4000-8000-000000000120', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000221', '20000000-0000-4000-8000-000000000121', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours'),
  ('30000000-0000-4000-8000-000000000222', '20000000-0000-4000-8000-000000000122', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now() + interval '720 hours');
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE rows_found integer; fields text[]; book_title text; untitled text; trimmed_title text;
  personal_prompt text; personal_untitled text; personal_normalized text; personal_capped text;
  book_normalized text; book_capped text; personal_sixty text; book_sixty text; personal_multibyte text;
BEGIN
  SELECT count(*) INTO rows_found FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000101';
  SELECT array_agg(key ORDER BY key) INTO fields
    FROM (
      SELECT * FROM public.list_my_story_deletions()
      WHERE story_id = '20000000-0000-4000-8000-000000000101'
    ) row_value,
      lateral jsonb_object_keys(to_jsonb(row_value)) AS keys(key);
  IF rows_found <> 1 OR fields <> ARRAY['requested_at', 'restore_until', 'story_id', 'title']::text[] THEN
    RAISE EXCEPTION 'The deletion list must return only the four approved fields';
  END IF;
  SELECT title INTO book_title FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000111';
  SELECT title INTO untitled FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000112';
  SELECT title INTO trimmed_title FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000113';
  SELECT title INTO personal_prompt FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000114';
  SELECT title INTO personal_untitled FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000115';
  SELECT title INTO personal_normalized FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000116';
  SELECT title INTO personal_capped FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000117';
  SELECT title INTO book_normalized FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000118';
  SELECT title INTO book_capped FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000119';
  SELECT title INTO personal_sixty FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000120';
  SELECT title INTO book_sixty FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000121';
  SELECT title INTO personal_multibyte FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000122';
  IF book_title <> 'The Test Book' OR untitled <> 'Untitled Story'
     OR trimmed_title <> 'The Test Story' OR personal_prompt <> 'A personal prompt'
     OR personal_untitled <> 'Untitled Story'
     OR personal_normalized <> 'A personal prompt with control'
     OR personal_capped <> pg_catalog.repeat('x', 59)
     OR book_normalized <> 'The book read aloud'
     OR book_capped <> pg_catalog.repeat('b', 59)
     OR personal_sixty <> pg_catalog.repeat('p', 60)
     OR book_sixty <> pg_catalog.repeat('q', 60) THEN
    RAISE EXCEPTION 'Deleted Story titles must normalize stored titles and use the matching Story-type fallback';
  END IF;
  IF personal_multibyte IS DISTINCT FROM pg_catalog.repeat('😀', 60)
     OR pg_catalog.char_length(personal_multibyte) IS DISTINCT FROM 60
     OR pg_catalog.octet_length(personal_multibyte) IS NULL
     OR pg_catalog.octet_length(personal_multibyte) <= 60 THEN
    RAISE EXCEPTION 'Deleted Story title fallback must cap multibyte text at 60 characters, not bytes';
  END IF;
  PERFORM public.restore_story_deletion('20000000-0000-4000-8000-000000000101');
  BEGIN
    PERFORM public.restore_story_deletion('20000000-0000-4000-8000-000000000101');
    RAISE EXCEPTION 'A second restore must be denied';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    IF SQLERRM <> 'Story unavailable' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.story_deletions WHERE story_id = '20000000-0000-4000-8000-000000000101') THEN
    RAISE EXCEPTION 'Parent creator restore must remove the tombstone';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.story_deletion_events
      WHERE story_id = '20000000-0000-4000-8000-000000000101'
        AND actor_id = '00000000-0000-4000-8000-000000000001'
        AND action = 'restored') THEN
    RAISE EXCEPTION 'A creator restore must be audited as restored with its actor';
  END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'creator delete/restore Parent: PASS'; END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE first_id uuid; second_id uuid; rows_found integer;
BEGIN
  first_id := public.request_story_deletion('20000000-0000-4000-8000-000000000102');
  second_id := public.request_story_deletion('20000000-0000-4000-8000-000000000102');
  SELECT count(*) INTO rows_found FROM public.list_my_story_deletions()
    WHERE story_id = '20000000-0000-4000-8000-000000000102';
  IF first_id <> second_id OR rows_found <> 1 THEN
    RAISE EXCEPTION 'Repeated creator requests must reuse exactly one tombstone';
  END IF;
  IF (SELECT count(*) FROM public.list_my_story_deletions()
      WHERE story_id = '20000000-0000-4000-8000-000000000102') <> 1 THEN
    RAISE EXCEPTION 'Reader creator must see only their own deletion row';
  END IF;
  IF EXISTS (SELECT 1 FROM public.list_my_story_deletions()
      WHERE story_id = '20000000-0000-4000-8000-000000000103') THEN
    RAISE EXCEPTION 'Reader creator must not see another creator’s deletion row';
  END IF;
  PERFORM public.restore_story_deletion('20000000-0000-4000-8000-000000000102');
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'creator delete/restore Reader and idempotency: PASS'; END $$;

-- Active non-creators cannot request or restore, regardless of their role.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SELECT public.request_story_deletion('20000000-0000-4000-8000-000000000103');
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$
DECLARE actor uuid; denied boolean; message text;
BEGIN
  FOREACH actor IN ARRAY ARRAY[
    '00000000-0000-4000-8000-000000000201'::uuid,
    '00000000-0000-4000-8000-000000000202'::uuid
  ] LOOP
    PERFORM set_config('request.jwt.claim.sub', actor::text, true);
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', actor, 'role', 'authenticated')::text, true);
    denied := false;
    BEGIN PERFORM public.request_story_deletion('20000000-0000-4000-8000-000000000103');
    EXCEPTION WHEN SQLSTATE '42501' THEN GET STACKED DIAGNOSTICS message = MESSAGE_TEXT; denied := true; END;
    IF NOT denied OR message <> 'Story unavailable' THEN RAISE EXCEPTION 'A non-creator must receive uniform denial'; END IF;
    denied := false;
    BEGIN PERFORM public.restore_story_deletion('20000000-0000-4000-8000-000000000103');
    EXCEPTION WHEN SQLSTATE '42501' THEN GET STACKED DIAGNOSTICS message = MESSAGE_TEXT; denied := true; END;
    IF NOT denied OR message <> 'Story unavailable' THEN RAISE EXCEPTION 'A non-creator restore must receive uniform denial'; END IF;
  END LOOP;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.story_deletions WHERE story_id = '20000000-0000-4000-8000-000000000103') <> 1 THEN
    RAISE EXCEPTION 'Denied non-creator calls must leave the creator tombstone unchanged';
  END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'non-creator Parent and Reader denials: PASS'; END $$;

-- A removed member and a creator with only removed links cannot delete or restore.
UPDATE public.bookshelf_members SET status = 'removed'
  WHERE bookshelf_id = '00000000-0000-4000-8000-000000000010'
    AND user_id = '00000000-0000-4000-8000-000000000203';
UPDATE public.story_bookshelves SET removed_at = now()
  WHERE story_id = '20000000-0000-4000-8000-000000000105';
SET LOCAL ROLE service_role;
INSERT INTO public.story_deletions (story_id, bookshelf_id, requested_by, reason, requested_at, next_attempt_at)
VALUES
  ('20000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000203', 'story_deleted', now(), now() + interval '720 hours'),
  ('20000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000204', 'story_deleted', now(), now() + interval '720 hours');
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$
DECLARE actor uuid; story uuid; denied boolean; message text;
BEGIN
  FOREACH actor IN ARRAY ARRAY[
    '00000000-0000-4000-8000-000000000203'::uuid,
    '00000000-0000-4000-8000-000000000204'::uuid
  ] LOOP
    story := CASE WHEN actor = '00000000-0000-4000-8000-000000000203'::uuid
      THEN '20000000-0000-4000-8000-000000000104'::uuid
      ELSE '20000000-0000-4000-8000-000000000105'::uuid END;
    PERFORM set_config('request.jwt.claim.sub', actor::text, true);
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', actor, 'role', 'authenticated')::text, true);
    denied := false;
    BEGIN PERFORM public.request_story_deletion(story);
    EXCEPTION WHEN SQLSTATE '42501' THEN GET STACKED DIAGNOSTICS message = MESSAGE_TEXT; denied := true; END;
    IF NOT denied OR message <> 'Story unavailable' THEN RAISE EXCEPTION 'An inactive creator must not delete'; END IF;
    denied := false;
    BEGIN PERFORM public.restore_story_deletion(story);
    EXCEPTION WHEN SQLSTATE '42501' THEN GET STACKED DIAGNOSTICS message = MESSAGE_TEXT; denied := true; END;
    IF NOT denied OR message <> 'Story unavailable' THEN RAISE EXCEPTION 'An inactive creator must not restore'; END IF;
  END LOOP;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'removed member and removed link denials: PASS'; END $$;

-- Restore also requires the queue row to have been requested by this creator.
SET LOCAL ROLE service_role;
INSERT INTO public.story_deletions (story_id, bookshelf_id, requested_by, reason, requested_at, next_attempt_at)
VALUES ('20000000-0000-4000-8000-000000000110', '00000000-0000-4000-8000-000000000010',
  '00000000-0000-4000-8000-000000000201', 'story_deleted', now(), now() + interval '720 hours');
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE denied boolean := false; message text;
BEGIN
  BEGIN PERFORM public.restore_story_deletion('20000000-0000-4000-8000-000000000110');
  EXCEPTION WHEN SQLSTATE '42501' THEN GET STACKED DIAGNOSTICS message = MESSAGE_TEXT; denied := true; END;
  IF NOT denied OR message <> 'Story unavailable' THEN RAISE EXCEPTION 'A creator cannot restore another caller’s queue request'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'restore requested_by guard: PASS'; END $$;

-- Restore is closed at day 30 and after either a claim or a live lease.
SET LOCAL ROLE service_role;
INSERT INTO public.story_deletions (story_id, bookshelf_id, requested_by, reason, requested_at, next_attempt_at, claimed_at, lease_until)
VALUES
  ('20000000-0000-4000-8000-000000000106', '00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000001', 'story_deleted', now() - interval '720 hours', now(), null, null),
  ('20000000-0000-4000-8000-000000000107', '00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000001', 'story_deleted', now(), now() + interval '720 hours', now(), null),
  ('20000000-0000-4000-8000-000000000108', '00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000001', 'story_deleted', now(), now() + interval '720 hours', null, now() + interval '5 minutes');
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE story uuid; denied boolean; message text;
BEGIN
  FOREACH story IN ARRAY ARRAY[
    '20000000-0000-4000-8000-000000000106'::uuid,
    '20000000-0000-4000-8000-000000000107'::uuid,
    '20000000-0000-4000-8000-000000000108'::uuid
  ] LOOP
    denied := false;
    BEGIN PERFORM public.restore_story_deletion(story);
    EXCEPTION WHEN SQLSTATE '42501' THEN GET STACKED DIAGNOSTICS message = MESSAGE_TEXT; denied := true; END;
    IF NOT denied OR message <> 'Story unavailable' THEN RAISE EXCEPTION 'Expired, claimed, or leased restore must be denied'; END IF;
  END LOOP;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'restore cutoff and claim/lease guards: PASS'; END $$;

-- Confirm the Story and its media are readable before testing tombstone visibility.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '20000000-0000-4000-8000-000000000109')
     OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
       AND name = '00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4')
     OR NOT private.can_read_story_media('00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4') THEN
    RAISE EXCEPTION 'The creator must read the Story and media before deletion';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000201","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000201';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '20000000-0000-4000-8000-000000000109')
     OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
       AND name = '00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4')
     OR NOT private.can_read_story_media('00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4') THEN
    RAISE EXCEPTION 'An active Parent must read the Story and media before deletion';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000202","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000202';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '20000000-0000-4000-8000-000000000109')
     OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
       AND name = '00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4')
     OR private.can_read_story_media('00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4') THEN
    RAISE EXCEPTION 'A non-creator Reader must remain unable to read the Story and media';
  END IF;
END $$;
RESET ROLE;

-- Pending deletion hides Story rows and media from every shelf member; restore returns access only to permitted viewers.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
SELECT public.request_story_deletion('20000000-0000-4000-8000-000000000109');
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '20000000-0000-4000-8000-000000000109')
     OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
       AND name = '00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4')
     OR private.can_read_story_media('00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4') THEN
    RAISE EXCEPTION 'The creator must not read a pending Story or its media';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000201","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000201';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '20000000-0000-4000-8000-000000000109')
     OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
       AND name = '00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4')
     OR private.can_read_story_media('00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4') THEN
    RAISE EXCEPTION 'A Parent must not read a pending Story or its media';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000202","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000202';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '20000000-0000-4000-8000-000000000109')
     OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
       AND name = '00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4')
     OR private.can_read_story_media('00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4') THEN
    RAISE EXCEPTION 'A Reader must not read a pending Story or its media';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
SELECT public.restore_story_deletion('20000000-0000-4000-8000-000000000109');
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000201","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000201';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '20000000-0000-4000-8000-000000000109')
     OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
       AND name = '00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4')
     OR NOT private.can_read_story_media('00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4') THEN
    RAISE EXCEPTION 'An active Parent regains Story and media access after restore';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '20000000-0000-4000-8000-000000000109')
     OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
       AND name = '00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4')
     OR NOT private.can_read_story_media('00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4') THEN
    RAISE EXCEPTION 'The creator must regain Story and media access after restore';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000202","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000202';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '20000000-0000-4000-8000-000000000109')
     OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
       AND name = '00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4')
     OR private.can_read_story_media('00000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000109/0000.mp4') THEN
    RAISE EXCEPTION 'A non-creator Reader must remain unable to read the restored Story and media';
  END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'pending Story and media visibility: PASS'; END $$;

-- Authenticated only, no client audit access, exact identifier-only schema, and required function security.
DO $$
DECLARE
  columns text[];
  path_config text[];
  worker_function text;
  worker_functions text[] := ARRAY[
    'public.claim_story_deletions(integer)',
    'public.claim_story_deletion(uuid)',
    'public.requeue_story_deletion(uuid)',
    'public.purge_story_deletions(interval)',
    'public.mark_story_deletion_failed(uuid,text)',
    'public.mark_story_deletion_bytes_deleted(uuid)',
    'public.finish_story_deletion(uuid)',
    'public.abandon_exhausted_story_deletions()',
    'public.set_story_deletion_mux_search_page(uuid,integer)',
    'public.enqueue_expired_story_uploads()',
    'public.shared_story_media_paths(uuid,text[])',
    'private.finish_story_deletion(uuid)',
    'private.enqueue_expired_story_uploads()',
    'private.cleanup_expired_story_uploads()'
  ];
BEGIN
  IF has_function_privilege('anon', 'public.request_story_deletion(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.restore_story_deletion(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.list_my_story_deletions()', 'EXECUTE')
     OR has_function_privilege('public', 'public.list_my_story_deletions()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.list_my_story_deletions()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.request_story_deletion(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.restore_story_deletion(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.list_my_story_deletions()', 'EXECUTE') THEN
    RAISE EXCEPTION 'User RPC grants must be authenticated only';
  END IF;
  IF has_table_privilege('anon', 'public.story_deletions', 'SELECT')
     OR has_table_privilege('anon', 'public.story_deletions', 'INSERT')
     OR has_table_privilege('anon', 'public.story_deletions', 'UPDATE')
     OR has_table_privilege('anon', 'public.story_deletions', 'DELETE')
     OR has_table_privilege('authenticated', 'public.story_deletions', 'SELECT')
     OR has_table_privilege('authenticated', 'public.story_deletions', 'INSERT')
     OR has_table_privilege('authenticated', 'public.story_deletions', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.story_deletions', 'DELETE')
     OR has_table_privilege('anon', 'public.story_deletion_events', 'SELECT')
     OR has_table_privilege('anon', 'public.story_deletion_events', 'INSERT')
     OR has_table_privilege('anon', 'public.story_deletion_events', 'UPDATE')
     OR has_table_privilege('anon', 'public.story_deletion_events', 'DELETE')
     OR has_table_privilege('authenticated', 'public.story_deletion_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.story_deletion_events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.story_deletion_events', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.story_deletion_events', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.story_deletions', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.story_deletions', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.story_deletions', 'UPDATE')
     OR NOT has_table_privilege('service_role', 'public.story_deletions', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.story_deletion_events', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.story_deletion_events', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.story_deletion_events', 'UPDATE')
     OR NOT has_table_privilege('service_role', 'public.story_deletion_events', 'DELETE') THEN
    RAISE EXCEPTION 'Deletion queue and audit tables must be service-role only';
  END IF;
  FOREACH worker_function IN ARRAY worker_functions LOOP
    IF has_function_privilege('anon', worker_function, 'EXECUTE')
       OR has_function_privilege('authenticated', worker_function, 'EXECUTE')
       OR NOT has_function_privilege('service_role', worker_function, 'EXECUTE') THEN
      RAISE EXCEPTION 'Deletion worker function must be service-role only: %', worker_function;
    END IF;
  END LOOP;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.story_deletion_events'::regclass) THEN
    RAISE EXCEPTION 'Audit table must force RLS';
  END IF;
  SELECT array_agg(column_name::text ORDER BY ordinal_position) INTO columns
    FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'story_deletion_events';
  IF columns <> ARRAY['id', 'story_id', 'actor_id', 'action', 'at']::text[] THEN
    RAISE EXCEPTION 'Audit table must contain identifiers, action, and timestamp only';
  END IF;
  SELECT p.proconfig INTO path_config FROM pg_proc p
    WHERE p.oid = 'public.request_story_deletion(uuid)'::regprocedure;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.request_story_deletion(uuid)'::regprocedure)
     OR NOT path_config @> ARRAY['search_path=""']::text[] THEN
    RAISE EXCEPTION 'Request function must be SECURITY DEFINER with an empty search_path';
  END IF;
  SELECT p.proconfig INTO path_config FROM pg_proc p
    WHERE p.oid = 'public.restore_story_deletion(uuid)'::regprocedure;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.restore_story_deletion(uuid)'::regprocedure)
     OR NOT path_config @> ARRAY['search_path=""']::text[] THEN
    RAISE EXCEPTION 'Restore function must be SECURITY DEFINER with an empty search_path';
  END IF;
  SELECT p.proconfig INTO path_config FROM pg_proc p
    WHERE p.oid = 'public.list_my_story_deletions()'::regprocedure;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.list_my_story_deletions()'::regprocedure)
     OR NOT path_config @> ARRAY['search_path=""']::text[] THEN
    RAISE EXCEPTION 'List function must be SECURITY DEFINER with an empty search_path';
  END IF;
END $$;

-- Requeue preserves both the 720-hour cutoff and bytes_deleted progress.
SET LOCAL ROLE service_role;
INSERT INTO public.story_deletions (id, story_id, requested_by, reason, status, requested_at, next_attempt_at)
VALUES
  ('30000000-0000-4000-8000-000000000201', '30000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'abandoned', now() - interval '5 days', now()),
  ('30000000-0000-4000-8000-000000000202', '30000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000001', 'last_link_removed', 'abandoned', now() - interval '5 days', now()),
  ('30000000-0000-4000-8000-000000000206', '30000000-0000-4000-8000-000000000206', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'bytes_deleted', now() - interval '5 days', now());
SELECT public.requeue_story_deletion('30000000-0000-4000-8000-000000000201');
SELECT public.requeue_story_deletion('30000000-0000-4000-8000-000000000202');
SELECT public.requeue_story_deletion('30000000-0000-4000-8000-000000000206');
DO $$
DECLARE claimed_ids uuid[];
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.story_deletions d
    WHERE d.id IN ('30000000-0000-4000-8000-000000000201', '30000000-0000-4000-8000-000000000202', '30000000-0000-4000-8000-000000000206')
      AND d.next_attempt_at < d.requested_at + interval '720 hours'
  ) THEN RAISE EXCEPTION 'User deletion requeue must preserve the thirty-day window'; END IF;
  IF (SELECT status FROM public.story_deletions WHERE id = '30000000-0000-4000-8000-000000000206') <> 'bytes_deleted' THEN
    RAISE EXCEPTION 'Requeue must preserve bytes_deleted progress';
  END IF;
  SELECT array_agg(claimed.id) INTO claimed_ids FROM public.claim_story_deletions(100) claimed
    WHERE claimed.id IN ('30000000-0000-4000-8000-000000000201', '30000000-0000-4000-8000-000000000202', '30000000-0000-4000-8000-000000000206');
  IF claimed_ids IS NOT NULL THEN RAISE EXCEPTION 'The sweep must not claim user deletions before day thirty'; END IF;
END $$;

-- Operator queue deletion is distinct from an authenticated restore in the audit.
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT set_config('request.jwt.claim.sub', '', true);
INSERT INTO public.story_deletions (id, story_id, requested_by, reason, status, requested_at, next_attempt_at)
VALUES
  ('30000000-0000-4000-8000-000000000210', '30000000-0000-4000-8000-000000000210', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now(), now()),
  ('30000000-0000-4000-8000-000000000211', '30000000-0000-4000-8000-000000000211', '00000000-0000-4000-8000-000000000001', 'last_link_removed', 'failed', now(), now());
DELETE FROM public.story_deletions
  WHERE id IN ('30000000-0000-4000-8000-000000000210', '30000000-0000-4000-8000-000000000211');
DO $$
BEGIN
  IF (SELECT count(*) FROM public.story_deletion_events
      WHERE story_id IN ('30000000-0000-4000-8000-000000000210', '30000000-0000-4000-8000-000000000211')
        AND action = 'operator_removed' AND actor_id IS NULL) <> 2 THEN
    RAISE EXCEPTION 'Operator removal of pending or failed rows must be audited without an actor';
  END IF;
END $$;

-- Even stale rows whose next_attempt_at is already due stay unclaimable before day thirty.
INSERT INTO public.story_deletions (id, story_id, requested_by, reason, status, requested_at, next_attempt_at)
VALUES
  ('30000000-0000-4000-8000-000000000203', '30000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000001', 'story_deleted', 'pending', now() - interval '5 days', now()),
  ('30000000-0000-4000-8000-000000000204', '30000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000001', 'last_link_removed', 'pending', now() - interval '5 days', now());
DO $$
DECLARE claimed_ids uuid[]; single_count integer;
BEGIN
  SELECT array_agg(claimed.id) INTO claimed_ids FROM public.claim_story_deletions(100) claimed
    WHERE claimed.id IN ('30000000-0000-4000-8000-000000000203', '30000000-0000-4000-8000-000000000204');
  SELECT count(*) INTO single_count FROM public.claim_story_deletion('30000000-0000-4000-8000-000000000203');
  IF claimed_ids IS NOT NULL OR single_count <> 0 THEN
    RAISE EXCEPTION 'Bulk and single claims must enforce the user-deletion cutoff';
  END IF;
END $$;

-- Audit receives requested/restored/purged IDs and the scheduled purge prunes at 90 days.
UPDATE public.story_deletions SET status = 'done'
  WHERE id = '30000000-0000-4000-8000-000000000201';
INSERT INTO public.story_deletions (id, story_id, requested_by, reason, status, requested_at, updated_at, next_attempt_at)
VALUES ('30000000-0000-4000-8000-000000000205', '30000000-0000-4000-8000-000000000205',
  '00000000-0000-4000-8000-000000000001', 'story_deleted', 'done', now() - interval '5 days',
  now() - interval '1 day', now());
INSERT INTO public.story_deletion_events (story_id, actor_id, action, at)
VALUES ('30000000-0000-4000-8000-000000000201', null, 'purged', now() - interval '91 days');
DO $$
DECLARE requested_count integer; restored_count integer; purged_count integer; stale_id uuid;
BEGIN
  SELECT count(*) INTO requested_count FROM public.story_deletion_events WHERE action = 'requested';
  SELECT count(*) INTO restored_count FROM public.story_deletion_events WHERE action = 'restored';
  SELECT count(*) INTO purged_count FROM public.story_deletion_events WHERE action = 'purged';
  SELECT id INTO stale_id FROM public.story_deletion_events
    WHERE story_id = '30000000-0000-4000-8000-000000000201' AND at < now() - interval '90 days';
  IF requested_count < 5 OR restored_count < 3 OR purged_count < 1 OR stale_id IS NULL THEN
    RAISE EXCEPTION 'Audit must record request, restore, and purge identifiers';
  END IF;
END $$;
SELECT public.purge_story_deletions(interval '1 second');
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.story_deletions WHERE id = '30000000-0000-4000-8000-000000000205') THEN
    RAISE EXCEPTION 'Queue retention must not purge a user deletion before day thirty';
  END IF;
END $$;
SELECT public.purge_story_deletions();
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.story_deletion_events WHERE at < now() - interval '90 days') THEN
    RAISE EXCEPTION 'Audit retention must be ninety days';
  END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'audit, grants, security, and retention: PASS'; END $$;

-- Null auth is denied inside the authenticated RPC; anon has no execute grant.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{}';
SET LOCAL request.jwt.claim.sub = '';
DO $$
DECLARE denied boolean := false; message text;
BEGIN
  BEGIN PERFORM public.request_story_deletion('20000000-0000-4000-8000-000000000101');
  EXCEPTION WHEN SQLSTATE '42501' THEN GET STACKED DIAGNOSTICS message = MESSAGE_TEXT; denied := true; END;
  IF NOT denied OR message <> 'Story unavailable' THEN RAISE EXCEPTION 'Null auth must receive uniform denial'; END IF;
END $$;
RESET ROLE;
DO $$
DECLARE denied boolean := false;
BEGIN
  IF has_function_privilege('anon', 'public.request_story_deletion(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anon must not execute request_story_deletion';
  END IF;
  IF has_function_privilege('anon', 'public.restore_story_deletion(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.list_my_story_deletions()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anon must not execute restore or list RPCs';
  END IF;
END $$;
SET LOCAL ROLE anon;
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN PERFORM public.request_story_deletion('20000000-0000-4000-8000-000000000101');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Anon request must be denied'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'anon and null-auth denial: PASS'; END $$;

ROLLBACK;
