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
   '00000000-0000-4000-8000-000000000010', 'bookshelf-picker-other-reader');

-- Storage metadata is faked in the same way as storage-rls.sql; no bytes are stored.
INSERT INTO storage.objects (bucket_id, name)
VALUES ('story-media', '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000201/0000.mp4');

DO $$
DECLARE is_invoker boolean; has_empty_path boolean;
BEGIN
  IF has_function_privilege('anon', 'public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Only authenticated callers may execute the Bookshelf picker publish RPC';
  END IF;
  SELECT NOT p.prosecdef,
    coalesce(p.proconfig @> ARRAY['search_path=""'], false)
    INTO is_invoker, has_empty_path
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'publish_story_upload_to_bookshelves'
    AND pg_get_function_identity_arguments(p.oid) = 'target_upload_id uuid, target_media_paths text[], target_bookshelf_ids uuid[], story_title text, story_note text';
  IF NOT coalesce(is_invoker, false) OR NOT coalesce(has_empty_path, false) THEN
    RAISE EXCEPTION 'The Bookshelf picker publish RPC must be SECURITY INVOKER with an empty search_path';
  END IF;
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

DO $$
DECLARE result uuid;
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
  IF result <> '10000000-0000-4000-8000-000000000201'::uuid THEN
    RAISE EXCEPTION 'Publication returned the wrong Story id';
  END IF;
  IF (SELECT count(*) FROM public.stories WHERE id = result) <> 1
     OR (SELECT count(*) FROM public.story_bookshelves WHERE story_id = result AND removed_at IS NULL) <> 3 THEN
    RAISE EXCEPTION 'One upload must create one Story with exactly three active Bookshelf links';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 1: publish one Story to three Bookshelves'; END $$;

-- Repeating the same finalization keeps both the Story and its three links singular.
DO $$
DECLARE result uuid;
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
  IF (SELECT count(*) FROM public.stories WHERE id = result) <> 1
     OR (SELECT count(*) FROM public.story_bookshelves WHERE story_id = result AND removed_at IS NULL) <> 3 THEN
    RAISE EXCEPTION 'Retry must leave one Story and three active Bookshelf links';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 2: retry is idempotent'; END $$;

-- Shelf ...014 is owned by the sample Parent but is not a Reader membership.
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
  IF NOT denied THEN RAISE EXCEPTION 'The new publish RPC must reject a non-member Bookshelf'; END IF;

  denied := false;
  BEGIN
    INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
    VALUES ('10000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000014');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Direct Story link insertion must reject a non-member Bookshelf'; END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 3: non-member target denied by RPC and direct insert'; END $$;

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

-- A deletion tombstone blocks new Reader links even when the target shelf is active.
DO $$
DECLARE denied boolean := false;
BEGIN
  PERFORM public.request_story_deletion('10000000-0000-4000-8000-000000000201');
  BEGIN
    INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
    VALUES ('10000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000016');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A pending Story deletion must block direct links to another active Reader Bookshelf'; END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS story-bookshelf-picker case 6: pending deletion blocks direct links'; END $$;

ROLLBACK;
