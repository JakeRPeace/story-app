\set ON_ERROR_STOP on

-- Migration 0027: synced listener notes across Storage and Mux paths, plus
-- owner-only post-publish UPDATE (note). Synthetic accounts and text only.
BEGIN;

DO $$
DECLARE
  prep_sig constant text := 'public.prepare_mux_story_upload(uuid,uuid[],text,text,text,text,text,integer,text)';
  norm_sig constant text := 'private.normalize_story_note(text)';
BEGIN
  IF to_regprocedure('public.prepare_mux_story_upload(uuid,uuid[],text,text,text,text,text,integer)') IS NOT NULL
     OR to_regprocedure(prep_sig) IS NULL
     OR NOT has_function_privilege('authenticated', prep_sig, 'EXECUTE')
     OR has_function_privilege('anon', prep_sig, 'EXECUTE')
     OR has_function_privilege('public', prep_sig, 'EXECUTE') THEN
    RAISE EXCEPTION '0027 must replace prepare_mux_story_upload with the 9-arg authenticated-only signature';
  END IF;
  IF has_function_privilege('authenticated', norm_sig, 'EXECUTE')
     OR has_function_privilege('anon', norm_sig, 'EXECUTE') THEN
    RAISE EXCEPTION 'private.normalize_story_note must not be callable by clients';
  END IF;
  IF has_column_privilege('authenticated', 'public.stories', 'note', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.stories', 'note', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.story_uploads', 'mux_story_note', 'UPDATE') THEN
    RAISE EXCEPTION 'stories.note must allow authenticated UPDATE only; mux_story_note must remain locked';
  END IF;
END $$;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-000000000901', 'parent-notes@example.com'),
  ('00000000-0000-4000-8000-000000000902', 'reader-notes@example.com');
INSERT INTO public.bookshelves (id, owner_id, child_name) VALUES
  ('00000000-0000-4000-8000-000000000910', '00000000-0000-4000-8000-000000000901', 'Synthetic Child');
INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-000000000910', '00000000-0000-4000-8000-000000000902', 'reader', 'active');

DO $$
DECLARE
  shelf constant uuid := '00000000-0000-4000-8000-000000000910';
  reader_id constant uuid := '00000000-0000-4000-8000-000000000902';
  parent_id constant uuid := '00000000-0000-4000-8000-000000000901';
  mux_story_id uuid;
  storage_story_id uuid;
  obj_path text;
  updated_rows integer;
  rejected boolean;
BEGIN
  -- 1. Storage path persists sanitized note and keeps first note on retry.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', reader_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', reader_id::text, true);
  SET LOCAL ROLE authenticated;

  storage_story_id := public.begin_story_upload(shelf, 'synthetic-note-storage-1');
  obj_path := shelf::text || '/' || storage_story_id::text || '/0000.mp4';
  RESET ROLE;
  INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('story-media', obj_path, reader_id::text);

  PERFORM set_config('request.jwt.claims', json_build_object('sub', reader_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', reader_id::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.publish_story_upload_to_bookshelves(
    storage_story_id, ARRAY[obj_path], ARRAY[shelf], 'Synthetic Storage Title',
    E'  Line one\r\nLine two' || U&'\200b' || '  '
  );
  PERFORM public.publish_story_upload_to_bookshelves(
    storage_story_id, ARRAY[obj_path], ARRAY[shelf], 'Synthetic Storage Title', 'Ignored retry note'
  );

  -- 2. Mux path stores sanitized note on prepare and copies it on finalize.
  mux_story_id := public.begin_story_upload(shelf, 'synthetic-note-mux-1');
  PERFORM public.prepare_mux_story_upload(
    mux_story_id, ARRAY[shelf], 'Synthetic Mux Title', 'personal', NULL, NULL, 'Prompt', NULL,
    E'  Hello from Reader\r\nWith love  '
  );
  rejected := false;
  BEGIN
    PERFORM public.prepare_mux_story_upload(
      public.begin_story_upload(shelf, 'synthetic-note-long'), ARRAY[shelf], NULL, NULL, NULL, NULL, NULL, NULL,
      repeat('a', 281)
    );
  EXCEPTION WHEN invalid_parameter_value THEN
    rejected := true;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'Notes over 280 characters must be rejected';
  END IF;

  RESET ROLE;
  UPDATE public.story_uploads SET mux_upload_id = 'up-note-1', mux_status = 'waiting' WHERE id = mux_story_id;
  PERFORM public.finalize_mux_story_upload('evt-note-1', 'up-note-1', 'asset-note-1', 'play-note-1', mux_story_id);

  IF (SELECT note FROM public.stories WHERE id = storage_story_id) IS DISTINCT FROM E'Line one\nLine two' THEN
    RAISE EXCEPTION 'Storage story note was not sanitized and persisted';
  END IF;
  IF (SELECT note FROM public.stories WHERE id = mux_story_id) IS DISTINCT FROM E'Hello from Reader\nWith love' THEN
    RAISE EXCEPTION 'Mux story note was not copied onto public.stories';
  END IF;

  -- 3. Owning Reader can update their own note; Parent cannot update another Reader's note.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', reader_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', reader_id::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.stories SET note = 'Updated by Reader' WHERE id = mux_story_id;
  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  IF updated_rows <> 1 THEN
    RAISE EXCEPTION 'Owning active Reader must be able to update their own note';
  END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', parent_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', parent_id::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.stories SET note = 'Parent override' WHERE id = mux_story_id;
  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  IF updated_rows <> 0 THEN
    RAISE EXCEPTION 'Parent must not update another Reader''s note';
  END IF;

  -- 4. Removed Reader cannot update their note.
  RESET ROLE;
  UPDATE public.bookshelf_members SET status = 'removed' WHERE bookshelf_id = shelf AND user_id = reader_id;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', reader_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', reader_id::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.stories SET note = 'After removal' WHERE id = mux_story_id;
  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  IF updated_rows <> 0 THEN
    RAISE EXCEPTION 'Removed Reader must not update their note';
  END IF;

  RESET ROLE;
  IF (SELECT note FROM public.stories WHERE id = mux_story_id) IS DISTINCT FROM 'Updated by Reader' THEN
    RAISE EXCEPTION 'Final note must stay at the last authorized edit';
  END IF;
END $$;

ROLLBACK;
