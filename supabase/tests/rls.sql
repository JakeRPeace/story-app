\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
  expected_tables text[] := ARRAY[
    'bookshelves',
    'bookshelf_members',
    'stories',
    'story_bookshelves',
    'recordings',
    'story_uploads',
    'story_deletions',
    'profiles',
    'children',
    'mux_webhook_events',
    'story_mux_segments',
    'reader_invitations',
    'reader_invitation_bookshelves',
    'reader_invitation_send_events',
    'story_deletion_events',
    'child_photo_deletions',
    'story_prompt_requests',
    'client_failure_events'
  ];
  table_count integer;
  public_table_count integer;
  enabled_count integer;
  forced_count integer;
  protected_public_table_count integer;
  definer_count integer;
  bypass_owner_count integer;
  expected_definer_count integer;
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM auth.users
       WHERE id = '00000000-0000-4000-8000-000000000001'
         AND email = 'parent@example.com'
     )
     OR NOT EXISTS (
       SELECT 1 FROM auth.users
       WHERE id = '00000000-0000-4000-8000-000000000002'
         AND email = 'reader@example.com'
     ) THEN
    RAISE EXCEPTION 'Expected the synthetic Parent and Reader seed accounts';
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE c.relrowsecurity),
         count(*) FILTER (WHERE c.relforcerowsecurity)
    INTO table_count, enabled_count, forced_count
  FROM pg_class AS c
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relname = ANY (expected_tables);

  SELECT count(*),
         count(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity)
    INTO public_table_count, protected_public_table_count
  FROM pg_class AS c
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r';

  IF public_table_count <> cardinality(expected_tables)
     OR table_count <> cardinality(expected_tables)
     OR enabled_count <> table_count
     OR forced_count <> table_count
     OR protected_public_table_count <> public_table_count THEN
    RAISE EXCEPTION 'Expected every public table (%) to be listed and to have enabled and forced RLS (public %, listed %, enabled %, forced %, protected %)',
      cardinality(expected_tables), public_table_count, table_count, enabled_count,
      forced_count, protected_public_table_count;
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE r.rolbypassrls),
         count(*) FILTER (
           WHERE f.proname IN (
             'is_current_user_bookshelf_member',
             'can_current_user_access_story',
             'is_current_user_bookshelf_reader',
             'can_read_story_media',
             'can_write_story_media',
             'can_publish_story_upload',
             'lock_story_upload_reservation',
             'cleanup_expired_story_uploads',
             'enqueue_expired_story_uploads',
             'finish_story_deletion',
             'can_current_user_record_to_bookshelf',
             'can_current_user_read_reader_profile',
             'audit_story_deletion_queue',
             'can_write_child_photo',
             'can_read_child_photo',
             'enqueue_child_photo_deletion_on_child_delete',
             'enqueue_child_photo_deletion_on_photo_change'
           )
         )
    INTO definer_count, bypass_owner_count, expected_definer_count
  FROM pg_proc AS f
  JOIN pg_namespace AS n ON n.oid = f.pronamespace
  JOIN pg_roles AS r ON r.oid = f.proowner
  WHERE n.nspname = 'private'
    AND f.prosecdef;

  IF definer_count <> 17
     OR expected_definer_count <> 17
     OR bypass_owner_count <> definer_count THEN
    RAISE EXCEPTION 'Expected each private SECURITY DEFINER function to be owned by a BYPASSRLS role';
  END IF;

  IF has_table_privilege('anon', 'public.bookshelves', 'SELECT')
     OR has_table_privilege('anon', 'public.bookshelf_members', 'SELECT')
     OR has_table_privilege('anon', 'public.stories', 'SELECT')
     OR has_table_privilege('anon', 'public.story_bookshelves', 'SELECT')
     OR has_table_privilege('anon', 'public.recordings', 'SELECT')
     OR has_table_privilege('anon', 'public.story_uploads', 'SELECT')
     OR has_table_privilege('anon', 'public.story_mux_segments', 'SELECT')
     OR has_table_privilege('anon', 'public.story_deletions', 'SELECT')
     OR has_table_privilege('anon', 'public.profiles', 'SELECT')
     OR has_table_privilege('anon', 'public.children', 'SELECT')
     OR has_table_privilege('anon', 'public.mux_webhook_events', 'SELECT')
     OR has_table_privilege('anon', 'public.reader_invitations', 'SELECT')
     OR has_table_privilege('anon', 'public.reader_invitation_bookshelves', 'SELECT')
     OR has_table_privilege('anon', 'public.reader_invitation_send_events', 'SELECT')
     OR has_table_privilege('anon', 'public.story_deletion_events', 'SELECT')
     OR has_table_privilege('anon', 'public.child_photo_deletions', 'SELECT')
     OR has_table_privilege('anon', 'public.story_prompt_requests', 'SELECT')
     OR has_table_privilege('anon', 'public.client_failure_events', 'SELECT') THEN
    RAISE EXCEPTION 'Expected anon to have no public table SELECT grants';
  END IF;

  IF has_table_privilege('authenticated', 'public.reader_invitations', 'SELECT')
     OR has_table_privilege('authenticated', 'public.reader_invitations', 'INSERT')
     OR has_table_privilege('authenticated', 'public.reader_invitations', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.reader_invitations', 'DELETE')
     OR has_table_privilege('authenticated', 'public.reader_invitation_bookshelves', 'SELECT')
     OR has_table_privilege('authenticated', 'public.reader_invitation_bookshelves', 'INSERT')
     OR has_table_privilege('authenticated', 'public.reader_invitation_bookshelves', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.reader_invitation_bookshelves', 'DELETE')
     OR has_table_privilege('authenticated', 'public.reader_invitation_send_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.reader_invitation_send_events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.reader_invitation_send_events', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.reader_invitation_send_events', 'DELETE') THEN
    RAISE EXCEPTION 'Expected authenticated to have no Reader invitation table privileges';
  END IF;

  IF has_table_privilege('anon', 'public.story_deletion_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.story_deletion_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.story_deletion_events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.story_deletion_events', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.story_deletion_events', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.story_deletion_events', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.story_deletion_events', 'INSERT') THEN
    RAISE EXCEPTION 'Story deletion audit must be service-role only';
  END IF;

  IF has_table_privilege('anon', 'public.child_photo_deletions', 'SELECT')
     OR has_table_privilege('authenticated', 'public.child_photo_deletions', 'SELECT')
     OR has_table_privilege('authenticated', 'public.child_photo_deletions', 'INSERT')
     OR has_table_privilege('authenticated', 'public.child_photo_deletions', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.child_photo_deletions', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.child_photo_deletions', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.child_photo_deletions', 'DELETE') THEN
    RAISE EXCEPTION 'Child photo cleanup must be service-role only';
  END IF;

  IF has_table_privilege('anon', 'public.story_prompt_requests', 'SELECT')
     OR has_table_privilege('authenticated', 'public.story_prompt_requests', 'SELECT')
     OR has_table_privilege('authenticated', 'public.story_prompt_requests', 'INSERT')
     OR has_table_privilege('authenticated', 'public.story_prompt_requests', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.story_prompt_requests', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.story_prompt_requests', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.story_prompt_requests', 'INSERT') THEN
    RAISE EXCEPTION 'Story prompt quota must be service-role only';
  END IF;

  IF has_table_privilege('anon', 'public.client_failure_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.client_failure_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.client_failure_events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.client_failure_events', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.client_failure_events', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.client_failure_events', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.client_failure_events', 'INSERT') THEN
    RAISE EXCEPTION 'Client failure events must be service-role readable with RPC-only writes';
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

  IF has_table_privilege('authenticated', 'public.stories', 'INSERT')
     OR has_column_privilege('authenticated', 'public.stories', 'id', 'INSERT')
     OR has_column_privilege('authenticated', 'public.stories', 'created_by', 'INSERT')
     OR has_column_privilege('authenticated', 'public.stories', 'story_type', 'INSERT')
     OR has_column_privilege('authenticated', 'public.stories', 'title', 'INSERT')
     OR has_column_privilege('authenticated', 'public.stories', 'media_paths', 'INSERT')
     OR EXISTS (
       SELECT 1 FROM pg_policies p
       WHERE p.schemaname = 'public' AND p.tablename = 'stories'
         AND p.cmd IN ('INSERT', 'ALL')
     ) THEN
    RAISE EXCEPTION 'Authenticated clients must publish Stories through the publish RPCs';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'stories' AND column_name = 'note'
  ) THEN
    RAISE EXCEPTION 'Migration 0027 must add public.stories.note';
  END IF;
  IF has_column_privilege('authenticated', 'public.stories', 'note', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.stories', 'note', 'UPDATE')
     OR has_column_privilege('anon', 'public.stories', 'note', 'SELECT') THEN
    RAISE EXCEPTION 'stories.note must allow authenticated UPDATE only (never INSERT or anon SELECT)';
  END IF;

  IF has_table_privilege('authenticated', 'public.recordings', 'SELECT') THEN
    RAISE EXCEPTION 'Expected authenticated to have no recordings SELECT grant';
  END IF;
  IF has_table_privilege('authenticated', 'public.story_mux_segments', 'SELECT')
     OR has_table_privilege('authenticated', 'public.story_mux_segments', 'INSERT')
     OR has_table_privilege('authenticated', 'public.story_mux_segments', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.story_mux_segments', 'DELETE')
     OR has_any_column_privilege('authenticated', 'public.story_mux_segments', 'SELECT')
     OR has_any_column_privilege('authenticated', 'public.story_mux_segments', 'INSERT')
     OR has_any_column_privilege('authenticated', 'public.story_mux_segments', 'UPDATE') THEN
    RAISE EXCEPTION 'Mux segment state must be service-role only';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.stories', 'title', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.stories', 'author', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.stories', 'created_by', 'UPDATE') THEN
    RAISE EXCEPTION 'Expected authenticated to update only the Story title column';
  END IF;
  IF has_column_privilege('authenticated', 'public.stories', 'id', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.stories', 'story_type', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.stories', 'prompt', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.stories', 'book_title', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.stories', 'media_paths', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.stories', 'created_at', 'UPDATE') THEN
    RAISE EXCEPTION 'Authenticated must not update other Story columns';
  END IF;
END
$$;

-- The title cap also applies to newly inserted rows (run as the test owner,
-- since client inserts are denied separately below).
DO $$
DECLARE
  inserted_id uuid;
BEGIN
  INSERT INTO public.stories (created_by, story_type, title)
    VALUES ('00000000-0000-4000-8000-000000000002', 'personal', repeat('S', 60))
    RETURNING id INTO inserted_id;
  DELETE FROM public.stories WHERE id = inserted_id;
  BEGIN
    INSERT INTO public.stories (created_by, story_type, title)
      VALUES ('00000000-0000-4000-8000-000000000002', 'personal', repeat('S', 61));
    RAISE EXCEPTION 'A new 61-character title must fail the constraint';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END
$$;

-- These inactive and non-member accounts are scoped to this rolled-back test.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    '00000000-0000-4000-8000-000000000003',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'nonmember@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  ),
  (
    '00000000-0000-4000-8000-000000000004',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'pending@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  ),
  (
    '00000000-0000-4000-8000-000000000005',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'removed@example.com', '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  )
on conflict (id) do nothing;

insert into public.bookshelf_members (bookshelf_id, user_id, role, status)
values
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000004', 'reader', 'pending'),
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000005', 'reader', 'removed')
on conflict (bookshelf_id, user_id) do nothing;

insert into public.recordings (id, story_id, mux_upload_id, mux_asset_id)
values (
  '00000000-0000-4000-8000-000000000030',
  '00000000-0000-4000-8000-000000000020',
  'synthetic-upload-id',
  'synthetic-asset-id'
)
on conflict (id) do nothing;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claim.role = 'authenticated';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookshelves) <> 4 THEN
    RAISE EXCEPTION 'Parent Bookshelf visibility mismatch';
  END IF;
  IF (SELECT count(*) FROM public.bookshelf_members) <> 4 THEN
    RAISE EXCEPTION 'Parent membership visibility mismatch';
  END IF;
  IF (SELECT count(*) FROM public.stories) <> 2 THEN
    RAISE EXCEPTION 'Parent Story visibility mismatch';
  END IF;
  IF (SELECT count(*) FROM public.story_bookshelves) <> 2 THEN
    RAISE EXCEPTION 'Parent Story link visibility mismatch';
  END IF;
  IF (SELECT array_agg(id ORDER BY id) FROM public.bookshelves) <> ARRAY[
       '00000000-0000-4000-8000-000000000010'::uuid,
       '00000000-0000-4000-8000-000000000011'::uuid,
       '00000000-0000-4000-8000-000000000013'::uuid,
       '00000000-0000-4000-8000-000000000014'::uuid
     ] THEN
    RAISE EXCEPTION 'Parent must see exactly Bookshelves ...010, ...011, ...013, and ...014';
  END IF;
  IF (SELECT array_agg(id ORDER BY id) FROM public.stories) <> ARRAY[
       '00000000-0000-4000-8000-000000000020'::uuid,
       '00000000-0000-4000-8000-000000000021'::uuid
     ] THEN
    RAISE EXCEPTION 'Parent must see exactly Stories ...020 and ...021';
  END IF;
END
$$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookshelves) <> 3 THEN
    RAISE EXCEPTION 'Reader must see only their three active Bookshelves';
  END IF;
  IF (SELECT count(*) FROM public.bookshelf_members) <> 6 THEN
    RAISE EXCEPTION 'Reader membership visibility mismatch';
  END IF;
  IF (SELECT count(*) FROM public.stories) <> 1 THEN
    RAISE EXCEPTION 'Reader must not see the Parent-only Story';
  END IF;
  IF (SELECT count(*) FROM public.story_bookshelves) <> 1 THEN
    RAISE EXCEPTION 'Reader must not see the Parent-only Story link';
  END IF;
  IF (SELECT array_agg(id ORDER BY id) FROM public.bookshelves) <> ARRAY[
       '00000000-0000-4000-8000-000000000010'::uuid,
       '00000000-0000-4000-8000-000000000011'::uuid,
       '00000000-0000-4000-8000-000000000013'::uuid
     ] THEN
    RAISE EXCEPTION 'Reader must see Bookshelves ...010, ...011, ...013 and never ...014';
  END IF;
  IF (SELECT array_agg(bookshelf_id::text || '/' || user_id::text ORDER BY bookshelf_id, user_id)
      FROM public.bookshelf_members) <> ARRAY[
       '00000000-0000-4000-8000-000000000010/00000000-0000-4000-8000-000000000001',
       '00000000-0000-4000-8000-000000000010/00000000-0000-4000-8000-000000000002',
       '00000000-0000-4000-8000-000000000011/00000000-0000-4000-8000-000000000001',
       '00000000-0000-4000-8000-000000000011/00000000-0000-4000-8000-000000000002',
       '00000000-0000-4000-8000-000000000013/00000000-0000-4000-8000-000000000001',
       '00000000-0000-4000-8000-000000000013/00000000-0000-4000-8000-000000000002'
     ]::text[] THEN
    RAISE EXCEPTION 'Reader must see their own and Parent membership rows on their three active Bookshelves';
  END IF;
  IF (SELECT array_agg(id ORDER BY id) FROM public.stories) <> ARRAY[
       '00000000-0000-4000-8000-000000000020'::uuid
     ] THEN
    RAISE EXCEPTION 'Reader must see Story ...020 and never ...021';
  END IF;
  IF (SELECT array_agg(story_id::text || '/' || bookshelf_id::text ORDER BY story_id, bookshelf_id)
      FROM public.story_bookshelves) <> ARRAY[
       '00000000-0000-4000-8000-000000000020/00000000-0000-4000-8000-000000000010'
     ]::text[] THEN
    RAISE EXCEPTION 'Reader must see only the ...020 to ...010 Story link';
  END IF;
END
$$;

DO $$
DECLARE
  changed integer;
BEGIN
  UPDATE public.stories
     SET title = 'Synthetic Reader-edited title'
   WHERE id = '00000000-0000-4000-8000-000000000020';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 OR (SELECT title FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000020') <> 'Synthetic Reader-edited title' THEN
    RAISE EXCEPTION 'The owning Reader must be able to update their Story title';
  END IF;
  -- PostgreSQL char_length counts Unicode characters, matching the sanitizer.
  UPDATE public.stories SET title = repeat('S', 60)
   WHERE id = '00000000-0000-4000-8000-000000000020';
  UPDATE public.stories SET title = repeat('😀', 60)
   WHERE id = '00000000-0000-4000-8000-000000000020';
  BEGIN
    UPDATE public.stories SET title = repeat('S', 61)
     WHERE id = '00000000-0000-4000-8000-000000000020';
    RAISE EXCEPTION 'A 61-character title must fail the constraint';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.stories SET title = repeat('😀', 61)
     WHERE id = '00000000-0000-4000-8000-000000000020';
    RAISE EXCEPTION 'A 61-character Unicode title must fail the constraint';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE public.stories SET title = NULL
   WHERE id = '00000000-0000-4000-8000-000000000020';
END
$$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000003';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookshelves) <> 0
     OR (SELECT count(*) FROM public.bookshelf_members) <> 0
     OR (SELECT count(*) FROM public.stories) <> 0
     OR (SELECT count(*) FROM public.story_bookshelves) <> 0 THEN
    RAISE EXCEPTION 'Non-member must see zero Bookshelf, membership, Story, and Story link rows';
  END IF;
END
$$;

DO $$
DECLARE
  changed integer;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  UPDATE public.stories SET title = 'Unauthorized Parent edit'
   WHERE id = '00000000-0000-4000-8000-000000000020';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN
    RAISE EXCEPTION 'A Parent must not update the Reader-owned Story title';
  END IF;
END
$$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000004';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookshelves) <> 0
     OR (SELECT count(*) FROM public.bookshelf_members) <> 1
     OR (SELECT count(*) FROM public.stories) <> 0
     OR (SELECT count(*) FROM public.story_bookshelves) <> 0
     OR NOT EXISTS (
       SELECT 1 FROM public.bookshelf_members
       WHERE bookshelf_id = '00000000-0000-4000-8000-000000000010'
         AND user_id = '00000000-0000-4000-8000-000000000004'
         AND status = 'pending'
     ) THEN
    RAISE EXCEPTION 'Pending Reader may see only their pending membership row';
  END IF;
END
$$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000005","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000005';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookshelves) <> 0
     OR (SELECT count(*) FROM public.bookshelf_members) <> 1
     OR (SELECT count(*) FROM public.stories) <> 0
     OR (SELECT count(*) FROM public.story_bookshelves) <> 0
     OR NOT EXISTS (
       SELECT 1 FROM public.bookshelf_members
       WHERE bookshelf_id = '00000000-0000-4000-8000-000000000010'
         AND user_id = '00000000-0000-4000-8000-000000000005'
         AND status = 'removed'
     ) THEN
    RAISE EXCEPTION 'Removed Reader may see only their removed membership row';
  END IF;
END
$$;

-- Revoke the actual owning Reader's membership: a non-owner denial alone
-- would not exercise the active-membership requirement of the title policy.
RESET ROLE;
UPDATE public.bookshelf_members SET status = 'removed'
 WHERE bookshelf_id = '00000000-0000-4000-8000-000000000010'
   AND user_id = '00000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

DO $$
DECLARE
  changed integer;
BEGIN
  UPDATE public.stories SET title = 'Unauthorized removed Reader edit'
   WHERE id = '00000000-0000-4000-8000-000000000020';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN
    RAISE EXCEPTION 'A removed owning Reader must not update their Story title';
  END IF;
END
$$;

RESET ROLE;
DO $$
BEGIN
  IF (SELECT title FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000020') IS NOT NULL THEN
    RAISE EXCEPTION 'The removed Reader title update must leave the stored title unchanged';
  END IF;
END
$$;
UPDATE public.bookshelf_members SET status = 'active'
 WHERE bookshelf_id = '00000000-0000-4000-8000-000000000010'
   AND user_id = '00000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  actor_id uuid;
  write_test record;
  denied boolean;
BEGIN
  FOR actor_id IN SELECT unnest(ARRAY[
    '00000000-0000-4000-8000-000000000001'::uuid,
    '00000000-0000-4000-8000-000000000002'::uuid,
    '00000000-0000-4000-8000-000000000003'::uuid
  ]) LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', actor_id::text, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', actor_id::text, true);
    FOR write_test IN
      SELECT * FROM (VALUES
        ('insert bookshelves', format('INSERT INTO public.bookshelves (owner_id, child_name) VALUES (%L::uuid, %L)', actor_id, 'Unauthorized')),
        ('update bookshelves', 'UPDATE public.bookshelves SET child_name = ''Unauthorized'' WHERE id = ''00000000-0000-4000-8000-000000000010'''),
        ('delete bookshelves', 'DELETE FROM public.bookshelves WHERE id = ''00000000-0000-4000-8000-000000000010'''),
        ('insert bookshelf_members', format('INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status) VALUES (%L::uuid, %L::uuid, ''reader'', ''active'')', '00000000-0000-4000-8000-000000000014', actor_id)),
        ('update bookshelf_members', format('UPDATE public.bookshelf_members SET status = ''removed'' WHERE bookshelf_id = ''00000000-0000-4000-8000-000000000010'' AND user_id = %L::uuid', actor_id)),
        ('delete bookshelf_members', format('DELETE FROM public.bookshelf_members WHERE bookshelf_id = ''00000000-0000-4000-8000-000000000010'' AND user_id = %L::uuid', actor_id)),
        ('insert stories', format('INSERT INTO public.stories (created_by, story_type, title) VALUES (%L::uuid, ''personal'', ''Unauthorized'')', actor_id)),
        ('update Story metadata', 'UPDATE public.stories SET author = ''Unauthorized'' WHERE id = ''00000000-0000-4000-8000-000000000020'''),
        ('delete stories', 'DELETE FROM public.stories WHERE id = ''00000000-0000-4000-8000-000000000020'''),
        ('insert story_bookshelves', 'INSERT INTO public.story_bookshelves (story_id, bookshelf_id) VALUES (''00000000-0000-4000-8000-000000000020'', ''00000000-0000-4000-8000-000000000014'')'),
        ('update story_bookshelves', 'UPDATE public.story_bookshelves SET created_at = now() WHERE story_id = ''00000000-0000-4000-8000-000000000020'' AND bookshelf_id = ''00000000-0000-4000-8000-000000000010'''),
        ('delete story_bookshelves', 'DELETE FROM public.story_bookshelves WHERE story_id = ''00000000-0000-4000-8000-000000000020'' AND bookshelf_id = ''00000000-0000-4000-8000-000000000010'''),
        ('insert recordings', 'INSERT INTO public.recordings (story_id, mux_upload_id) VALUES (''00000000-0000-4000-8000-000000000021'', ''unauthorized'')'),
        ('update recordings', 'UPDATE public.recordings SET mux_asset_id = ''unauthorized'' WHERE story_id = ''00000000-0000-4000-8000-000000000020'''),
        ('delete recordings', 'DELETE FROM public.recordings WHERE story_id = ''00000000-0000-4000-8000-000000000020''')
      ) AS writes(label, statement)
    LOOP
      denied := false;
      BEGIN
        EXECUTE write_test.statement;
      EXCEPTION WHEN insufficient_privilege THEN
        denied := true;
      END;
      IF NOT denied THEN
        RAISE EXCEPTION 'Authenticated user % was allowed to %', actor_id, write_test.label;
      END IF;
    END LOOP;
  END LOOP;
END
$$;

RESET ROLE;
GRANT SELECT ON public.recordings TO authenticated;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.recordings) <> 0 THEN
    RAISE EXCEPTION 'Parent must not see recordings without a read policy';
  END IF;
END
$$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.recordings) <> 0 THEN
    RAISE EXCEPTION 'Reader must not see recordings without a read policy';
  END IF;
END
$$;

-- Model a row that predates migration 0004. Within this rolled-back test only,
-- insert it before reinstalling the deployed constraint definition as NOT VALID.
-- Legacy titles stay readable, but every subsequent row update is checked.
RESET ROLE;
DO $$
DECLARE
  constraint_definition text;
  validated boolean;
BEGIN
  SELECT pg_get_constraintdef(oid), convalidated
    INTO constraint_definition, validated
    FROM pg_constraint
   WHERE conrelid = 'public.stories'::regclass
     AND conname = 'stories_title_length';
  IF constraint_definition IS NULL OR validated THEN
    RAISE EXCEPTION 'The Story title constraint must remain NOT VALID for legacy rows';
  END IF;
  ALTER TABLE public.stories DROP CONSTRAINT stories_title_length;
  INSERT INTO public.stories (id, created_by, story_type, title)
    VALUES ('00000000-0000-4000-8000-000000000022',
      '00000000-0000-4000-8000-000000000002', 'personal', repeat('L', 61));
  EXECUTE format('ALTER TABLE public.stories ADD CONSTRAINT stories_title_length %s', constraint_definition);
  INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
    VALUES ('00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000010');
END
$$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

DO $$
DECLARE
  changed integer;
BEGIN
  IF (SELECT title FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000022') IS DISTINCT FROM repeat('L', 61) THEN
    RAISE EXCEPTION 'The owning Reader must still be able to read an over-limit legacy title';
  END IF;
  BEGIN
    UPDATE public.stories SET title = title
     WHERE id = '00000000-0000-4000-8000-000000000022';
    RAISE EXCEPTION 'Updating a legacy row while keeping its title over 60 characters must fail';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  IF (SELECT title FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000022') IS DISTINCT FROM repeat('L', 61) THEN
    RAISE EXCEPTION 'The rejected legacy title update must leave the row readable and unchanged';
  END IF;
  UPDATE public.stories SET title = repeat('L', 60)
   WHERE id = '00000000-0000-4000-8000-000000000022';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 OR (SELECT title FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000022') IS DISTINCT FROM repeat('L', 60) THEN
    RAISE EXCEPTION 'The owning Reader must be able to shorten a legacy title to 60 characters';
  END IF;
END
$$;

RESET ROLE;
GRANT SELECT ON public.bookshelves, public.bookshelf_members, public.stories,
  public.story_bookshelves, public.recordings TO anon;
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
SET LOCAL request.jwt.claim.role = 'anon';
SET LOCAL request.jwt.claim.sub = '';

DO $$
BEGIN
  BEGIN
    UPDATE public.stories SET title = 'Unauthorized anon edit'
     WHERE id = '00000000-0000-4000-8000-000000000020';
    RAISE EXCEPTION 'Anon must not have permission to update Story titles';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$$;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookshelves) <> 0 THEN
    RAISE EXCEPTION 'Anon must see zero Bookshelves';
  END IF;
  IF (SELECT count(*) FROM public.bookshelf_members) <> 0 THEN
    RAISE EXCEPTION 'Anon must see zero memberships';
  END IF;
  IF (SELECT count(*) FROM public.stories) <> 0 THEN
    RAISE EXCEPTION 'Anon must see zero Stories';
  END IF;
  IF (SELECT count(*) FROM public.story_bookshelves) <> 0 THEN
    RAISE EXCEPTION 'Anon must see zero Story links';
  END IF;
  IF (SELECT count(*) FROM public.recordings) <> 0 THEN
    RAISE EXCEPTION 'Anon must see zero recordings';
  END IF;
END
$$;

RESET ROLE;
\ir storage-rls.sql

ROLLBACK;
