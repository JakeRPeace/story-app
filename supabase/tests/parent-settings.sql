\set ON_ERROR_STOP on

-- Synthetic Parent settings fixtures. Rolled back at the end.
BEGIN;

INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES (
  '00000000-0000-4000-8000-0000000000aa',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'other-parent@example.com', '', now(),
  '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Other Parent"}', now(), now()
) ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  child_id uuid;
  photo_path text;
  saved_name text;
  queued integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'child-photos' AND public = false AND file_size_limit = 5242880
  ) THEN
    RAISE EXCEPTION 'child-photos must be a private image bucket';
  END IF;
  IF (SELECT count(*) FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects'
        AND policyname IN (
          'child photos read boundary',
          'child photos insert boundary',
          'child photos update boundary',
          'child photos delete boundary',
          'child photos anon boundary'
        ) AND permissive = 'RESTRICTIVE') <> 5 THEN
    RAISE EXCEPTION 'Expected five restrictive child photo Storage boundaries';
  END IF;

  SELECT c.id INTO child_id FROM public.children c
  WHERE c.bookshelf_id = '00000000-0000-4000-8000-000000000010';
  IF child_id IS NULL THEN RAISE EXCEPTION 'Seed child is missing'; END IF;

  PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000aa","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000aa', true);
  BEGIN
    PERFORM public.update_child_bookshelf('00000000-0000-4000-8000-000000000010', 'Renamed Child', 'leaf');
    RAISE EXCEPTION 'Another Parent must not edit this child';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  PERFORM public.update_child_bookshelf('00000000-0000-4000-8000-000000000010', '  Sample   Child  ', 'bird');
  SELECT b.child_name, c.name INTO saved_name, saved_name
  FROM public.bookshelves b
  JOIN public.children c ON c.bookshelf_id = b.id
  WHERE b.id = '00000000-0000-4000-8000-000000000010';
  IF (SELECT child_name FROM public.bookshelves WHERE id = '00000000-0000-4000-8000-000000000010') <> 'Sample Child'
     OR (SELECT name FROM public.children WHERE bookshelf_id = '00000000-0000-4000-8000-000000000010') <> 'Sample Child'
     OR (SELECT avatar_key FROM public.children WHERE bookshelf_id = '00000000-0000-4000-8000-000000000010') <> 'bird' THEN
    RAISE EXCEPTION 'Child name and avatar must update together';
  END IF;

  photo_path := '00000000-0000-4000-8000-000000000010/' || child_id::text || '/00000000-0000-4000-8000-0000000000bb.jpg';
  BEGIN
    PERFORM public.set_child_profile_photo('00000000-0000-4000-8000-000000000010', photo_path);
    RAISE EXCEPTION 'A missing upload must not become the profile photo';
  EXCEPTION WHEN invalid_parameter_value OR check_violation THEN NULL;
  END;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

DO $$
DECLARE
  child_id uuid;
  photo_path text;
  denied boolean;
BEGIN
  SELECT c.id INTO child_id FROM public.children c
  WHERE c.bookshelf_id = '00000000-0000-4000-8000-000000000010';
  photo_path := '00000000-0000-4000-8000-000000000010/' || child_id::text || '/00000000-0000-4000-8000-0000000000bb.jpg';
  INSERT INTO storage.objects (bucket_id, name) VALUES ('child-photos', photo_path);
  PERFORM public.set_child_profile_photo('00000000-0000-4000-8000-000000000010', photo_path);
  IF (SELECT c.photo_path FROM public.children c WHERE c.id = child_id) <> photo_path THEN
    RAISE EXCEPTION 'Owning Parent must be able to save the uploaded photo';
  END IF;

  BEGIN
    UPDATE public.children SET photo_path = NULL WHERE id = child_id;
    RAISE EXCEPTION 'Authenticated must not update children directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  denied := false;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name)
    VALUES ('child-photos', '00000000-0000-4000-8000-000000000014/' || child_id::text || '/00000000-0000-4000-8000-0000000000cc.jpg');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A Parent must not write another child photo path'; END IF;
END $$;

RESET ROLE;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.child_photo_deletions) <> 0 THEN
    RAISE EXCEPTION 'The first photo must not queue a deletion';
  END IF;
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

DO $$
DECLARE child_id uuid; photo_path text; denied boolean;
BEGIN
  SELECT c.id, c.photo_path INTO child_id, photo_path FROM public.children c
  WHERE c.bookshelf_id = '00000000-0000-4000-8000-000000000010';
  IF (SELECT count(*) FROM storage.objects WHERE bucket_id = 'child-photos' AND name = photo_path) <> 1 THEN
    RAISE EXCEPTION 'An active Reader must read the current child photo';
  END IF;
  denied := false;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name)
    VALUES ('child-photos', '00000000-0000-4000-8000-000000000010/' || child_id::text || '/00000000-0000-4000-8000-0000000000dd.jpg');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A Reader must not upload a child photo'; END IF;
  BEGIN
    PERFORM public.update_child_bookshelf('00000000-0000-4000-8000-000000000010', 'Reader Edit', NULL);
    RAISE EXCEPTION 'A Reader must not edit the child';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';

DO $$
BEGIN
  IF (SELECT count(*) FROM storage.objects WHERE bucket_id = 'child-photos') <> 0 THEN
    RAISE EXCEPTION 'Anon must not read child photos';
  END IF;
END $$;

RESET ROLE;

DO $$
DECLARE queued integer; target_child uuid;
BEGIN
  SELECT c.id INTO target_child FROM public.children c
  WHERE c.bookshelf_id = '00000000-0000-4000-8000-000000000010';
  UPDATE public.children SET photo_path = NULL WHERE id = target_child;
  SELECT count(*) INTO queued FROM public.child_photo_deletions AS deletion
  WHERE deletion.child_id = target_child AND deletion.reason = 'removed' AND deletion.status = 'pending';
  IF queued <> 1 THEN RAISE EXCEPTION 'Removing a photo must queue cleanup'; END IF;
  DELETE FROM public.children WHERE id = target_child;
  IF (SELECT count(*) FROM public.child_photo_deletions AS deletion
      WHERE deletion.child_id = target_child AND deletion.reason = 'child_deleted') <> 1 THEN
    RAISE EXCEPTION 'Deleting a child must queue photo cleanup';
  END IF;
END $$;

SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$
DECLARE
  created_id uuid;
  accepted integer;
  preview_name text;
  preview_photo text;
BEGIN
  SELECT invitation_id INTO created_id
  FROM public.create_reader_link_invitation(
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000014',
    'Synthetic Link',
    encode(sha256(convert_to('synthetic-parent-settings-link-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-link-hmac', 'UTF8')), 'hex')
  );
  IF created_id IS NULL
     OR (SELECT delivery_mode FROM public.reader_invitations WHERE id = created_id) <> 'link'
     OR (SELECT email FROM public.reader_invitations WHERE id = created_id) IS NOT NULL THEN
    RAISE EXCEPTION 'A share link must not store an email address';
  END IF;

  BEGIN
    PERFORM public.accept_reader_invitation(
      encode(sha256(convert_to('synthetic-parent-settings-link-token', 'UTF8')), 'hex'),
      '00000000-0000-4000-8000-000000000001',
      'parent@example.com');
    RAISE EXCEPTION 'The owning Parent must not accept their own link';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  accepted := public.accept_reader_invitation(
    encode(sha256(convert_to('synthetic-parent-settings-link-token', 'UTF8')), 'hex'),
    '00000000-0000-4000-8000-000000000002',
    'reader@example.com');
  IF accepted < 1
     OR NOT EXISTS (
       SELECT 1 FROM public.bookshelf_members
       WHERE bookshelf_id = '00000000-0000-4000-8000-000000000014'
         AND user_id = '00000000-0000-4000-8000-000000000002'
         AND role = 'reader' AND status = 'active'
     ) THEN
    RAISE EXCEPTION 'A confirmed Reader must be able to accept a live link once';
  END IF;
  BEGIN
    PERFORM public.accept_reader_invitation(
      encode(sha256(convert_to('synthetic-parent-settings-link-token', 'UTF8')), 'hex'),
      '00000000-0000-4000-8000-0000000000aa',
      'other-parent@example.com');
    RAISE EXCEPTION 'A used link must not be accepted again';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT child_name, child_photo_path INTO preview_name, preview_photo
  FROM public.preview_reader_invitation(encode(sha256(convert_to('synthetic-parent-settings-link-token', 'UTF8')), 'hex'));
  IF preview_name IS NOT NULL OR preview_photo IS NOT NULL THEN
    RAISE EXCEPTION 'An accepted link must not preview the child';
  END IF;

  SELECT invitation_id INTO created_id
  FROM public.create_reader_link_invitation(
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000013',
    NULL,
    encode(sha256(convert_to('synthetic-parent-settings-preview-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-preview-hmac', 'UTF8')), 'hex')
  );
  SELECT child_name INTO preview_name
  FROM public.preview_reader_invitation(encode(sha256(convert_to('synthetic-parent-settings-preview-token', 'UTF8')), 'hex'));
  IF preview_name IS DISTINCT FROM 'Test Child C' THEN
    RAISE EXCEPTION 'A live link may preview the child name only after the token matches';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.preview_reader_invitation(encode(sha256(convert_to('not-a-live-token', 'UTF8')), 'hex'))
  ) THEN
    RAISE EXCEPTION 'An unknown token must preview nothing';
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';

DO $$
BEGIN
  BEGIN
    PERFORM public.preview_reader_invitation(repeat('ab', 32));
    RAISE EXCEPTION 'Authenticated callers must not preview invitations directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM 1 FROM public.child_photo_deletions;
    RAISE EXCEPTION 'Authenticated callers must not read the photo cleanup queue';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

ROLLBACK;
