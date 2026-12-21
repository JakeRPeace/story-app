\set ON_ERROR_STOP on

-- Title edits belong only to the Reader who created the Story.
-- Parent, Reader, Bookshelf, and Story ids below come from synthetic seed.sql data.
BEGIN;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES ('00000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'other-reader-title-test@example.com', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000003', 'reader', 'active')
ON CONFLICT (bookshelf_id, user_id) DO UPDATE SET role = excluded.role, status = excluded.status;

-- Column grants must keep every Story field other than title and note read-only.
DO $$
DECLARE writable_column text;
BEGIN
  IF NOT has_column_privilege('authenticated', 'public.stories', 'title', 'UPDATE') THEN
    RAISE EXCEPTION 'Authenticated Readers need the title column update grant';
  END IF;
  SELECT column_name INTO writable_column
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'stories'
      AND column_name NOT IN ('title', 'note')
      AND has_column_privilege('authenticated', 'public.stories', column_name, 'UPDATE')
    LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Story column % must not be updatable by authenticated', writable_column;
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS only the title column is updatable'; END $$;

-- Seed Reader 000...002 owns seeded Story 000...020 on Bookshelf 000...010.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE affected bigint;
BEGIN
  UPDATE public.stories SET title = 'Synthetic Reader title update'
    WHERE id = '00000000-0000-4000-8000-000000000020';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN RAISE EXCEPTION 'The owning Reader must update the Story title'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF (SELECT title FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000020')
      IS DISTINCT FROM 'Synthetic Reader title update' THEN
    RAISE EXCEPTION 'The owning Reader title update was not saved';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS owning Reader can update the Story title'; END $$;
RESET ROLE;

-- The seeded Parent has access to this Bookshelf but RLS must hide the Story from UPDATE.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE affected bigint;
BEGIN
  UPDATE public.stories SET title = 'Synthetic Parent title attempt'
    WHERE id = '00000000-0000-4000-8000-000000000020';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'The Parent must update zero Story rows'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF (SELECT title FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000020')
      IS DISTINCT FROM 'Synthetic Reader title update' THEN
    RAISE EXCEPTION 'The Parent title attempt changed the Story';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS Parent title update affects zero rows'; END $$;
RESET ROLE;

-- A different active Reader on the same Bookshelf must also update zero rows.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000003';
DO $$
DECLARE affected bigint;
BEGIN
  UPDATE public.stories SET title = 'Synthetic Other Reader title attempt'
    WHERE id = '00000000-0000-4000-8000-000000000020';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'A different Reader must update zero Story rows'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF (SELECT title FROM public.stories WHERE id = '00000000-0000-4000-8000-000000000020')
      IS DISTINCT FROM 'Synthetic Reader title update' THEN
    RAISE EXCEPTION 'The other Reader title attempt changed the Story';
  END IF;
END $$;
DO $$ BEGIN RAISE NOTICE 'PASS other active Reader title update affects zero rows'; END $$;

RESET ROLE;
ROLLBACK;
