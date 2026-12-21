\set ON_ERROR_STOP on

DO $$
DECLARE
  -- Migration 0018 replaces the picker RPC with a wider signature. This suite
  -- runs right after 0010 and again after every later migration.
  picker_signature text := CASE
    WHEN pg_catalog.to_regprocedure(
      'public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text,text,text,text,text)') IS NOT NULL
      THEN 'public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text,text,text,text,text)'
    ELSE 'public.publish_story_upload_to_bookshelves(uuid,text[],uuid[],text,text)'
  END;
BEGIN
  IF pg_catalog.has_table_privilege('authenticated', 'public.stories', 'INSERT')
     OR pg_catalog.has_column_privilege('authenticated', 'public.stories', 'id', 'INSERT')
     OR pg_catalog.has_column_privilege('authenticated', 'public.stories', 'created_by', 'INSERT')
     OR pg_catalog.has_column_privilege('authenticated', 'public.stories', 'story_type', 'INSERT')
     OR pg_catalog.has_column_privilege('authenticated', 'public.stories', 'title', 'INSERT')
     OR pg_catalog.has_column_privilege('authenticated', 'public.stories', 'media_paths', 'INSERT') THEN
    RAISE EXCEPTION 'Migration 0010 must remove table and column Story INSERT privileges';
  END IF;

  -- Check every extant column, not only the original 0010 grant list.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = 'stories'
      AND (pg_catalog.has_column_privilege('authenticated', 'public.stories', c.column_name, 'INSERT')
        OR pg_catalog.has_column_privilege('anon', 'public.stories', c.column_name, 'INSERT'))
  ) OR pg_catalog.has_table_privilege('anon', 'public.stories', 'INSERT') THEN
    RAISE EXCEPTION 'Migration 0010 must deny all client Story INSERT privileges';
  END IF;

  IF NOT pg_catalog.has_function_privilege('authenticated',
      picker_signature, 'EXECUTE')
     OR NOT pg_catalog.has_function_privilege('authenticated',
      'public.publish_story_upload(uuid,text[],text,text)', 'EXECUTE')
     OR pg_catalog.has_function_privilege('anon',
      picker_signature, 'EXECUTE')
     OR pg_catalog.has_function_privilege('anon',
      'public.publish_story_upload(uuid,text[],text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Publish RPCs must allow authenticated execution and deny anon execution';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies AS p
    WHERE p.schemaname = 'public' AND p.tablename = 'stories'
      AND p.cmd IN ('INSERT', 'ALL')
  ) THEN
    RAISE EXCEPTION 'Migration 0010 must remove every Story INSERT policy';
  END IF;

  -- Migration 0027 re-adds public.stories.note as synced UPDATE-only text.
  IF pg_catalog.to_regprocedure('private.normalize_story_note(text)') IS NULL THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'stories' AND column_name = 'note'
    ) THEN
      RAISE EXCEPTION 'Migration 0010 must remove public.stories.note';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'stories' AND column_name = 'note'
    ) THEN
      RAISE EXCEPTION 'Migration 0027 must restore public.stories.note';
    END IF;
    IF NOT pg_catalog.has_column_privilege('authenticated', 'public.stories', 'note', 'UPDATE')
       OR pg_catalog.has_column_privilege('anon', 'public.stories', 'note', 'SELECT')
       OR pg_catalog.has_column_privilege('anon', 'public.stories', 'note', 'UPDATE') THEN
      RAISE EXCEPTION 'Migration 0027 must keep public.stories.note UPDATE-only for authenticated and denied to anon';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'publish_story_upload_to_bookshelves'
      AND pg_catalog.pg_get_function_identity_arguments(p.oid) IN (
        'target_upload_id uuid, target_media_paths text[], target_bookshelf_ids uuid[], story_title text, story_note text',
        'target_upload_id uuid, target_media_paths text[], target_bookshelf_ids uuid[], story_title text, story_note text, story_type text, story_book_title text, story_author text, story_prompt text')
      AND pg_catalog.pg_get_function_result(p.oid) = 'uuid[]'
      AND p.prosecdef
      AND p.proconfig @> ARRAY['search_path=""']
  ) THEN
    RAISE EXCEPTION 'Migration 0010 must retain the SECURITY DEFINER Bookshelf picker RPC returning uuid[]';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'publish_story_upload'
      AND pg_catalog.pg_get_function_identity_arguments(p.oid) =
        'target_upload_id uuid, target_media_paths text[], story_title text, story_note text'
      AND pg_catalog.pg_get_function_result(p.oid) = 'uuid'
      AND p.prosecdef
      AND p.proconfig @> ARRAY['search_path=""']
  ) THEN
    RAISE EXCEPTION 'Migration 0010 must retain the SECURITY DEFINER legacy publish RPC returning uuid';
  END IF;
END
$$;

DO $$ BEGIN RAISE NOTICE 'PASS migration-0010-idempotent: Story insert lockdown, local notes, and publish RPCs'; END $$;
