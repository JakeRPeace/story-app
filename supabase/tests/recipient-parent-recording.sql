\set ON_ERROR_STOP on
-- P-09 synthetic-only, transactional fixture. Applies after migration 0011.
BEGIN;
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES ('00000000-0000-4000-8000-000000000091', '00000000-0000-0000-0000-000000000000',
 'authenticated', 'authenticated', 'recipient-other-parent@example.com', '', now(), '{}', '{}', now(), now());
INSERT INTO public.bookshelves (id, owner_id, child_name) VALUES
 ('00000000-0000-4000-8000-000000000092', '00000000-0000-4000-8000-000000000091', 'Test Recipient A'),
 ('00000000-0000-4000-8000-000000000093', '00000000-0000-4000-8000-000000000091', 'Test Recipient B');
INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status) VALUES
 ('00000000-0000-4000-8000-000000000092', '00000000-0000-4000-8000-000000000001', 'reader', 'active'),
 ('00000000-0000-4000-8000-000000000093', '00000000-0000-4000-8000-000000000001', 'parent', 'active');
INSERT INTO public.story_uploads (id, reader_id, bookshelf_id, submission_id) VALUES
 ('10000000-0000-4000-8000-000000000091', '00000000-0000-4000-8000-000000000001',
 '00000000-0000-4000-8000-000000000010', 'recipient-parent-test'),
 ('10000000-0000-4000-8000-000000000094', '00000000-0000-4000-8000-000000000001',
 '00000000-0000-4000-8000-000000000011', 'recipient-parent-only-test');
INSERT INTO storage.objects (bucket_id, name) VALUES
 ('story-media', '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000091/0000.mp4'),
 ('story-media', '00000000-0000-4000-8000-000000000011/10000000-0000-4000-8000-000000000094/0000.mp4');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
DO $$
DECLARE linked uuid[]; repeated uuid[]; denied boolean := false;
  paths text[] := ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000091/0000.mp4'];
  targets uuid[] := ARRAY['00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000092']::uuid[];
BEGIN
  IF private.can_current_user_record_to_bookshelf('00000000-0000-4000-8000-000000000093') THEN
    RAISE EXCEPTION 'Non-owning Parent membership cannot authorize recording';
  END IF;
  IF public.begin_story_upload('00000000-0000-4000-8000-000000000010', 'recipient-parent-test') <> '10000000-0000-4000-8000-000000000091' THEN
    RAISE EXCEPTION 'Parent reservation retry changed identity';
  END IF;
  IF NOT private.can_write_story_media(paths[1]) OR NOT private.can_read_story_media(paths[1]) THEN
    RAISE EXCEPTION 'Parent cannot access their pending media';
  END IF;
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves('10000000-0000-4000-8000-000000000091', paths,
      targets || ARRAY['00000000-0000-4000-8000-000000000093']::uuid[]);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied OR EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000091') THEN
    RAISE EXCEPTION 'Invalid recipient must reject publication atomically';
  END IF;
  -- Parent-only destination: use the legacy RPC and retain creator title edits.
  PERFORM public.publish_story_upload('10000000-0000-4000-8000-000000000094',
    ARRAY['00000000-0000-4000-8000-000000000011/10000000-0000-4000-8000-000000000094/0000.mp4'], 'Parent only');
  UPDATE public.stories SET title = 'Parent-only creator edit' WHERE id = '10000000-0000-4000-8000-000000000094';
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000094' AND title = 'Parent-only creator edit') THEN
    RAISE EXCEPTION 'Parent-only creator edit failed';
  END IF;
  linked := public.publish_story_upload_to_bookshelves('10000000-0000-4000-8000-000000000091', paths, targets, 'Test Parent Story');
  repeated := public.publish_story_upload_to_bookshelves('10000000-0000-4000-8000-000000000091', paths, targets, 'Ignored retry title');
  IF linked <> targets OR repeated <> targets THEN RAISE EXCEPTION 'Mixed-role publication retry changed links'; END IF;
  IF (SELECT count(*) FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000091') <> 1
    OR (SELECT count(*) FROM public.story_bookshelves WHERE story_id = '10000000-0000-4000-8000-000000000091') <> 3 THEN
    RAISE EXCEPTION 'Expected exactly one Story with three links';
  END IF;
  UPDATE public.stories SET title = 'Parent creator edit' WHERE id = '10000000-0000-4000-8000-000000000091';
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000091' AND title = 'Parent creator edit') THEN
    RAISE EXCEPTION 'Parent creator must retain Reader-owner edits';
  END IF;
  IF private.can_write_story_media(paths[1]) THEN RAISE EXCEPTION 'Published media must remain frozen'; END IF;
  IF has_column_privilege('authenticated', 'public.stories', 'id', 'INSERT')
    OR has_column_privilege('authenticated', 'public.story_bookshelves', 'story_id', 'INSERT') THEN
    RAISE EXCEPTION 'Direct INSERT lockdown regressed';
  END IF;
END $$;

-- Other Parents cannot use the creator's reservation or change their title.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000091","role":"authenticated"}', true);
DO $$ DECLARE denied boolean := false; affected integer;
BEGIN
  IF private.can_current_user_record_to_bookshelf('00000000-0000-4000-8000-000000000010') THEN
    RAISE EXCEPTION 'Other Parent must not record across families';
  END IF;
  UPDATE public.stories SET title = 'Forbidden edit' WHERE id = '10000000-0000-4000-8000-000000000091';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'Parent edited another creator Story'; END IF;
  BEGIN
    PERFORM public.begin_story_upload('00000000-0000-4000-8000-000000000010', 'recipient-other-parent');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Other Parent reserved inaccessible shelf'; END IF;
END $$;
RESET ROLE;

-- The mixed account loses its invited destination. Neither pending nor removed
-- status allows a new reservation or a multi-shelf retry.
DO $$ DECLARE state text;
BEGIN
  FOREACH state IN ARRAY ARRAY['pending','removed'] LOOP
    UPDATE public.bookshelf_members SET status = state
      WHERE bookshelf_id = '00000000-0000-4000-8000-000000000092' AND user_id = '00000000-0000-4000-8000-000000000001';
    PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    IF private.can_current_user_record_to_bookshelf('00000000-0000-4000-8000-000000000092') THEN
      RAISE EXCEPTION 'Pending/removed Reader authorized recording';
    END IF;
  END LOOP;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS recipient Parent ownership, mixed-role atomic publication, retries, frozen media and denial'; END $$;
ROLLBACK;
