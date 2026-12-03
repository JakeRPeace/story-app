\set ON_ERROR_STOP on

-- Synthetic publication and membership cases. The hosted helper inlines seed.sql
-- immediately after BEGIN so all fixtures and grants roll back together.
BEGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES ('00000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'picker-other-reader@example.com', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bookshelves (id, owner_id, child_name)
VALUES ('00000000-0000-4000-8000-000000000016', '00000000-0000-4000-8000-000000000001', 'Test Child D')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES ('00000000-0000-4000-8000-000000000016', '00000000-0000-4000-8000-000000000002', 'reader', 'active')
ON CONFLICT (bookshelf_id, user_id) DO UPDATE SET role = excluded.role, status = excluded.status;

INSERT INTO public.story_uploads (id, reader_id, bookshelf_id, submission_id)
VALUES
  ('10000000-0000-4000-8000-000000000201',
   '00000000-0000-4000-8000-000000000002',
   '00000000-0000-4000-8000-000000000010', 'bookshelf-picker-reader'),
  ('10000000-0000-4000-8000-000000000202',
   '00000000-0000-4000-8000-000000000003',
   '00000000-0000-4000-8000-000000000010', 'bookshelf-picker-other-reader'),
  ('10000000-0000-4000-8000-000000000203',
   '00000000-0000-4000-8000-000000000002',
   '00000000-0000-4000-8000-000000000010', 'bookshelf-picker-too-many'),
  ('10000000-0000-4000-8000-000000000204',
   '00000000-0000-4000-8000-000000000002',
   '00000000-0000-4000-8000-000000000010', 'bookshelf-picker-bad-target');

-- Storage metadata is faked as in storage-rls.sql; no bytes are stored.
INSERT INTO storage.objects (bucket_id, name)
VALUES
  ('story-media', '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4'),
  ('story-media', '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000203/0000.mp4'),
  ('story-media', '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000204/0000.mp4');

DO $$
DECLARE is_definer boolean; has_empty_path boolean; result_type text;
BEGIN
  IF has_function_privilege('anon', 'public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text,text,text,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Only authenticated callers may execute the Bookshelf picker publish RPC';
  END IF;
  IF has_table_privilege('authenticated', 'public.story_bookshelves', 'INSERT')
     OR has_column_privilege('authenticated', 'public.story_bookshelves', 'story_id', 'INSERT')
     OR has_column_privilege('authenticated', 'public.story_bookshelves', 'bookshelf_id', 'INSERT')
     OR EXISTS (
       SELECT 1 FROM pg_policies p
       WHERE p.schemaname = 'public' AND p.tablename = 'story_bookshelves'
         AND p.cmd = 'INSERT' AND (p.roles::text[] @> ARRAY['authenticated'] OR p.roles::text[] @> ARRAY['public'])
     ) THEN
    RAISE EXCEPTION 'Authenticated clients must not insert Story links directly';
  END IF;
  SELECT p.prosecdef, coalesce(p.proconfig @> ARRAY['search_path=""'], false),
    pg_get_function_result(p.oid)
    INTO is_definer, has_empty_path, result_type
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'publish_story_upload_to_bookshelves'
    AND pg_get_function_identity_arguments(p.oid) = 'target_upload_id uuid, target_media_paths text[], target_bookshelf_ids uuid[], story_title text, story_note text, story_type text, story_book_title text, story_author text, story_prompt text';
  IF NOT coalesce(is_definer, false) OR NOT coalesce(has_empty_path, false) OR result_type <> 'uuid[]' THEN
    RAISE EXCEPTION 'The Bookshelf picker publish RPC must be SECURITY DEFINER, return uuid[], and use an empty search_path';
  END IF;
END $$;

DO $$
BEGIN
  IF has_table_privilege('authenticated', 'public.stories', 'INSERT')
     OR has_column_privilege('authenticated', 'public.stories', 'id', 'INSERT')
     OR has_column_privilege('authenticated', 'public.stories', 'created_by', 'INSERT')
     OR has_column_privilege('authenticated', 'public.stories', 'story_type', 'INSERT')
     OR has_column_privilege('authenticated', 'public.stories', 'title', 'INSERT')
     OR has_column_privilege('authenticated', 'public.stories', 'media_paths', 'INSERT') THEN
    RAISE EXCEPTION 'Authenticated clients must not have Story INSERT privileges';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'stories' AND column_name = 'note'
  ) THEN
    RAISE EXCEPTION 'Story notes must remain local and the stories.note column must not exist';
  END IF;
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.stories (id, created_by, story_type, media_paths)
      VALUES (
        '10000000-0000-4000-8000-000000000203', auth.uid(), 'personal',
        ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000203/0000.mp4']
      );
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'The owning Reader must not insert a Story directly'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000203') THEN
    RAISE EXCEPTION 'A denied Reader insert must leave no Story row';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker direct insert: owning Reader denied'; END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.stories (id, created_by, story_type, media_paths)
      VALUES (
        '10000000-0000-4000-8000-000000000203', auth.uid(), 'personal',
        ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000203/0000.mp4']
      );
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A Parent must not insert a Story directly'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000203') THEN
    RAISE EXCEPTION 'A denied Parent insert must leave no Story row';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker direct insert: Parent denied'; END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

DO $$
DECLARE result uuid[];
BEGIN
  result := public.publish_story_upload_to_bookshelves(
    '10000000-0000-4000-8000-000000000201',
    ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4'],
    ARRAY[
      '00000000-0000-4000-8000-000000000010'::uuid,
      '00000000-0000-4000-8000-000000000011'::uuid,
      '00000000-0000-4000-8000-000000000013'::uuid
    ],
    'Synthetic three-Bookshelf Story', null
  );
  IF result IS DISTINCT FROM ARRAY[
       '00000000-0000-4000-8000-000000000010'::uuid,
       '00000000-0000-4000-8000-000000000011'::uuid,
       '00000000-0000-4000-8000-000000000013'::uuid
     ] THEN
    RAISE EXCEPTION 'Publication must return active Bookshelf ids in the input order';
  END IF;
  IF (SELECT count(*) FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000201') <> 1
     OR (SELECT count(*) FROM public.story_bookshelves WHERE story_id = '10000000-0000-4000-8000-000000000201' AND removed_at IS NULL) <> 3 THEN
    RAISE EXCEPTION 'One upload must create one Story with exactly three active Bookshelf links';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 1: publish one Story to three Bookshelves'; END $$;

-- Repeating the same finalization keeps the Story and its three links singular.
DO $$
DECLARE result uuid[];
BEGIN
  result := public.publish_story_upload_to_bookshelves(
    '10000000-0000-4000-8000-000000000201',
    ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4'],
    ARRAY[
      '00000000-0000-4000-8000-000000000010'::uuid,
      '00000000-0000-4000-8000-000000000011'::uuid,
      '00000000-0000-4000-8000-000000000013'::uuid
    ],
    'Synthetic three-Bookshelf Story', null
  );
  IF result IS DISTINCT FROM ARRAY[
       '00000000-0000-4000-8000-000000000010'::uuid,
       '00000000-0000-4000-8000-000000000011'::uuid,
       '00000000-0000-4000-8000-000000000013'::uuid
     ]
     OR (SELECT count(*) FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000201') <> 1
     OR (SELECT count(*) FROM public.story_bookshelves WHERE story_id = '10000000-0000-4000-8000-000000000201' AND removed_at IS NULL) <> 3 THEN
    RAISE EXCEPTION 'Retry must leave one Story and three active Bookshelf links';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 2: retry is idempotent'; END $$;

-- Shelf 014 is Parent-owned but is not an active Reader membership.
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(
      '10000000-0000-4000-8000-000000000201',
      ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4'],
      ARRAY[
        '00000000-0000-4000-8000-000000000010'::uuid,
        '00000000-0000-4000-8000-000000000011'::uuid,
        '00000000-0000-4000-8000-000000000013'::uuid,
        '00000000-0000-4000-8000-000000000014'::uuid
      ],
      'Synthetic denied Story', null
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'The RPC must reject a non-member Bookshelf'; END IF;

  denied := false;
  BEGIN
    INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
    VALUES ('10000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000014');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Direct Story link insertion must reject a non-member Bookshelf'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM public.story_bookshelves
    WHERE story_id = '10000000-0000-4000-8000-000000000201'
      AND bookshelf_id = '00000000-0000-4000-8000-000000000014'
  ) THEN
    RAISE EXCEPTION 'The rejected non-member target must not leave a Story link';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 3: non-member target denied by RPC and direct insert'; END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
    VALUES ('10000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000016');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A Parent must not directly insert a Story link'; END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 3b: Parent direct INSERT denied'; END $$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

-- The authenticated Reader may not claim another Reader's reservation id.
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(
      '10000000-0000-4000-8000-000000000202',
      ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000202/0000.mp4'],
      ARRAY[
        '00000000-0000-4000-8000-000000000010'::uuid,
        '00000000-0000-4000-8000-000000000011'::uuid
      ],
      'Synthetic denied Story', null
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A Reader must not publish another Reader reservation'; END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 4: another Reader reservation denied'; END $$;

-- More than twenty destinations must fail before a Story or link is inserted.
DO $$
DECLARE denied boolean := false; too_many uuid[] := array_fill('00000000-0000-4000-8000-000000000010'::uuid, ARRAY[21]);
BEGIN
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(
      '10000000-0000-4000-8000-000000000203',
      ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000203/0000.mp4'],
      too_many,
      'Synthetic over-limit Story', null
    );
  EXCEPTION WHEN SQLSTATE '22023' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A 21-Bookshelf publish must be rejected'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000203')
     OR EXISTS (SELECT 1 FROM public.story_bookshelves WHERE story_id = '10000000-0000-4000-8000-000000000203') THEN
    RAISE EXCEPTION 'A rejected 21-Bookshelf publish must create no Story or links';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 7: more than 20 targets rejected atomically'; END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

-- A valid source plus one non-member target must leave a fresh reservation unpublished.
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(
      '10000000-0000-4000-8000-000000000204',
      ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000204/0000.mp4'],
      ARRAY[
        '00000000-0000-4000-8000-000000000010'::uuid,
        '00000000-0000-4000-8000-000000000014'::uuid
      ],
      'Synthetic bad-target Story', null
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A fresh publish with one invalid target must be rejected'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000204')
     OR EXISTS (SELECT 1 FROM public.story_bookshelves WHERE story_id = '10000000-0000-4000-8000-000000000204') THEN
    RAISE EXCEPTION 'A rejected fresh publish must create no Story or links';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 8: invalid fresh target leaves no Story or links'; END $$;

-- The legacy single-Bookshelf RPC keeps creating the Story through its
-- SECURITY DEFINER publication path; its note argument remains compatibility-only.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE result uuid;
BEGIN
  result := public.publish_story_upload(
    '10000000-0000-4000-8000-000000000204',
    ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000204/0000.mp4'],
    'Synthetic legacy RPC Story', 'Synthetic local-only note'
  );
  IF result <> '10000000-0000-4000-8000-000000000204' THEN
    RAISE EXCEPTION 'The legacy publish RPC must return the created Story id';
  END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000204') <> 1
     OR (SELECT count(*) FROM public.story_bookshelves WHERE story_id = '10000000-0000-4000-8000-000000000204' AND removed_at IS NULL) <> 1 THEN
    RAISE EXCEPTION 'The legacy publish RPC must create one Story and its reserved Bookshelf link';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker legacy RPC: publish_story_upload creates a Story'; END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

-- Parent unlink soft-removes one link; a Reader retry returns active links only
-- and must never reactivate that link.
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SELECT public.unlink_story_from_bookshelf(
  '10000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000011'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE result uuid[];
BEGIN
  result := public.publish_story_upload_to_bookshelves(
    '10000000-0000-4000-8000-000000000201',
    ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4'],
    ARRAY[
      '00000000-0000-4000-8000-000000000010'::uuid,
      '00000000-0000-4000-8000-000000000011'::uuid,
      '00000000-0000-4000-8000-000000000013'::uuid
    ],
    'Synthetic three-Bookshelf Story', null
  );
  IF result IS DISTINCT FROM ARRAY[
       '00000000-0000-4000-8000-000000000010'::uuid,
       '00000000-0000-4000-8000-000000000013'::uuid
     ] THEN
    RAISE EXCEPTION 'Same-set retry must exclude the Parent-removed Bookshelf';
  END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.story_bookshelves
    WHERE story_id = '10000000-0000-4000-8000-000000000201'
      AND bookshelf_id = '00000000-0000-4000-8000-000000000011'
      AND removed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Same-set retry must preserve the Parent-removed link';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 9: retry does not revive a Parent-removed link'; END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

-- Active membership alone is not enough to add a new destination after publish.
DO $$
DECLARE denied boolean := false; result uuid[];
BEGIN
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(
      '10000000-0000-4000-8000-000000000201',
      ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4'],
      ARRAY[
        '00000000-0000-4000-8000-000000000010'::uuid,
        '00000000-0000-4000-8000-000000000011'::uuid,
        '00000000-0000-4000-8000-000000000013'::uuid,
        '00000000-0000-4000-8000-000000000016'::uuid
      ],
      'Synthetic new-target Story', null
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A retry must reject a Bookshelf outside the original publish set'; END IF;

  result := public.publish_story_upload_to_bookshelves(
    '10000000-0000-4000-8000-000000000201',
    ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4'],
    ARRAY[
      '00000000-0000-4000-8000-000000000010'::uuid,
      '00000000-0000-4000-8000-000000000011'::uuid,
      '00000000-0000-4000-8000-000000000013'::uuid
    ],
    'Synthetic three-Bookshelf Story', null
  );
  IF result IS DISTINCT FROM ARRAY[
       '00000000-0000-4000-8000-000000000010'::uuid,
       '00000000-0000-4000-8000-000000000013'::uuid
     ] THEN
    RAISE EXCEPTION 'A same-set retry must remain idempotent and keep the removed link inactive';
  END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM public.story_bookshelves
    WHERE story_id = '10000000-0000-4000-8000-000000000201'
      AND bookshelf_id = '00000000-0000-4000-8000-000000000016'
  ) THEN
    RAISE EXCEPTION 'A rejected retry must not add a Bookshelf outside the original publish set';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 10: new target denied and same-set retry stays idempotent'; END $$;

-- Parent restore continues to use UPDATE. Reader deletion restore leaves all
-- existing active and removed Bookshelf links unchanged.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SELECT public.restore_story_bookshelf_link(
  '10000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000011'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE denied boolean := false;
        links_before uuid[];
BEGIN
  SELECT pg_catalog.array_agg(sb.bookshelf_id ORDER BY sb.bookshelf_id) INTO links_before
    FROM public.story_bookshelves sb WHERE sb.story_id = '10000000-0000-4000-8000-000000000201';
  IF links_before IS DISTINCT FROM ARRAY[
       '00000000-0000-4000-8000-000000000010'::uuid,
       '00000000-0000-4000-8000-000000000011'::uuid,
       '00000000-0000-4000-8000-000000000013'::uuid
     ] THEN
    RAISE EXCEPTION 'The three-Bookshelf Story must have all links active before deletion';
  END IF;
  PERFORM public.request_story_deletion('10000000-0000-4000-8000-000000000201');
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(
      '10000000-0000-4000-8000-000000000201',
      ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4'],
      ARRAY[
        '00000000-0000-4000-8000-000000000010'::uuid,
        '00000000-0000-4000-8000-000000000011'::uuid,
        '00000000-0000-4000-8000-000000000013'::uuid
      ],
      'Synthetic three-Bookshelf Story', null
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'A Story with a pending deletion must reject publish retries without changing links';
  END IF;

  denied := false;
  BEGIN
    INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
    VALUES ('10000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000016');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Direct link insertion must remain denied during a pending deletion'; END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 3c: direct INSERT denied during pending deletion'; END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 6: pending deletion blocks direct links'; END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 11: publish retry is blocked by pending deletion'; END $$;

-- The deletion worker needs only the reserved upload shelf for media lookup;
-- the other two links do not create extra media locations.
RESET ROLE;
DO $$
DECLARE links_after uuid[];
BEGIN
  SELECT pg_catalog.array_agg(sb.bookshelf_id ORDER BY sb.bookshelf_id) INTO links_after
    FROM public.story_bookshelves sb WHERE sb.story_id = '10000000-0000-4000-8000-000000000201';
  IF links_after IS DISTINCT FROM ARRAY[
       '00000000-0000-4000-8000-000000000010'::uuid,
       '00000000-0000-4000-8000-000000000011'::uuid,
       '00000000-0000-4000-8000-000000000013'::uuid
     ] OR (SELECT count(*) FROM public.story_bookshelves sb
           WHERE sb.story_id = '10000000-0000-4000-8000-000000000201') <> 3 THEN
    RAISE EXCEPTION 'A blocked publish retry must leave every Bookshelf link unchanged';
  END IF;
  IF (SELECT d.media_bookshelf_ids FROM public.story_deletions d
      WHERE d.story_id = '10000000-0000-4000-8000-000000000201')
     IS DISTINCT FROM ARRAY['00000000-0000-4000-8000-000000000010']::uuid[] THEN
    RAISE EXCEPTION 'Deleting a three-Bookshelf Story must record only its reserved media Bookshelf';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 12: deletion media shelf is the primary reservation'; END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
SELECT public.restore_story_deletion('10000000-0000-4000-8000-000000000201');
DO $$
BEGIN
  IF (SELECT count(*) FROM public.story_bookshelves sb
      WHERE sb.story_id = '10000000-0000-4000-8000-000000000201' AND sb.removed_at IS NULL) <> 3 THEN
    RAISE EXCEPTION 'Reader restore must keep all three active Bookshelf links visible';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 14: Parent link restore and Reader deletion restore preserve links'; END $$;

RESET ROLE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.story_deletions d WHERE d.story_id = '10000000-0000-4000-8000-000000000201')
     OR (SELECT count(*) FROM public.story_bookshelves sb
         WHERE sb.story_id = '10000000-0000-4000-8000-000000000201' AND sb.removed_at IS NULL) <> 3 THEN
    RAISE EXCEPTION 'Reader restore must clear the deletion and preserve all three active links';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 13: restoring deletion preserves three links'; END $$;

-- Membership status is checked at publish time, even when the source shelf remains active.
RESET ROLE;
UPDATE public.bookshelf_members SET status = 'pending'
  WHERE bookshelf_id = '00000000-0000-4000-8000-000000000013'
    AND user_id = '00000000-0000-4000-8000-000000000002';
UPDATE public.bookshelf_members SET status = 'removed'
  WHERE bookshelf_id = '00000000-0000-4000-8000-000000000011'
    AND user_id = '00000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE denied boolean;
BEGIN
  denied := false;
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(
      '10000000-0000-4000-8000-000000000201',
      ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4'],
      ARRAY['00000000-0000-4000-8000-000000000010'::uuid, '00000000-0000-4000-8000-000000000013'::uuid],
      'Synthetic pending membership Story', null
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A pending Reader membership must not allow publication'; END IF;

  denied := false;
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(
      '10000000-0000-4000-8000-000000000201',
      ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4'],
      ARRAY['00000000-0000-4000-8000-000000000010'::uuid, '00000000-0000-4000-8000-000000000011'::uuid],
      'Synthetic removed membership Story', null
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A removed Reader membership must not allow publication'; END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 5: pending and removed memberships denied'; END $$;

ROLLBACK;
