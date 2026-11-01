\set ON_ERROR_STOP on

-- Synthetic deletion, expiry/publish race, queue lease, and retention coverage.
BEGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'other-reader@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000006', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'removed-reader@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'other-family@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bookshelves (id, owner_id, child_name)
VALUES ('00000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000005', 'Test Other Family')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES ('00000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000005', 'parent', 'active')
ON CONFLICT (bookshelf_id, user_id) DO NOTHING;

INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000003', 'reader', 'active'),
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000006', 'reader', 'removed')
ON CONFLICT (bookshelf_id, user_id) DO UPDATE SET role = excluded.role, status = excluded.status;

DO $$
BEGIN
  IF has_function_privilege('anon', 'public.request_story_deletion(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.restore_story_deletion(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.unlink_story_from_bookshelf(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.restore_story_bookshelf_link(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anon must not execute the four user Story deletion RPCs';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.request_story_deletion(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.restore_story_deletion(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.unlink_story_from_bookshelf(uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.restore_story_bookshelf_link(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated must execute the four user Story deletion RPCs';
  END IF;
END $$;

DO $$
DECLARE
  shared_path text := '00000000-0000-4000-8000-000000000010/00000000-0000-4000-8000-000000000020/0000.mp4';
  extra_path text := '00000000-0000-4000-8000-000000000010/00000000-0000-4000-8000-000000000020/0001.mp4';
  expired_path text := '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000031/0000.mp4';
  shared_expired_path text := '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000032/0000.mp4';
  published_path text := '00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000034/0000.mp4';
BEGIN
  INSERT INTO public.story_uploads (id, reader_id, bookshelf_id, submission_id, mux_upload_id, mux_asset_id)
  VALUES
    ('00000000-0000-4000-8000-000000000020', '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000010', 'delete-story-test', 'synthetic-upload-020', 'synthetic-asset-020'),
    ('10000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000010', 'delete-expired-test', null, null),
    ('10000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000010', 'delete-shared-expired-test', null, null),
    ('10000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000010', 'publish-after-enqueue-test', null, null),
    ('10000000-0000-4000-8000-000000000034', '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000010', 'enqueue-after-publish-test', null, null);
  UPDATE public.story_uploads SET expires_at = now() - interval '1 hour'
    WHERE id IN (
      '10000000-0000-4000-8000-000000000031',
      '10000000-0000-4000-8000-000000000032',
      '10000000-0000-4000-8000-000000000033'
    );
  UPDATE public.stories SET media_paths = ARRAY[shared_path]
    WHERE id = '00000000-0000-4000-8000-000000000020';
  INSERT INTO public.stories (id, created_by, story_type, media_paths)
    VALUES ('10000000-0000-4000-8000-000000000040',
      '00000000-0000-4000-8000-000000000001', 'personal',
      ARRAY[shared_path, shared_expired_path]);
  INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
    VALUES ('10000000-0000-4000-8000-000000000040', '00000000-0000-4000-8000-000000000010');
  INSERT INTO storage.objects (bucket_id, name)
    VALUES ('story-media', shared_path), ('story-media', extra_path),
      ('story-media', expired_path), ('story-media', shared_expired_path),
      ('story-media', published_path);
END $$;

-- A non-creator Parent, a non-owning active Reader, and a removed Reader cannot delete the Story.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN PERFORM public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A non-creator Parent must not delete a whole Story'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000003';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN PERFORM public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A non-owning Reader must not delete a Story'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000006","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000006';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN PERFORM public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A removed Reader must not delete a Story'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000005","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000005';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN PERFORM public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Another family must not delete this Story'; END IF;
END $$;
RESET ROLE;
-- The owning active Reader queues and restores an unclaimed Story deletion.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE first_id uuid; second_id uuid;
BEGIN
  first_id := public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  second_id := public.request_story_deletion('00000000-0000-4000-8000-000000000020');
  IF first_id <> second_id THEN RAISE EXCEPTION 'Repeated delete requests must reuse one tombstone'; END IF;
  IF has_table_privilege('authenticated', 'public.story_deletions', 'SELECT')
     OR has_function_privilege('authenticated', 'public.claim_story_deletions(integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.claim_story_deletion(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.requeue_story_deletion(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.shared_story_media_paths(uuid,text[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated must not inspect or administer the deletion queue';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
DECLARE next_attempt timestamptz; requested timestamptz;
BEGIN
  SELECT d.requested_at, d.next_attempt_at INTO requested, next_attempt
    FROM public.story_deletions d WHERE d.story_id = '00000000-0000-4000-8000-000000000020';
  IF NOT FOUND
     OR abs(extract(epoch FROM (next_attempt - (requested + interval '30 days')))) > 60 THEN
    RAISE EXCEPTION 'Story deletion must wait thirty days before cleanup';
  END IF;
  IF (SELECT media_bookshelf_ids FROM public.story_deletions
      WHERE story_id = '00000000-0000-4000-8000-000000000020')
      <> ARRAY['00000000-0000-4000-8000-000000000010']::uuid[] THEN
    RAISE EXCEPTION 'Reader deletion must record the upload media shelf';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
BEGIN
  PERFORM public.restore_story_deletion('00000000-0000-4000-8000-000000000020');
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000020') THEN
    RAISE EXCEPTION 'Reader restore must make the Story visible again';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.story_deletions WHERE story_id = '00000000-0000-4000-8000-000000000020') THEN
    RAISE EXCEPTION 'Reader restore must cancel the tombstone';
  END IF;
END $$;
RESET ROLE;

-- Restoring after a claim is refused; the active lease protects the worker.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
BEGIN
  PERFORM public.request_story_deletion('00000000-0000-4000-8000-000000000020');
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
DECLARE deletion_id uuid;
BEGIN
  SELECT id INTO deletion_id FROM public.story_deletions
    WHERE story_id = '00000000-0000-4000-8000-000000000020';
  UPDATE public.story_deletions
    SET requested_at = now() - interval '31 days', next_attempt_at = now() - interval '1 day'
    WHERE id = deletion_id;
  IF NOT EXISTS (SELECT 1 FROM public.claim_story_deletion(deletion_id)) THEN
    RAISE EXCEPTION 'Due tombstone must be claimable';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN PERFORM public.restore_story_deletion('00000000-0000-4000-8000-000000000020');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Reader restore must fail after a claim'; END IF;
END $$;
RESET ROLE;

-- Enqueue locks and rechecks expired reservations. Publish-after-enqueue fails;
-- enqueue-after-publish skips the already published Story.
SET LOCAL ROLE service_role;
DO $$
DECLARE queued bigint; again bigint;
BEGIN
  queued := private.cleanup_expired_story_uploads();
  again := public.enqueue_expired_story_uploads();
  IF queued <> 3 OR again <> 0 THEN RAISE EXCEPTION 'Expiry enqueue must be idempotent'; END IF;
  IF (SELECT count(*) FROM public.story_uploads WHERE id IN (
    '10000000-0000-4000-8000-000000000031',
    '10000000-0000-4000-8000-000000000032',
    '10000000-0000-4000-8000-000000000033'
  )) <> 3 THEN RAISE EXCEPTION 'Expiry enqueue must preserve reservations'; END IF;
  IF (SELECT media_paths FROM public.story_deletions
      WHERE story_id = '10000000-0000-4000-8000-000000000032') <> '{}'::text[] THEN
    RAISE EXCEPTION 'Expiry snapshot must exclude media shared by another Story';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.story_deletions
    WHERE story_id IN (
      '10000000-0000-4000-8000-000000000031',
      '10000000-0000-4000-8000-000000000032',
      '10000000-0000-4000-8000-000000000033'
    ) AND NOT ('00000000-0000-4000-8000-000000000010'::uuid = ANY(media_bookshelf_ids))
  ) THEN
    RAISE EXCEPTION 'Expiry enqueue must record the reservation media shelf';
  END IF;
  IF EXISTS (SELECT 1 FROM public.story_deletions WHERE story_id = '10000000-0000-4000-8000-000000000034') THEN
    RAISE EXCEPTION 'An unpublished, unexpired reservation must not be enqueued';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.publish_story_upload(
      '10000000-0000-4000-8000-000000000033',
      ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000033/0000.mp4']
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Publishing after expiry enqueue must fail'; END IF;
  PERFORM public.publish_story_upload(
    '10000000-0000-4000-8000-000000000034',
    ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000034/0000.mp4']
  );
END $$;
RESET ROLE;
-- This fixture-only expiry change needs the test owner; service_role can update
-- only the two Mux binding columns on story_uploads.
UPDATE public.story_uploads SET expires_at = now() - interval '1 hour'
  WHERE id = '10000000-0000-4000-8000-000000000034';
SET LOCAL ROLE service_role;
DO $$
BEGIN
  PERFORM private.enqueue_expired_story_uploads();
  IF EXISTS (SELECT 1 FROM public.story_deletions WHERE story_id = '10000000-0000-4000-8000-000000000034') THEN
    RAISE EXCEPTION 'Expiry enqueue after publication must skip the Story';
  END IF;
END $$;

-- Provider completion is required before finish; finish removes all links.
DO $$
DECLARE deletion_id uuid;
BEGIN
  SELECT id INTO deletion_id FROM public.story_deletions
    WHERE story_id = '00000000-0000-4000-8000-000000000020';
  BEGIN
    PERFORM public.finish_story_deletion(deletion_id);
  EXCEPTION WHEN SQLSTATE '55000' THEN
    NULL;
  END;
  PERFORM public.mark_story_deletion_bytes_deleted(deletion_id);
  PERFORM public.finish_story_deletion(deletion_id);
  IF (SELECT status FROM public.story_deletions WHERE id = deletion_id) <> 'done'
     OR EXISTS (SELECT 1 FROM public.story_bookshelves WHERE story_id = '00000000-0000-4000-8000-000000000020')
     OR EXISTS (SELECT 1 FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000020')
     OR EXISTS (SELECT 1 FROM public.story_uploads WHERE id = '00000000-0000-4000-8000-000000000020') THEN
    RAISE EXCEPTION 'Finish must remove Story, reservation, and every active or removed link';
  END IF;
END $$;

-- Attempts, abandonment, operator requeue, and retained done-row purge remain.
DO $$
DECLARE claimed_attempts integer; purged bigint;
BEGIN
  INSERT INTO public.story_deletions (id, story_id, reason, status, attempts)
    VALUES ('20000000-0000-4000-8000-000000000055', '20000000-0000-4000-8000-000000000055',
      'reservation_expired', 'failed', 9);
  SELECT d.attempts INTO claimed_attempts
    FROM public.claim_story_deletion('20000000-0000-4000-8000-000000000055') d;
  IF claimed_attempts <> 10 THEN RAISE EXCEPTION 'The tenth claim must reach attempt ten'; END IF;
  IF NOT public.mark_story_deletion_failed('20000000-0000-4000-8000-000000000055', 'mux_5xx') THEN
    RAISE EXCEPTION 'A tenth failure must report abandonment';
  END IF;
  IF (SELECT status FROM public.story_deletions WHERE id = '20000000-0000-4000-8000-000000000055') <> 'abandoned' THEN
    RAISE EXCEPTION 'Attempt ten must set abandoned status';
  END IF;
  IF EXISTS (SELECT 1 FROM public.claim_story_deletion('20000000-0000-4000-8000-000000000055'))
     OR EXISTS (SELECT 1 FROM public.claim_story_deletions(25)
       WHERE id = '20000000-0000-4000-8000-000000000055') THEN
    RAISE EXCEPTION 'Claim functions must not return abandoned tombstones';
  END IF;
  PERFORM public.requeue_story_deletion('20000000-0000-4000-8000-000000000055');
  IF (SELECT status <> 'pending' OR attempts <> 0 OR last_error IS NOT NULL OR next_attempt_at > now()
      FROM public.story_deletions WHERE id = '20000000-0000-4000-8000-000000000055') THEN
    RAISE EXCEPTION 'Operator requeue must reset status, attempts, error, and due time';
  END IF;

  INSERT INTO public.story_deletions (id, story_id, reason, status, updated_at)
    VALUES
      ('20000000-0000-4000-8000-000000000056', '20000000-0000-4000-8000-000000000056',
        'reservation_expired', 'done', now() - interval '31 days'),
      ('20000000-0000-4000-8000-000000000057', '20000000-0000-4000-8000-000000000057',
        'reservation_expired', 'done', now() - interval '2 days');
  purged := public.purge_story_deletions();
  IF purged <> 1
     OR EXISTS (SELECT 1 FROM public.story_deletions WHERE id = '20000000-0000-4000-8000-000000000056')
     OR NOT EXISTS (SELECT 1 FROM public.story_deletions WHERE id = '20000000-0000-4000-8000-000000000057') THEN
    RAISE EXCEPTION 'Only done tombstones older than thirty days should be purged';
  END IF;
END $$;

RESET ROLE;
ROLLBACK;
