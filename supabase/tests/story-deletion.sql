\set ON_ERROR_STOP on

-- TEST DATA ONLY. Caller seed accounts/objects are synthetic; roll back all rows.
BEGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES ('00000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'other-reader@example.com', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now());
INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000003', 'reader', 'active');

DO $$
DECLARE
  shared_path text := '00000000-0000-4000-8000-000000000010/00000000-0000-4000-8000-000000000020/0000.mp4';
  expiring_path text := '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000031/0000.mp4';
  shared_expiring_path text := '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000032/0000.mp4';
BEGIN
  INSERT INTO public.story_uploads (id, reader_id, bookshelf_id, submission_id, mux_upload_id, mux_asset_id)
  VALUES
    ('00000000-0000-4000-8000-000000000020', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000010', 'delete-story-test', 'synthetic-upload-020', 'synthetic-asset-020'),
    ('10000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000010', 'delete-expired-test', null, null),
    ('10000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000010', 'delete-shared-expired-test', null, null);
  UPDATE public.story_uploads SET expires_at = now() - interval '1 hour'
    WHERE id IN ('10000000-0000-4000-8000-000000000031', '10000000-0000-4000-8000-000000000032');
  UPDATE public.stories SET media_paths = ARRAY[shared_path]
    WHERE id = '00000000-0000-4000-8000-000000000020';
  INSERT INTO public.stories (id, created_by, story_type, media_paths)
    VALUES ('10000000-0000-4000-8000-000000000040', '00000000-0000-4000-8000-000000000001', 'personal', ARRAY[shared_path, shared_expiring_path]);
  INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
    VALUES ('10000000-0000-4000-8000-000000000040', '00000000-0000-4000-8000-000000000010');
  INSERT INTO storage.objects (bucket_id, name)
    VALUES ('story-media', shared_path), ('story-media', expiring_path), ('story-media', shared_expiring_path);
END $$;

-- A Parent and anon cannot request a Reader's deletion.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Parent must not request cloud deletion'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000003';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A non-owning Reader must not request cloud deletion'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Anon must not request cloud deletion'; END IF;
END $$;
RESET ROLE;

-- The owning active Reader can request, but cannot inspect or administer the queue.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE first_id uuid; second_id uuid; denied boolean;
BEGIN
  first_id := public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  second_id := public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  IF first_id <> second_id THEN RAISE EXCEPTION 'Repeated delete requests must reuse one tombstone id'; END IF;
  PERFORM set_config('test.story_deletion_id', first_id::text, true);
  denied := false;
  BEGIN PERFORM (SELECT count(*) FROM public.story_deletions);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Authenticated must not select tombstones'; END IF;
  denied := false;
  BEGIN UPDATE public.story_deletions SET status = 'done';
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Authenticated must not modify tombstones'; END IF;
  IF has_function_privilege('authenticated', 'public.claim_story_deletions(integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.mark_story_deletion_bytes_deleted(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.mark_story_deletion_failed(uuid,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.finish_story_deletion(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.enqueue_expired_story_uploads()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated must not call service deletion functions';
  END IF;
END $$;

-- Both Parent and Reader lose Story and Storage visibility as soon as pending exists.
DO $$
BEGIN
  IF (SELECT count(*) FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000020') <> 0 THEN
    RAISE EXCEPTION 'Reader must not see a pending-deletion Story';
  END IF;
  IF (SELECT count(*) FROM storage.objects WHERE bucket_id = 'story-media' AND name =
      '00000000-0000-4000-8000-000000000010/00000000-0000-4000-8000-000000000020/0000.mp4') <> 0 THEN
    RAISE EXCEPTION 'Reader must not read pending-deletion media';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
BEGIN
  IF (SELECT count(*) FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000020') <> 0 THEN
    RAISE EXCEPTION 'Parent must not see a pending-deletion Story';
  END IF;
  IF (SELECT count(*) FROM storage.objects WHERE bucket_id = 'story-media' AND name =
      '00000000-0000-4000-8000-000000000010/00000000-0000-4000-8000-000000000020/0000.mp4') <> 0 THEN
    RAISE EXCEPTION 'Parent must not read pending-deletion media';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.story_deletions WHERE story_id = '00000000-0000-4000-8000-000000000020') <> 1 THEN
    RAISE EXCEPTION 'Repeated delete requests must create only one tombstone';
  END IF;
  IF (SELECT media_paths FROM public.story_deletions
      WHERE id = current_setting('test.story_deletion_id')::uuid) <> '{}'::text[] THEN
    RAISE EXCEPTION 'A path shared with another published Story must not be queued';
  END IF;
END $$;
RESET ROLE;

-- The old expiry cleanup API now only enqueues. It leaves reservations and is idempotent.
SET LOCAL ROLE service_role;
DO $$
DECLARE queued bigint; again bigint; deletion_id uuid; denied boolean := false;
BEGIN
  queued := private.cleanup_expired_story_uploads();
  again := public.enqueue_expired_story_uploads();
  IF queued <> 2 OR again <> 0 THEN RAISE EXCEPTION 'Expiry enqueue must be idempotent'; END IF;
  IF (SELECT count(*) FROM public.story_uploads WHERE id IN (
    '10000000-0000-4000-8000-000000000031', '10000000-0000-4000-8000-000000000032')) <> 2 THEN
    RAISE EXCEPTION 'Expiry cleanup must preserve reservation rows';
  END IF;
  IF (SELECT count(*) FROM public.story_deletions WHERE reason = 'reservation_expired') <> 2 THEN
    RAISE EXCEPTION 'Expired reservations must have queue rows';
  END IF;
  IF (SELECT media_paths FROM public.story_deletions WHERE story_id = '10000000-0000-4000-8000-000000000032') <> '{}'::text[] THEN
    RAISE EXCEPTION 'A path shared with a published Story must be excluded from expiry cleanup';
  END IF;
  SELECT id INTO deletion_id FROM public.story_deletions WHERE story_id = '00000000-0000-4000-8000-000000000020';
  BEGIN
    PERFORM public.finish_story_deletion(deletion_id);
  EXCEPTION WHEN SQLSTATE '55000' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Finish must refuse before bytes_deleted'; END IF;

  PERFORM public.mark_story_deletion_bytes_deleted(deletion_id);
  PERFORM public.finish_story_deletion(deletion_id);
  IF (SELECT status FROM public.story_deletions WHERE id = deletion_id) <> 'done'
     OR EXISTS (SELECT 1 FROM public.story_bookshelves WHERE story_id = '00000000-0000-4000-8000-000000000020')
     OR EXISTS (SELECT 1 FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000020')
     OR EXISTS (SELECT 1 FROM public.story_uploads WHERE id = '00000000-0000-4000-8000-000000000020') THEN
    RAISE EXCEPTION 'Finish must remove Story metadata and reservation rows';
  END IF;
END $$;

RESET ROLE;
ROLLBACK;
