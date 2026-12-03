-- Carry the Reader's Book Reading / Personal selection through the Mux path.
-- prepare_mux_story_upload stores a normalized selection on the reservation and
-- finalize_mux_story_upload (called only by the verified Mux webhook) writes it
-- onto the finished Story, matching what 0018 does for Storage-path Stories.
-- Cover URLs and notes are never accepted. Deploy this migration before a client
-- or mux-upload Function that sends the selection fields.

alter table public.story_uploads
  add column mux_story_type text
    check (mux_story_type is null or mux_story_type in ('book-reading', 'personal')),
  add column mux_book_title text
    check (mux_book_title is null or char_length(mux_book_title) <= 200),
  add column mux_author text
    check (mux_author is null or char_length(mux_author) <= 120),
  add column mux_prompt text
    check (mux_prompt is null or char_length(mux_prompt) <= 200);
-- Clients keep their 0006 grants (SELECT on their own reservation; INSERT only
-- on reader_id, bookshelf_id and submission_id). These columns are written only
-- by the SECURITY DEFINER functions below.

-- Shared normalization with the same rules as 0018's publish RPC: control
-- characters and whitespace runs collapse to one space, Book fields apply only to
-- Book Readings, the prompt only to Personal Stories, and over-long values are
-- rejected rather than truncated. It reads no tables and is only called from the
-- SECURITY DEFINER functions below, so it needs no client grant.
create function private.normalize_story_selection(
  story_type text,
  story_book_title text,
  story_author text,
  story_prompt text,
  out clean_story_type text,
  out clean_book_title text,
  out clean_author text,
  out clean_prompt text
)
language plpgsql immutable set search_path = '' as $$
begin
  clean_story_type := coalesce(nullif(pg_catalog.btrim(story_type), ''), 'personal');
  if clean_story_type not in ('book-reading', 'personal') then
    raise exception 'Story type unavailable' using errcode = '22023';
  end if;
  if clean_story_type = 'book-reading' then
    clean_book_title := nullif(pg_catalog.btrim(
      pg_catalog.regexp_replace(story_book_title, '[[:cntrl:][:space:]]+', ' ', 'g')), '');
    clean_author := nullif(pg_catalog.btrim(
      pg_catalog.regexp_replace(story_author, '[[:cntrl:][:space:]]+', ' ', 'g')), '');
  else
    clean_prompt := nullif(pg_catalog.btrim(
      pg_catalog.regexp_replace(story_prompt, '[[:cntrl:][:space:]]+', ' ', 'g')), '');
  end if;
  if pg_catalog.char_length(clean_book_title) > 200
     or pg_catalog.char_length(clean_author) > 120
     or pg_catalog.char_length(clean_prompt) > 200 then
    raise exception 'Story details are too long' using errcode = '22023';
  end if;
end;
$$;
revoke all on function private.normalize_story_selection(text, text, text, text)
  from public, anon, authenticated;
grant execute on function private.normalize_story_selection(text, text, text, text) to service_role;

-- Drop the three-argument signature so the defaults cannot create an ambiguous overload.
drop function if exists public.prepare_mux_story_upload(uuid, uuid[], text);

create function public.prepare_mux_story_upload(
  target_upload_id uuid,
  target_bookshelf_ids uuid[],
  target_story_title text default null,
  target_story_type text default null,
  target_book_title text default null,
  target_author text default null,
  target_prompt text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  reservation public.story_uploads%rowtype;
  clean_title text := nullif(pg_catalog.btrim(target_story_title), '');
  canonical_targets uuid[];
  selection record;
begin
  if auth.uid() is null then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;
  if target_bookshelf_ids is null
     or pg_catalog.cardinality(target_bookshelf_ids) < 1
     or pg_catalog.cardinality(target_bookshelf_ids) > 20
     or exists (
       select 1 from pg_catalog.unnest(target_bookshelf_ids) as requested(bookshelf_id)
       where requested.bookshelf_id is null
     ) then
    raise exception 'Choose between 1 and 20 Bookshelves' using errcode = '22023';
  end if;
  if clean_title is not null and pg_catalog.char_length(clean_title) > 60 then
    raise exception 'Story title is too long' using errcode = '22023';
  end if;
  select coalesce(
    pg_catalog.array_agg(requested.bookshelf_id order by requested.first_position),
    '{}'::uuid[]
  ) into canonical_targets
  from (
    select requested.bookshelf_id, pg_catalog.min(requested.ordinality) as first_position
    from pg_catalog.unnest(target_bookshelf_ids) with ordinality as requested(bookshelf_id, ordinality)
    group by requested.bookshelf_id
  ) as requested;

  select * into reservation from public.story_uploads
  where id = target_upload_id and reader_id = auth.uid()
  for update;
  if not found or reservation.expires_at <= pg_catalog.clock_timestamp()
     or not (reservation.bookshelf_id = any(canonical_targets))
     or exists (select 1 from public.stories s where s.id = target_upload_id)
     or exists (select 1 from public.story_deletions d where d.story_id = target_upload_id)
     or exists (
       select 1 from pg_catalog.unnest(canonical_targets) as requested(bookshelf_id)
       where not private.can_current_user_record_to_bookshelf(requested.bookshelf_id)
     ) then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;

  -- Selection metadata is validated after every authorization check, like 0018.
  select * into selection from private.normalize_story_selection(
    target_story_type, target_book_title, target_author, target_prompt);

  if reservation.mux_target_bookshelf_ids is not null
     and (reservation.mux_target_bookshelf_ids is distinct from canonical_targets
       or reservation.mux_story_title is distinct from clean_title) then
    raise exception 'Upload selection cannot change after upload setup' using errcode = '42501';
  end if;

  if reservation.mux_target_bookshelf_ids is null then
    update public.story_uploads
      set mux_target_bookshelf_ids = canonical_targets,
          mux_story_title = clean_title,
          mux_story_type = selection.clean_story_type,
          mux_book_title = selection.clean_book_title,
          mux_author = selection.clean_author,
          mux_prompt = selection.clean_prompt
    where id = target_upload_id;
  else
    -- A retry keeps the first prepared selection (like the title and Bookshelves
    -- it must match above); a different selection on retry is ignored on purpose.
    update public.story_uploads
      set mux_target_bookshelf_ids = canonical_targets,
          mux_story_title = clean_title
    where id = target_upload_id;
  end if;
end;
$$;

-- Same signature as 0013; only the Story insert changes. A reservation prepared
-- before this migration has a null mux_story_type and keeps publishing 'personal'.
create or replace function public.finalize_mux_story_upload(
  target_event_id text,
  target_upload_id text,
  target_asset_id text,
  target_playback_id text,
  target_story_id uuid
)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare
  reservation public.story_uploads%rowtype;
  existing_creator uuid;
  existing_provider text;
  requested_bookshelf_id uuid;
  linked_bookshelf_ids uuid[];
begin
  if target_event_id is null or pg_catalog.char_length(target_event_id) not between 1 and 255
     or target_upload_id is null or pg_catalog.char_length(target_upload_id) not between 1 and 255
     or target_asset_id is null or pg_catalog.char_length(target_asset_id) not between 1 and 255
     or target_playback_id is null or target_playback_id !~ '^[A-Za-z0-9_-]{1,255}$'
     or target_story_id is null then
    raise exception 'Mux finalization unavailable' using errcode = '22023';
  end if;

  insert into public.mux_webhook_events (event_id, event_type, story_id)
    values (target_event_id, 'video.asset.ready', target_story_id)
    on conflict (event_id) do nothing;

  select * into reservation from public.story_uploads
    where id = target_story_id and mux_upload_id = target_upload_id
    for update;
  if not found or reservation.mux_target_bookshelf_ids is null
     or not (reservation.bookshelf_id = any(reservation.mux_target_bookshelf_ids))
     or exists (select 1 from public.story_deletions d where d.story_id = target_story_id)
     or (reservation.expires_at <= pg_catalog.clock_timestamp()
       and not exists (select 1 from public.stories s where s.id = target_story_id))
     or (reservation.mux_asset_id is not null and reservation.mux_asset_id <> target_asset_id) then
    raise exception 'Mux finalization unavailable' using errcode = '42501';
  end if;

  if exists (
    select 1 from pg_catalog.unnest(reservation.mux_target_bookshelf_ids) as requested(bookshelf_id)
    where not exists (
      select 1 from public.bookshelves b
      where b.id = requested.bookshelf_id and b.owner_id = reservation.reader_id
    ) and not exists (
      select 1 from public.bookshelf_members m
      where m.bookshelf_id = requested.bookshelf_id
        and m.user_id = reservation.reader_id
        and m.role = 'reader'
        and m.status = 'active'
    )
  ) then
    update public.story_uploads set mux_asset_id = target_asset_id, mux_status = 'errored'
      where id = target_story_id;
    return '{}'::uuid[];
  end if;

  perform 1 from public.stories s where s.id = target_story_id for update;
  select s.created_by, s.media_provider into existing_creator, existing_provider
    from public.stories s where s.id = target_story_id;
  if found then
    if existing_creator is distinct from reservation.reader_id or existing_provider <> 'mux' then
      raise exception 'Mux finalization unavailable' using errcode = '42501';
    end if;
  else
    insert into public.stories (id, created_by, story_type, title, book_title, author, prompt, media_paths, media_provider)
      values (target_story_id, reservation.reader_id, coalesce(reservation.mux_story_type, 'personal'),
              reservation.mux_story_title, reservation.mux_book_title, reservation.mux_author,
              reservation.mux_prompt, null, 'mux');
  end if;

  for requested_bookshelf_id in
    select requested.bookshelf_id
    from pg_catalog.unnest(reservation.mux_target_bookshelf_ids) with ordinality as requested(bookshelf_id, ordinality)
    order by requested.ordinality
  loop
    insert into public.story_bookshelves (story_id, bookshelf_id)
      values (target_story_id, requested_bookshelf_id)
      on conflict (story_id, bookshelf_id) do nothing;
  end loop;

  insert into public.recordings (story_id, mux_asset_id, mux_playback_id)
    values (target_story_id, target_asset_id, target_playback_id)
    on conflict (story_id) do update
      set mux_asset_id = excluded.mux_asset_id,
          mux_playback_id = excluded.mux_playback_id
      where public.recordings.mux_asset_id is null
         or (public.recordings.mux_asset_id = excluded.mux_asset_id
           and public.recordings.mux_playback_id = excluded.mux_playback_id);
  if not found then
    raise exception 'Mux finalization unavailable' using errcode = '23505';
  end if;

  update public.story_uploads set mux_asset_id = target_asset_id, mux_status = 'ready'
    where id = target_story_id;

  select coalesce(pg_catalog.array_agg(sb.bookshelf_id order by requested.first_position), '{}'::uuid[])
    into linked_bookshelf_ids
  from (
    select requested.bookshelf_id, pg_catalog.min(requested.ordinality) as first_position
    from pg_catalog.unnest(reservation.mux_target_bookshelf_ids) with ordinality as requested(bookshelf_id, ordinality)
    group by requested.bookshelf_id
  ) as requested
  join public.story_bookshelves sb on sb.story_id = target_story_id
    and sb.bookshelf_id = requested.bookshelf_id and sb.removed_at is null;
  return linked_bookshelf_ids;
end;
$$;

-- Restate 0013's grants exactly for the replaced functions.
revoke all on function public.prepare_mux_story_upload(uuid, uuid[], text, text, text, text, text) from public, anon;
grant execute on function public.prepare_mux_story_upload(uuid, uuid[], text, text, text, text, text) to authenticated;
revoke all on function public.finalize_mux_story_upload(text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.finalize_mux_story_upload(text, text, text, text, uuid) to service_role;
