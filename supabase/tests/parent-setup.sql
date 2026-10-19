\set ON_ERROR_STOP on

-- Parent onboarding uses synthetic profiles, children and Story metadata only.
BEGIN;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
 ('00000000-0000-4000-8000-000000000096', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'setup-other-parent@example.com', '', now(), '{}', '{}', now(), now()),
 ('00000000-0000-4000-8000-000000000098', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'setup-new-parent@example.com', '', now(), '{}', '{}', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (user_id, display_name)
VALUES ('00000000-0000-4000-8000-000000000096', 'Other Synthetic Parent')
ON CONFLICT (user_id) DO NOTHING;
INSERT INTO public.bookshelves (id, owner_id, child_name)
VALUES ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000096', 'Other Family Child')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.children (owner_id, bookshelf_id, name)
VALUES ('00000000-0000-4000-8000-000000000096', '00000000-0000-4000-8000-000000000021', 'Other Family Child')
ON CONFLICT (bookshelf_id) DO NOTHING;

INSERT INTO public.stories (id, created_by, story_type, title, media_paths)
VALUES (
  '10000000-0000-4000-8000-000000000250',
  '00000000-0000-4000-8000-000000000002',
  'personal', 'Synthetic reusable Story',
  ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000250/0000.mp4']
)
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
VALUES ('10000000-0000-4000-8000-000000000250', '00000000-0000-4000-8000-000000000010')
ON CONFLICT (story_id, bookshelf_id) DO NOTHING;
INSERT INTO public.stories (id, created_by, story_type, title)
VALUES ('10000000-0000-4000-8000-000000000251', '00000000-0000-4000-8000-000000000002', 'personal', 'Pending deletion Story')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
VALUES ('10000000-0000-4000-8000-000000000251', '00000000-0000-4000-8000-000000000010')
ON CONFLICT (story_id, bookshelf_id) DO NOTHING;
INSERT INTO public.story_deletions (story_id, requested_by, reason)
VALUES ('10000000-0000-4000-8000-000000000251', '00000000-0000-4000-8000-000000000002', 'story_deleted')
ON CONFLICT (story_id) DO NOTHING;

DO $$
DECLARE create_definer boolean; share_definer boolean; profile_reader_definer boolean;
BEGIN
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.profiles'::regclass)
     OR NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.children'::regclass) THEN
    RAISE EXCEPTION 'Profile and Child tables must force RLS';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.profiles', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.profiles', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.profiles', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.profiles', 'DELETE')
     OR NOT has_table_privilege('authenticated', 'public.children', 'SELECT')
     OR has_table_privilege('authenticated', 'public.children', 'INSERT')
     OR has_table_privilege('authenticated', 'public.bookshelves', 'INSERT') THEN
    RAISE EXCEPTION 'Profile, Child, or Bookshelf grants are too broad or missing';
  END IF;
  IF has_function_privilege('anon', 'public.create_child_bookshelf(text,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.create_child_bookshelf(text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.share_stories_with_owned_bookshelf(uuid,uuid,uuid[])', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.share_stories_with_owned_bookshelf(uuid,uuid,uuid[])', 'EXECUTE')
     OR has_function_privilege('anon', 'private.can_current_user_read_reader_profile(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'private.can_current_user_read_reader_profile(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Parent setup RPC execution grants are incorrect';
  END IF;
  SELECT p.prosecdef INTO create_definer FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'create_child_bookshelf';
  SELECT p.prosecdef INTO share_definer FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'share_stories_with_owned_bookshelf';
  SELECT p.prosecdef INTO profile_reader_definer FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private' AND p.proname = 'can_current_user_read_reader_profile';
  IF NOT coalesce(create_definer, false) OR NOT coalesce(share_definer, false)
     OR NOT coalesce(profile_reader_definer, false)
     OR NOT EXISTS (
       SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'create_child_bookshelf'
         AND coalesce(p.proconfig @> ARRAY['search_path=""'], false)
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'share_stories_with_owned_bookshelf'
         AND coalesce(p.proconfig @> ARRAY['search_path=""'], false)
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'private' AND p.proname = 'can_current_user_read_reader_profile'
         AND coalesce(p.proconfig @> ARRAY['search_path=""'], false)
     ) THEN
    RAISE EXCEPTION 'Parent setup functions must be SECURITY DEFINER with an empty search_path';
  END IF;
END $$;

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE created_shelf uuid; created_child uuid; count_profiles integer; created_second uuid;
  linked integer; retried integer; denied boolean := false;
BEGIN
  SELECT count(*) INTO count_profiles FROM public.profiles
    WHERE user_id IN ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002');
  IF count_profiles <> 2 THEN RAISE EXCEPTION 'Parent can read own profile and a shared Reader profile'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE user_id = '00000000-0000-4000-8000-000000000096') THEN
    RAISE EXCEPTION 'Parent can read a profile from another family';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.children WHERE bookshelf_id = '00000000-0000-4000-8000-000000000010' AND name = 'Sample Child') THEN
    RAISE EXCEPTION 'Existing Bookshelf Child backfill is missing';
  END IF;

  UPDATE public.profiles SET display_name = 'Sample Parent Updated', avatar_key = 'leaf', updated_at = now()
    WHERE user_id = auth.uid();
  SELECT result.bookshelf_id, result.child_id INTO created_shelf, created_child
    FROM public.create_child_bookshelf('  Test   Second Child  ', 'flower') AS result;
  PERFORM set_config('story.test_parent_setup_shelf', created_shelf::text, true);
  IF NOT EXISTS (
    SELECT 1 FROM public.bookshelves b
    JOIN public.children c ON c.bookshelf_id = b.id
    JOIN public.bookshelf_members m ON m.bookshelf_id = b.id AND m.user_id = auth.uid()
    WHERE b.id = created_shelf AND b.owner_id = auth.uid() AND b.child_name = 'Test Second Child'
      AND c.id = created_child AND c.name = 'Test Second Child' AND c.avatar_key = 'flower'
      AND m.role = 'parent' AND m.status = 'active'
  ) THEN RAISE EXCEPTION 'Child Bookshelf creation was not atomic or correctly owned'; END IF;

  linked := public.share_stories_with_owned_bookshelf(
    '00000000-0000-4000-8000-000000000010', created_shelf,
    ARRAY['10000000-0000-4000-8000-000000000250']::uuid[]
  );
  retried := public.share_stories_with_owned_bookshelf(
    '00000000-0000-4000-8000-000000000010', created_shelf,
    ARRAY['10000000-0000-4000-8000-000000000250']::uuid[]
  );
  IF linked <> 1 OR retried <> 0 THEN RAISE EXCEPTION 'Story reuse is not idempotent'; END IF;
  IF (SELECT count(*) FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000250') <> 1
     OR (SELECT count(*) FROM public.story_bookshelves WHERE story_id = '10000000-0000-4000-8000-000000000250') <> 2
     OR (SELECT media_paths FROM public.stories WHERE id = '10000000-0000-4000-8000-000000000250')
       <> ARRAY['00000000-0000-4000-8000-000000000010/10000000-0000-4000-8000-000000000250/0000.mp4'] THEN
    RAISE EXCEPTION 'Story reuse must add only a link and preserve one Story/media record';
  END IF;

  BEGIN
    PERFORM public.share_stories_with_owned_bookshelf(
      '00000000-0000-4000-8000-000000000010',
      '00000000-0000-4000-8000-000000000021',
      ARRAY['10000000-0000-4000-8000-000000000250']::uuid[]
    );
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Parent linked a Story to another family Bookshelf'; END IF;

  SELECT result.bookshelf_id INTO created_second
    FROM public.create_child_bookshelf('Pending Story Target', null) AS result;
  denied := false;
  BEGIN
    PERFORM public.share_stories_with_owned_bookshelf(
      '00000000-0000-4000-8000-000000000010', created_second,
      ARRAY['10000000-0000-4000-8000-000000000251']::uuid[]
    );
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied OR EXISTS (
    SELECT 1 FROM public.story_bookshelves
    WHERE story_id = '10000000-0000-4000-8000-000000000251' AND bookshelf_id = created_second AND removed_at IS NULL
  ) THEN RAISE EXCEPTION 'A Story pending deletion was reused'; END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000098","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000098', true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE denied boolean := false; created_shelf uuid;
BEGIN
  BEGIN
    PERFORM * FROM public.create_child_bookshelf('Must Have Profile', null);
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Bookshelf creation did not require a completed profile'; END IF;

  INSERT INTO public.profiles (user_id, display_name) VALUES (auth.uid(), 'New Synthetic Parent');
  SELECT result.bookshelf_id INTO created_shelf
    FROM public.create_child_bookshelf('New Parent Child', 'book') AS result;
  IF NOT EXISTS (
    SELECT 1 FROM public.bookshelves b JOIN public.children c ON c.bookshelf_id = b.id
    WHERE b.id = created_shelf AND b.owner_id = auth.uid() AND c.name = 'New Parent Child' AND c.avatar_key = 'book'
  ) THEN RAISE EXCEPTION 'A new Parent could not create their first Child Bookshelf'; END IF;
  PERFORM set_config('story.test_new_parent_shelf', created_shelf::text, true);
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.children WHERE bookshelf_id = '00000000-0000-4000-8000-000000000010' AND name = 'Sample Child') THEN
    RAISE EXCEPTION 'Active Reader cannot see the Child identity for an accessible Bookshelf';
  END IF;
  IF EXISTS (SELECT 1 FROM public.children WHERE bookshelf_id = '00000000-0000-4000-8000-000000000021') THEN
    RAISE EXCEPTION 'Reader can see a Child from another family';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE user_id = '00000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'Reader can read the Parent profile without a shared-Reader rule';
  END IF;
END $$;
RESET ROLE;

DO $$ BEGIN RAISE NOTICE 'PASS Parent profile, Child Bookshelf creation, contextual RLS, and Story reuse'; END $$;
ROLLBACK;
