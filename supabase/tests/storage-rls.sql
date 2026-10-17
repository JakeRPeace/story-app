-- TEST DATA ONLY: invented accounts/identifiers, no media bytes. Caller wraps
-- this shared suite in BEGIN/ROLLBACK (local rls.sql and the hosted script).
RESET ROLE;
SET LOCAL storage.allow_delete_query = 'true';

DO $$
DECLARE mux_column text; client_role text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'story-media' AND public = false) THEN
    RAISE EXCEPTION 'story-media must be a private bucket';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'storage.objects'::regclass AND relrowsecurity) THEN
    RAISE EXCEPTION 'storage.objects must have RLS enabled';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname IN ('story media read boundary', 'story media insert boundary', 'story media update boundary',
        'story media delete boundary', 'story media anon boundary') AND permissive = 'RESTRICTIVE') <> 5 THEN
    RAISE EXCEPTION 'Expected all five restrictive Storage boundaries';
  END IF;
  IF (SELECT p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'begin_story_upload') IS DISTINCT FROM false
     OR NOT EXISTS (
       SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'publish_story_upload'
         AND p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'publish_story_upload_to_bookshelves'
         AND p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
     ) THEN
    RAISE EXCEPTION 'Reservation creation must use caller RLS and both publish RPCs must be SECURITY DEFINER with an empty search_path';
  END IF;
  IF has_table_privilege('authenticated', 'public.story_bookshelves', 'INSERT')
     OR has_column_privilege('authenticated', 'public.story_bookshelves', 'story_id', 'INSERT')
     OR has_column_privilege('authenticated', 'public.story_bookshelves', 'bookshelf_id', 'INSERT') THEN
    RAISE EXCEPTION 'Story link inserts must be available only through the publish RPCs';
  END IF;
  IF has_column_privilege('authenticated', 'public.story_uploads', 'id', 'INSERT') THEN
    RAISE EXCEPTION 'Clients must not choose reservation ids or claim an existing Story';
  END IF;
  IF has_column_privilege('authenticated', 'public.story_uploads', 'expires_at', 'INSERT')
    OR has_column_privilege('authenticated', 'public.story_uploads', 'expires_at', 'UPDATE')
    OR has_any_column_privilege('authenticated', 'public.story_uploads', 'UPDATE')
    OR has_function_privilege('authenticated', 'private.cleanup_expired_story_uploads()', 'EXECUTE')
    OR has_function_privilege('anon', 'private.cleanup_expired_story_uploads()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Reservation expiry and cleanup must remain server-owned';
  END IF;
  IF NOT has_function_privilege('authenticated', 'private.lock_story_upload_reservation(uuid)', 'EXECUTE')
    OR has_function_privilege('anon', 'private.lock_story_upload_reservation(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Only authenticated callers may lock their own upload reservation';
  END IF;
  FOREACH mux_column IN ARRAY ARRAY['mux_upload_id', 'mux_asset_id'] LOOP
    FOREACH client_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF has_column_privilege(client_role, 'public.story_uploads', mux_column, 'INSERT')
        OR has_column_privilege(client_role, 'public.story_uploads', mux_column, 'UPDATE') THEN
        RAISE EXCEPTION 'Client role % must not write %', client_role, mux_column;
      END IF;
    END LOOP;
    IF NOT has_column_privilege('service_role', 'public.story_uploads', mux_column, 'UPDATE') THEN
      RAISE EXCEPTION 'Server must be able to persist %', mux_column;
    END IF;
  END LOOP;
END $$;

-- Reserved test ids: collisions fail without changing any existing account.
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT ('10000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'storage-test-' || i || '@example.com', '', now(),
  '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
FROM generate_series(1, 6) i;
INSERT INTO public.bookshelves (id, owner_id, child_name) VALUES
  ('10000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000001', 'Test Child Storage'),
  ('10000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000004', 'Test Child Elsewhere');
INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
SELECT '10000000-0000-4000-8000-000000000010',
  ('10000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  CASE WHEN i = 1 THEN 'parent' ELSE 'reader' END,
  CASE WHEN i = 5 THEN 'pending' WHEN i = 6 THEN 'removed' ELSE 'active' END
FROM unnest(ARRAY[1,2,3,5,6]) i;

INSERT INTO public.story_uploads (id, reader_id, bookshelf_id, submission_id) VALUES
  ('10000000-0000-4000-8000-000000000020', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000010', 'storage-test-owner'),
  ('10000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000010', 'storage-test-other');
INSERT INTO public.stories (id, created_by, story_type) VALUES
  ('10000000-0000-4000-8000-000000000020', '10000000-0000-4000-8000-000000000002', 'personal'),
  ('10000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000003', 'personal');
INSERT INTO public.story_bookshelves (story_id, bookshelf_id) VALUES
  ('10000000-0000-4000-8000-000000000020', '10000000-0000-4000-8000-000000000010'),
  ('10000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000010');
INSERT INTO storage.objects (bucket_id, name) VALUES
  ('story-media', '10000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000020/0000.mp4'),
  ('story-media', '10000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000021/0000.mp4');

-- Mux ids start nullable, are written by the server, and are unique across
-- reservations. The handler's conditional binding cannot replace a winner.
SET LOCAL ROLE service_role;
DO $$
DECLARE changed integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.story_uploads WHERE id IN (
    '10000000-0000-4000-8000-000000000020', '10000000-0000-4000-8000-000000000021')
    AND (mux_upload_id IS NOT NULL OR mux_asset_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'Mux ids must default to null';
  END IF;
  UPDATE public.story_uploads SET mux_upload_id = 'storage-test-mux-upload', mux_asset_id = 'storage-test-mux-asset'
    WHERE id = '10000000-0000-4000-8000-000000000020' AND mux_upload_id IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'Server could not bind Mux upload'; END IF;
  UPDATE public.story_uploads SET mux_upload_id = 'storage-test-replacement'
    WHERE id = '10000000-0000-4000-8000-000000000020' AND mux_upload_id IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN RAISE EXCEPTION 'Conditional Mux write replaced an existing binding'; END IF;
  BEGIN
    UPDATE public.story_uploads SET mux_upload_id = 'storage-test-mux-upload'
      WHERE id = '10000000-0000-4000-8000-000000000021';
    RAISE EXCEPTION 'Two reservations must not share a Mux upload id';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;
RESET ROLE;

-- Prove unrelated broad policies cannot override this bucket's boundaries.
CREATE POLICY "storage test broad policy" ON storage.objects FOR ALL TO authenticated, anon USING (true) WITH CHECK (true);
GRANT USAGE ON SCHEMA storage TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;
SET LOCAL ROLE authenticated;

DO $$
DECLARE actor integer; expected integer; changed integer; denied boolean;
  object_path text := '10000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000020/0000.mp4';
BEGIN
  FOR actor IN 1..6 LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', '10000000-0000-4000-8000-' || lpad(actor::text, 12, '0'), 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-' || lpad(actor::text, 12, '0'), true);
    expected := CASE WHEN actor = 1 THEN 2 WHEN actor IN (2,3) THEN 1 ELSE 0 END;
    IF (SELECT count(*) FROM storage.objects WHERE bucket_id = 'story-media' AND name LIKE '10000000-%') <> expected THEN
      RAISE EXCEPTION 'Storage read visibility mismatch for actor id %', actor;
    END IF;
    UPDATE storage.objects SET metadata = '{"test":true}' WHERE bucket_id = 'story-media' AND name = object_path;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> 0 THEN RAISE EXCEPTION 'Actor % updated published Story media', actor; END IF;
    DELETE FROM storage.objects WHERE bucket_id = 'story-media' AND name = object_path;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> 0 THEN RAISE EXCEPTION 'Actor % deleted published Story media', actor; END IF;
    denied := false;
    BEGIN
      INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', replace(object_path, '0000.mp4', '0001.mp4'));
    EXCEPTION WHEN insufficient_privilege THEN denied := true;
    END;
    IF NOT denied THEN RAISE EXCEPTION 'Actor % inserted published Story media', actor; END IF;
  END LOOP;

  -- Mux bindings remain server-owned even for the owning active Reader.
  PERFORM set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
  BEGIN
    UPDATE public.story_uploads SET mux_upload_id = 'storage-test-client-upload', mux_asset_id = 'storage-test-client-asset'
      WHERE id = '10000000-0000-4000-8000-000000000020';
    RAISE EXCEPTION 'Even the owning Reader must not update Mux ids';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.story_uploads (reader_id, bookshelf_id, submission_id, mux_upload_id, mux_asset_id)
      VALUES (auth.uid(), '10000000-0000-4000-8000-000000000010', 'storage-test-client-mux', 'storage-test-client-upload', 'storage-test-client-asset');
    RAISE EXCEPTION 'Even the owning Reader must not insert Mux ids';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- Pending media is writable for retries; publication freezes the reservation.
DO $$
DECLARE upload_id uuid; again_id uuid; object_path text; result uuid;
  changed integer; denied boolean; statement text; conflict_target text; has_archived_at boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'storage' AND table_name = 'objects' AND column_name = 'archived_at')
    INTO has_archived_at;
  conflict_target := CASE WHEN has_archived_at
    THEN 'ON CONFLICT (bucket_id, name COLLATE "C") WHERE archived_at IS NULL'
    ELSE 'ON CONFLICT (bucket_id, name)' END;
  upload_id := public.begin_story_upload('10000000-0000-4000-8000-000000000010', 'storage-test-retry');
  again_id := public.begin_story_upload('10000000-0000-4000-8000-000000000010', 'storage-test-retry');
  IF upload_id <> again_id THEN RAISE EXCEPTION 'Retry created another reservation'; END IF;
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = upload_id) THEN RAISE EXCEPTION 'Unuploaded Story became visible'; END IF;
  object_path := '10000000-0000-4000-8000-000000000010/' || upload_id || '/0000.mp4';
  BEGIN
    PERFORM public.publish_story_upload(upload_id, ARRAY[object_path], 'Synthetic Storage Story', null);
    RAISE EXCEPTION 'Publication without media must fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', object_path);
  UPDATE storage.objects SET metadata = '{"test":true}' WHERE bucket_id = 'story-media' AND name = object_path;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'Owning Reader could not update pending media'; END IF;
  DELETE FROM storage.objects WHERE bucket_id = 'story-media' AND name = object_path;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'Owning Reader could not delete pending media'; END IF;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', object_path);
  statement := format('INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ($1, $2, $3) %s DO UPDATE SET metadata = EXCLUDED.metadata', conflict_target);
  EXECUTE statement USING 'story-media', object_path, '{"test":true}'::jsonb;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'Owning Reader could not retry pending media'; END IF;

  FOR statement IN SELECT unnest(ARRAY[
    format('INSERT INTO storage.objects (bucket_id, name) VALUES (''story-media'', %L)', 'malformed/0000.mp4'),
    format('UPDATE storage.objects SET name = %L WHERE bucket_id = ''story-media'' AND name = %L', replace(object_path, '000000000010/', '000000000011/'), object_path)
  ]) LOOP
    denied := false;
    BEGIN EXECUTE statement; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied THEN RAISE EXCEPTION 'Malformed/cross-Bookshelf path was writable'; END IF;
  END LOOP;

  PERFORM set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media' AND name = object_path) THEN
    RAISE EXCEPTION 'Parent read pending media before finalization';
  END IF;
  PERFORM set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
  BEGIN
    INSERT INTO public.stories (id, created_by, story_type, note, media_paths)
      VALUES (upload_id, auth.uid(), 'personal', 'Synthetic local-only note', ARRAY[object_path]);
    RAISE EXCEPTION 'Direct preview inserts must reject notes';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  result := public.publish_story_upload(upload_id, ARRAY[object_path], 'Synthetic Storage Story', 'Synthetic local-only note');
  IF (SELECT note FROM public.stories WHERE id = upload_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Preview publication must discard the note argument';
  END IF;
  PERFORM public.publish_story_upload(upload_id, ARRAY[object_path], 'Synthetic Storage Story', 'Synthetic retry note');
  IF (SELECT note FROM public.stories WHERE id = upload_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Preview publication retries must keep notes null';
  END IF;
  IF result <> upload_id OR (SELECT count(*) FROM public.stories WHERE id = upload_id) <> 1
    OR (SELECT count(*) FROM public.story_bookshelves WHERE story_id = upload_id) <> 1 THEN
    RAISE EXCEPTION 'Publication must produce exactly one Story/link';
  END IF;

  UPDATE storage.objects SET metadata = '{"overwritten":true}' WHERE bucket_id = 'story-media' AND name = object_path;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN RAISE EXCEPTION 'Owning Reader updated published media'; END IF;
  DELETE FROM storage.objects WHERE bucket_id = 'story-media' AND name = object_path;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN RAISE EXCEPTION 'Owning Reader deleted published media'; END IF;
  FOR statement IN SELECT unnest(ARRAY[
    format('INSERT INTO storage.objects (bucket_id, name) VALUES (''story-media'', %L)', replace(object_path, '0000.mp4', '0001.mp4')),
    format('INSERT INTO storage.objects (bucket_id, name, metadata) VALUES (''story-media'', %L, ''{"overwritten":true}'') %s DO UPDATE SET metadata = EXCLUDED.metadata', object_path, conflict_target)
  ]) LOOP
    denied := false;
    BEGIN EXECUTE statement; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied THEN RAISE EXCEPTION 'Owning Reader inserted/overwrote published media'; END IF;
  END LOOP;
  IF (SELECT metadata FROM storage.objects WHERE bucket_id = 'story-media' AND name = object_path) IS DISTINCT FROM '{"test":true}'::jsonb THEN
    RAISE EXCEPTION 'Published media was changed or removed';
  END IF;
END $$;

-- Retries reuse the same reservation, expiry, and bound upload session.
DO $$
DECLARE upload_id uuid; paths text[]; size integer; denied boolean;
BEGIN
  upload_id := public.begin_story_upload('10000000-0000-4000-8000-000000000010', 'storage-test-owner');
  IF upload_id <> '10000000-0000-4000-8000-000000000020'
    OR (SELECT mux_upload_id FROM public.story_uploads WHERE id = upload_id) <> 'storage-test-mux-upload'
    OR (SELECT expires_at - created_at FROM public.story_uploads WHERE id = upload_id) <> interval '24 hours' THEN
    RAISE EXCEPTION 'Reservation reuse must retain the original session and expiry';
  END IF;
  upload_id := public.begin_story_upload('10000000-0000-4000-8000-000000000010', 'storage-test-segment-cap');
  SELECT array_agg('10000000-0000-4000-8000-000000000010/' || upload_id || '/' || lpad(i::text, 4, '0') || '.mp4' ORDER BY i)
    INTO paths FROM generate_series(0, 20) i;
  INSERT INTO storage.objects (bucket_id, name) SELECT 'story-media', unnest(paths[1:20]);
  IF private.can_write_story_media(paths[21]) OR private.can_read_story_media(paths[21]) THEN
    RAISE EXCEPTION 'The 21st media segment path must not be readable or writable';
  END IF;
  denied := false;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', paths[21]);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'The 21st media segment path must be rejected'; END IF;
  FOREACH size IN ARRAY ARRAY[0, 21] LOOP
    BEGIN
      PERFORM public.publish_story_upload(upload_id, paths[1:size]);
      RAISE EXCEPTION 'Publication accepted % segments', size;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  PERFORM public.publish_story_upload(upload_id, paths[1:20]);
  IF (SELECT cardinality(media_paths) FROM public.stories WHERE id = upload_id) <> 20 THEN
    RAISE EXCEPTION 'Twenty-segment boundary must be accepted';
  END IF;
END $$;

RESET ROLE;
UPDATE public.story_uploads SET expires_at = now() - interval '1 second'
  WHERE id = '10000000-0000-4000-8000-000000000020'; -- published: must survive cleanup
INSERT INTO public.story_uploads (id, reader_id, bookshelf_id, submission_id, expires_at) VALUES
  ('10000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000010', 'storage-test-expired', now() - interval '1 second'),
  ('10000000-0000-4000-8000-000000000023', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000010', 'storage-test-active', now() + interval '1 hour');
INSERT INTO storage.objects (bucket_id, name) VALUES
  ('story-media', '10000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000022/0000.mp4');
DO $$
BEGIN
  BEGIN
    UPDATE public.stories SET media_paths = array_fill('invalid.mp4'::text, ARRAY[21])
      WHERE id = '10000000-0000-4000-8000-000000000020';
    RAISE EXCEPTION 'The media_paths constraint must reject 21 segments';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
SET LOCAL ROLE authenticated;
DO $$
DECLARE path text := '10000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000022/0000.mp4';
BEGIN
  IF private.can_write_story_media(path) OR private.can_publish_story_upload('10000000-0000-4000-8000-000000000022', ARRAY[path]) THEN
    RAISE EXCEPTION 'An expired reservation must not authorize writes or publication';
  END IF;
  BEGIN
    PERFORM public.publish_story_upload('10000000-0000-4000-8000-000000000022', ARRAY[path]);
    RAISE EXCEPTION 'Expired publication must fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.publish_story_upload('10000000-0000-4000-8000-000000000020', ARRAY[path]);
    RAISE EXCEPTION 'Even a published reservation must reject an expired publish RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.begin_story_upload('10000000-0000-4000-8000-000000000010', 'storage-test-expired');
    RAISE EXCEPTION 'An expired unpublished reservation must not be reused';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SET LOCAL ROLE service_role;
DO $$
DECLARE queued bigint;
BEGIN
  queued := private.cleanup_expired_story_uploads();
  IF queued <> 1 OR NOT EXISTS (SELECT 1 FROM public.story_uploads WHERE id = '10000000-0000-4000-8000-000000000022')
    OR (SELECT count(*) FROM public.story_uploads WHERE id IN (
      '10000000-0000-4000-8000-000000000020', '10000000-0000-4000-8000-000000000022',
      '10000000-0000-4000-8000-000000000023')) <> 3 THEN
    RAISE EXCEPTION 'Cleanup must enqueue expired unpublished reservations and preserve rows';
  END IF;
  IF private.cleanup_expired_story_uploads() <> 0 THEN RAISE EXCEPTION 'Cleanup enqueue must be idempotent'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.story_deletions WHERE story_id = '10000000-0000-4000-8000-000000000022'
      AND reason = 'reservation_expired'
      AND media_paths = ARRAY['10000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000022/0000.mp4']) THEN
    RAISE EXCEPTION 'Cleanup must queue the expired reservation media path';
  END IF;
END $$;
RESET ROLE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media'
    AND name = '10000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000022/0000.mp4') THEN
    RAISE EXCEPTION 'Metadata cleanup must leave Storage object removal to a scheduled Storage API job';
  END IF;
END $$;

-- Removal revokes the actual owner, including writes to their existing bytes.
RESET ROLE;
UPDATE public.bookshelf_members SET status = 'removed'
  WHERE bookshelf_id = '10000000-0000-4000-8000-000000000010' AND user_id = '10000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
DO $$
DECLARE changed integer;
BEGIN
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media' AND name LIKE '10000000-%') THEN
    RAISE EXCEPTION 'Removed owning Reader can still read media';
  END IF;
  UPDATE storage.objects SET metadata = '{}' WHERE bucket_id = 'story-media' AND name LIKE '10000000-%';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN RAISE EXCEPTION 'Removed owning Reader can still write media'; END IF;
END $$;

SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
SET LOCAL request.jwt.claim.sub = '';
DO $$
DECLARE changed integer;
BEGIN
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'story-media') THEN
    RAISE EXCEPTION 'Anon must not read private Story media';
  END IF;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', 'malformed/0000.mp4');
    RAISE EXCEPTION 'Anon must not insert private Story media';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE storage.objects SET metadata = '{"anon":true}' WHERE bucket_id = 'story-media';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN RAISE EXCEPTION 'Anon must not update private Story media'; END IF;
  DELETE FROM storage.objects WHERE bucket_id = 'story-media';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN RAISE EXCEPTION 'Anon must not delete private Story media'; END IF;
END $$;
RESET ROLE;
