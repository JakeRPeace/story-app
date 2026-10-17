\set ON_ERROR_STOP on

-- Every case uses invented accounts, ids, media paths, and rolls back.
BEGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'parent-b@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000006', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'reader-a@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000007', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'reader-b@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bookshelves (id, owner_id, child_name)
VALUES ('00000000-0000-4000-8000-000000000012',
  '00000000-0000-4000-8000-000000000004', 'Test Child B')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000001', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000004', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000002', 'reader', 'active'),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000002', 'reader', 'active'),
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000006', 'reader', 'active'),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000007', 'reader', 'active')
ON CONFLICT (bookshelf_id, user_id) DO UPDATE SET role = excluded.role, status = excluded.status;

INSERT INTO public.story_uploads (id, reader_id, bookshelf_id, submission_id)
VALUES ('10000000-0000-4000-8000-000000000100',
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000010', 'multishelf-story-test');
INSERT INTO public.stories (id, created_by, story_type, title, media_paths)
VALUES ('10000000-0000-4000-8000-000000000100',
  '00000000-0000-4000-8000-000000000002', 'personal', 'Synthetic multishelf Story',
  ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000100/0000.mp4']);
INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
VALUES
  ('10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000010'),
  ('10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000012');
INSERT INTO storage.objects (bucket_id, name)
VALUES ('story-media', '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000100/0000.mp4');

-- Case 1: Parent A removes only A's link; B still sees the Story and its bytes.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SELECT public.unlink_story_from_bookshelf(
  '10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000010'
);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100') THEN
    RAISE EXCEPTION 'Parent A must no longer see the Story after unlinking A';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000004';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100') THEN
    RAISE EXCEPTION 'Parent B must still see the Story through B';
  END IF;
  IF NOT private.can_read_story_media(
      '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000100/0000.mp4') THEN
    RAISE EXCEPTION 'Parent B must retain access to media stored under A after unlinking A';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
      AND name = '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000100/0000.mp4') THEN
    RAISE EXCEPTION 'Parent B must still read the Storage object';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100')
     OR NOT private.can_read_story_media(
       '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000100/0000.mp4') THEN
    RAISE EXCEPTION 'The owning Reader who remains on B must still see the Story and its media';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.story_bookshelves
      WHERE story_id = '10000000-0000-4000-8000-000000000100'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000010'
        AND removed_at IS NOT NULL) <> 1
     OR (SELECT count(*) FROM public.story_bookshelves
      WHERE story_id = '10000000-0000-4000-8000-000000000100'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000012'
        AND removed_at IS NULL) <> 1
     OR (SELECT media_paths FROM public.stories
      WHERE id = '10000000-0000-4000-8000-000000000100')
        <> ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000100/0000.mp4']::text[]
     OR EXISTS (SELECT 1 FROM public.story_deletions
      WHERE story_id = '10000000-0000-4000-8000-000000000100')
     OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
      AND name = '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000100/0000.mp4') THEN
    RAISE EXCEPTION 'A unlink must preserve B, Story metadata, media paths, and Storage objects without a tombstone';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'multishelf case 1: PASS'; END $$;
RESET ROLE;

-- Case 2: Parent A cannot change B's link or the Story row by RPC or direct SQL.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE denied boolean;
        affected bigint;
BEGIN
  denied := false;
  BEGIN
    PERFORM public.unlink_story_from_bookshelf(
      '10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000012');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Parent A must not unlink B'; END IF;

  denied := false;
  BEGIN
    PERFORM public.restore_story_bookshelf_link(
      '10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000012');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Parent A must not restore B'; END IF;

  denied := false;
  affected := 0;
  BEGIN
    UPDATE public.story_bookshelves SET removed_at = now()
      WHERE story_id = '10000000-0000-4000-8000-000000000100'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000012';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'Parent A directly updated B link'; END IF;

  denied := false;
  affected := 0;
  BEGIN
    DELETE FROM public.story_bookshelves
      WHERE story_id = '10000000-0000-4000-8000-000000000100'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000012';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'Parent A directly deleted B link'; END IF;

  denied := false;
  affected := 0;
  BEGIN
    UPDATE public.stories SET title = 'Unauthorized synthetic title'
      WHERE id = '10000000-0000-4000-8000-000000000100';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'Parent A directly updated the Story'; END IF;

  denied := false;
  affected := 0;
  BEGIN
    DELETE FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'Parent A directly deleted the Story'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.story_bookshelves
      WHERE story_id = '10000000-0000-4000-8000-000000000100'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000012'
        AND removed_at IS NULL) <> 1
     OR (SELECT title FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100')
        <> 'Synthetic multishelf Story' THEN
    RAISE EXCEPTION 'Parent A direct writes must leave B and Story unchanged';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000004';
DO $$
DECLARE denied boolean;
BEGIN
  denied := false;
  BEGIN PERFORM public.unlink_story_from_bookshelf(
    '10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000010');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Parent B must not unlink A'; END IF;
  denied := false;
  BEGIN PERFORM public.restore_story_bookshelf_link(
    '10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000010');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Parent B must not restore A'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.story_bookshelves
      WHERE story_id = '10000000-0000-4000-8000-000000000100'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000010'
        AND removed_at IS NOT NULL)
     OR NOT EXISTS (SELECT 1 FROM public.story_bookshelves
      WHERE story_id = '10000000-0000-4000-8000-000000000100'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000012'
        AND removed_at IS NULL) THEN
    RAISE EXCEPTION 'Parent B must leave A removed and B active';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'multishelf case 2: PASS'; END $$;
RESET ROLE;

-- Case 3: Parent B removes the last active link, queues the 30-day purge,
-- then restores that link and cancels the tombstone.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000004';
SELECT public.unlink_story_from_bookshelf(
  '10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000012'
);
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
DECLARE requested timestamptz; due timestamptz;
BEGIN
  SELECT requested_at, next_attempt_at INTO requested, due
    FROM public.story_deletions WHERE story_id = '10000000-0000-4000-8000-000000000100';
  IF NOT FOUND OR (SELECT reason FROM public.story_deletions
      WHERE story_id = '10000000-0000-4000-8000-000000000100') <> 'last_link_removed'
     OR abs(extract(epoch FROM (due - (requested + interval '30 days')))) > 60 THEN
    RAISE EXCEPTION 'Last unlink must queue a 30-day last_link_removed tombstone';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000004';
SELECT public.restore_story_bookshelf_link(
  '10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000012'
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100') THEN
    RAISE EXCEPTION 'Parent B restore must make the Story visible on B';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.story_deletions WHERE story_id = '10000000-0000-4000-8000-000000000100')
     OR NOT EXISTS (SELECT 1 FROM public.story_bookshelves
       WHERE story_id = '10000000-0000-4000-8000-000000000100'
         AND bookshelf_id = '00000000-0000-4000-8000-000000000012'
         AND removed_at IS NULL) THEN
    RAISE EXCEPTION 'Parent B restore must cancel the unclaimed tombstone and reactivate B';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'multishelf case 3: PASS'; END $$;
RESET ROLE;

-- Case 4: The owning Reader deletes globally and restores for all linked shelves.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SELECT public.restore_story_bookshelf_link(
  '10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000010'
);
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
SELECT public.request_story_deletion('10000000-0000-4000-8000-000000000100');
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100') THEN
    RAISE EXCEPTION 'Reader deletion must hide the Story from its owner';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100') THEN
    RAISE EXCEPTION 'Reader deletion must hide the Story from Parent A';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000004';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100') THEN
    RAISE EXCEPTION 'Reader deletion must hide the Story from Parent B';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
SELECT public.restore_story_deletion('10000000-0000-4000-8000-000000000100');
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100') THEN
    RAISE EXCEPTION 'Reader restore must make the Story visible to its owner';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100') THEN
    RAISE EXCEPTION 'Reader restore must make the Story visible to Parent A';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000004';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000100') THEN
    RAISE EXCEPTION 'Reader restore must make the Story visible to Parent B';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'multishelf case 4: PASS'; END $$;

-- Case 5: Parent A unlinks first; Parent B removes the last link. The queue
-- records B as the removed Bookshelf and A as the upload media shelf.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SELECT public.unlink_story_from_bookshelf(
  '10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000010'
);
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000004';
SELECT public.unlink_story_from_bookshelf(
  '10000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000012'
);
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.story_deletions
    WHERE story_id = '10000000-0000-4000-8000-000000000100'
      AND bookshelf_id = '00000000-0000-4000-8000-000000000012'
      AND media_bookshelf_ids = ARRAY['00000000-0000-4000-8000-000000000010']::uuid[]
      AND '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000100/0000.mp4'
        = ANY(media_paths)
  ) THEN
    RAISE EXCEPTION 'Last-link tombstone must queue A media after B removes the final link';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'multishelf case 5: PASS'; END $$;

RESET ROLE;
ROLLBACK;
