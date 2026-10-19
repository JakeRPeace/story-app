\set ON_ERROR_STOP on

-- Migration 0011: synthetic owner recording, no media bytes or provider calls.
BEGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;

-- Parent ...001 owns ...010/011. Remove its ...011 membership to prove that
-- owner authorization is independent of an explicit Parent membership row.
DELETE FROM public.bookshelf_members
WHERE bookshelf_id = '00000000-0000-4000-8000-000000000011'
  AND user_id = '00000000-0000-4000-8000-000000000001';
-- Membership as a Parent on somebody else's shelf must not grant recording.
INSERT INTO public.bookshelves (id, owner_id, child_name)
VALUES ('11000000-0000-4000-8000-000000000015',
        '00000000-0000-4000-8000-000000000002', 'Synthetic other owner');
INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES ('11000000-0000-4000-8000-000000000015',
        '00000000-0000-4000-8000-000000000001', 'parent', 'active');

DO $$
BEGIN
  IF NOT has_function_privilege('authenticated',
      'private.can_current_user_record_to_bookshelf(uuid)', 'EXECUTE')
     OR has_function_privilege('anon',
      'private.can_current_user_record_to_bookshelf(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Recording helper execution must be authenticated only';
  END IF;
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$
DECLARE upload_id uuid; paths text[]; linked uuid[]; denied boolean; changed integer;
BEGIN
  IF NOT private.can_current_user_record_to_bookshelf('00000000-0000-4000-8000-000000000011')
     OR private.can_current_user_record_to_bookshelf('11000000-0000-4000-8000-000000000015') THEN
    RAISE EXCEPTION 'Recording requires ownership or active Reader membership';
  END IF;
  denied := false;
  BEGIN
    PERFORM public.begin_story_upload('11000000-0000-4000-8000-000000000015', 'synthetic-nonowner-parent');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Nonowner Parent reserved an upload'; END IF;

  upload_id := public.begin_story_upload('00000000-0000-4000-8000-000000000010', 'synthetic-parent-owner');
  PERFORM set_config('story_test.parent_upload', upload_id::text, true);
  paths := ARRAY['00000000-0000-4000-8000-000000000010/' || upload_id::text || '/0000.mp4'];
  IF NOT private.can_write_story_media(paths[1]) THEN
    RAISE EXCEPTION 'Owner cannot write its pending media';
  END IF;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('story-media', paths[1]);
  IF NOT private.can_read_story_media(paths[1]) THEN
    RAISE EXCEPTION 'Owner cannot read its pending media';
  END IF;

  denied := false;
  BEGIN
    PERFORM public.publish_story_upload_to_bookshelves(upload_id, paths,
      ARRAY['00000000-0000-4000-8000-000000000010'::uuid,
            '11000000-0000-4000-8000-000000000015'::uuid], 'Synthetic Parent Story');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied OR EXISTS (SELECT 1 FROM public.stories WHERE id = upload_id) THEN
    RAISE EXCEPTION 'Nonowner destination must reject the whole publication';
  END IF;

  linked := public.publish_story_upload_to_bookshelves(upload_id, paths,
    ARRAY['00000000-0000-4000-8000-000000000010'::uuid,
          '00000000-0000-4000-8000-000000000011'::uuid], 'Synthetic Parent Story');
  IF linked IS DISTINCT FROM ARRAY['00000000-0000-4000-8000-000000000010'::uuid,
                                   '00000000-0000-4000-8000-000000000011'::uuid]
     OR NOT EXISTS (SELECT 1 FROM public.stories WHERE id = upload_id
                    AND created_by = auth.uid() AND title = 'Synthetic Parent Story') THEN
    RAISE EXCEPTION 'Parent publication must preserve creator and link both owned shelves';
  END IF;
  IF public.publish_story_upload(upload_id, paths, 'Ignored retry title') IS DISTINCT FROM upload_id
     OR (SELECT count(*) FROM public.story_bookshelves WHERE story_id = upload_id) <> 2
     OR (SELECT title FROM public.stories WHERE id = upload_id) <> 'Synthetic Parent Story' THEN
    RAISE EXCEPTION 'Legacy Parent publish retry must remain idempotent';
  END IF;
  IF private.can_write_story_media(paths[1]) THEN
    RAISE EXCEPTION 'Publishing must freeze Parent media';
  END IF;
  -- A Parent recording as a Reader owns this Story and may edit its title.
  UPDATE public.stories SET title = 'Parent creator title edit' WHERE id = upload_id;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 OR NOT EXISTS (
    SELECT 1 FROM public.stories WHERE id = upload_id AND title = 'Parent creator title edit'
  ) THEN RAISE EXCEPTION '0011 must allow active creator title updates'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'PASS Parent owner reserves, uploads, publishes to owned shelves, retries; nonowner Parent denied'; END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE upload_id uuid := current_setting('story_test.parent_upload')::uuid;
  paths text[]; denied boolean := false;
BEGIN
  paths := ARRAY['00000000-0000-4000-8000-000000000010/' || upload_id::text || '/0000.mp4'];
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = upload_id)
     OR private.can_read_story_media(paths[1])
     OR private.can_write_story_media(paths[1]) THEN
    RAISE EXCEPTION 'An active Reader must not access another creator''s Story/media';
  END IF;
  BEGIN
    PERFORM public.publish_story_upload(upload_id, paths, 'Denied other creator retry');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A Reader must not publish another creator''s reservation'; END IF;
  IF NOT private.can_current_user_record_to_bookshelf('00000000-0000-4000-8000-000000000010') THEN
    RAISE EXCEPTION '0011 must preserve active Reader recording';
  END IF;
END $$;
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'PASS Parent recording preserves Reader visibility and reservation ownership boundaries'; END $$;

-- A different Parent may view the Story but cannot change its creator-owned title.
UPDATE public.bookshelf_members SET role = 'parent'
WHERE bookshelf_id = '00000000-0000-4000-8000-000000000010'
  AND user_id = '00000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
DO $$
DECLARE upload_id uuid := current_setting('story_test.parent_upload')::uuid;
  changed integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stories WHERE id = upload_id) THEN
    RAISE EXCEPTION 'Other Parent fixture must see the Story before testing edit denial';
  END IF;
  UPDATE public.stories SET title = 'Forbidden other Parent edit' WHERE id = upload_id;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN RAISE EXCEPTION 'Parent must not edit another creator Story'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
