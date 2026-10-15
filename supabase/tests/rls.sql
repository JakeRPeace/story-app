\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
  expected_tables text[] := ARRAY[
    'bookshelves',
    'bookshelf_members',
    'stories',
    'story_bookshelves',
    'recordings'
  ];
  table_count integer;
  public_table_count integer;
  enabled_count integer;
  forced_count integer;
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

  SELECT count(*) INTO public_table_count
  FROM pg_class AS c
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r';

  IF public_table_count <> 5
     OR table_count <> 5
     OR enabled_count <> 5
     OR forced_count <> 5 THEN
    RAISE EXCEPTION 'Expected all five public tables to have enabled and forced RLS';
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE r.rolbypassrls),
         count(*) FILTER (
           WHERE f.proname IN (
             'is_current_user_bookshelf_member',
             'can_current_user_access_story'
           )
         )
    INTO definer_count, bypass_owner_count, expected_definer_count
  FROM pg_proc AS f
  JOIN pg_namespace AS n ON n.oid = f.pronamespace
  JOIN pg_roles AS r ON r.oid = f.proowner
  WHERE n.nspname = 'private'
    AND f.prosecdef;

  IF definer_count <> 2
     OR expected_definer_count <> 2
     OR bypass_owner_count <> definer_count THEN
    RAISE EXCEPTION 'Expected each private SECURITY DEFINER function to be owned by a BYPASSRLS role';
  END IF;

  IF has_table_privilege('anon', 'public.bookshelves', 'SELECT')
     OR has_table_privilege('anon', 'public.bookshelf_members', 'SELECT')
     OR has_table_privilege('anon', 'public.stories', 'SELECT')
     OR has_table_privilege('anon', 'public.story_bookshelves', 'SELECT')
     OR has_table_privilege('anon', 'public.recordings', 'SELECT') THEN
    RAISE EXCEPTION 'Expected anon to have no public table SELECT grants';
  END IF;

  IF has_table_privilege('authenticated', 'public.recordings', 'SELECT') THEN
    RAISE EXCEPTION 'Expected authenticated to have no recordings SELECT grant';
  END IF;
END
$$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claim.role = 'authenticated';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookshelves) <> 2 THEN
    RAISE EXCEPTION 'Parent Bookshelf visibility mismatch';
  END IF;
  IF (SELECT count(*) FROM public.bookshelf_members) <> 1 THEN
    RAISE EXCEPTION 'Parent membership visibility mismatch';
  END IF;
  IF (SELECT count(*) FROM public.stories) <> 2 THEN
    RAISE EXCEPTION 'Parent Story visibility mismatch';
  END IF;
  IF (SELECT count(*) FROM public.story_bookshelves) <> 2 THEN
    RAISE EXCEPTION 'Parent Story link visibility mismatch';
  END IF;
END
$$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookshelves) <> 1 THEN
    RAISE EXCEPTION 'Reader must not see the Parent-only Bookshelf';
  END IF;
  IF (SELECT count(*) FROM public.bookshelf_members) <> 1 THEN
    RAISE EXCEPTION 'Reader membership visibility mismatch';
  END IF;
  IF (SELECT count(*) FROM public.stories) <> 1 THEN
    RAISE EXCEPTION 'Reader must not see the Parent-only Story';
  END IF;
  IF (SELECT count(*) FROM public.story_bookshelves) <> 1 THEN
    RAISE EXCEPTION 'Reader must not see the Parent-only Story link';
  END IF;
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

RESET ROLE;
GRANT SELECT ON public.bookshelves, public.bookshelf_members, public.stories,
  public.story_bookshelves, public.recordings TO anon;
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
SET LOCAL request.jwt.claim.role = 'anon';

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

ROLLBACK;
