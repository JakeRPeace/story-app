-- Sync optional Reader-authored listener notes to hosted Stories across both
-- Storage and Mux paths, and allow the owning active Reader (or a Parent who
-- recorded the Story) to edit their own note post-publish. Notes stay out of
-- Mux metadata/passthrough, logs, and recovery backups.

alter table public.stories
  add column if not exists note text
    check (note is null or char_length(note) <= 280);

alter table public.story_uploads
  add column if not exists mux_story_note text
    check (mux_story_note is null or char_length(mux_story_note) <= 280);

-- Direct INSERT on public.stories remains revoked. UPDATE (note) reuses the
-- existing "owning Readers can update Story titles" RLS policy (updated in
-- 0011_parent_story_recording.sql), which restricts updates to created_by =
-- auth.uid() while the caller can still record to an active Bookshelf link.
grant update (note) on table public.stories to authenticated;

-- Normalize listener notes matching sanitizeStoryNote() in the app: convert CR/CRLF
-- to LF, drop control chars (except LF), bidi overrides, and zero-width marks,
-- trim surrounding whitespace, and reject values over 280 characters.
create or replace function private.normalize_story_note(raw_note text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  clean_note text;
begin
  if raw_note is null then
    return null;
  end if;
  clean_note := nullif(
    pg_catalog.btrim(
      pg_catalog.regexp_replace(
        pg_catalog.regexp_replace(raw_note, E'\r\n?', E'\n', 'g'),
        U&'[\0001-\0009\000b-\001f\007f-\009f\061c\180e\200b-\200f\202a-\202e\2060-\2064\2066-\2069\feff]+',
        '',
        'g'
      )
    ),
    ''
  );
  if clean_note is not null and pg_catalog.char_length(clean_note) > 280 then
    raise exception 'Story note is too long' using errcode = '22023';
  end if;
  return clean_note;
end;
$$;
revoke all on function private.normalize_story_note(text) from public, anon, authenticated;
grant execute on function private.normalize_story_note(text) to service_role;

-- Update Storage-path publish RPC (same 9-arg signature as 0018).
create or replace function public.publish_story_upload_to_bookshelves(
  target_upload_id uuid,
  target_media_paths text[],
  target_bookshelf_ids uuid[],
  story_title text default null,
  story_note text default null,
  story_type text default 'personal',
  story_book_title text default null,
  story_author text default null,
  story_prompt text default null
)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare
  reserved_bookshelf_id uuid;
  existing_story_creator uuid;
  requested_bookshelf_id uuid;
  linked_bookshelf_ids uuid[];
  clean_story_type text := coalesce(nullif(pg_catalog.btrim(story_type), ''), 'personal');
  clean_book_title text;
  clean_author text;
  clean_prompt text;
  clean_note text;
begin
  if auth.uid() is null then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;

  reserved_bookshelf_id := private.lock_story_upload_reservation(target_upload_id);
  if reserved_bookshelf_id is null then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;
  if not coalesce(pg_catalog.cardinality(target_media_paths) between 1 and 20, false) then
    raise exception 'Story must have between 1 and 20 segments' using errcode = '23514';
  end if;

  perform 1 from public.stories s where s.id = target_upload_id for update;
  if exists (select 1 from public.story_deletions d where d.story_id = target_upload_id) then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;
  if not private.can_publish_story_upload(target_upload_id, target_media_paths) then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;

  if target_bookshelf_ids is null
     or pg_catalog.cardinality(target_bookshelf_ids) < 1
     or pg_catalog.cardinality(target_bookshelf_ids) > 20 then
    raise exception 'Choose between 1 and 20 Bookshelves' using errcode = '22023';
  end if;
  if exists (
       select 1
       from pg_catalog.unnest(target_bookshelf_ids) as requested(bookshelf_id)
       where requested.bookshelf_id is null
     ) then
    raise exception 'Bookshelf ids cannot be null' using errcode = '22023';
  end if;
  if not (reserved_bookshelf_id = any(target_bookshelf_ids))
     or exists (
       select 1
       from pg_catalog.unnest(target_bookshelf_ids) as requested(bookshelf_id)
       where not private.can_current_user_record_to_bookshelf(requested.bookshelf_id)
     ) then
    raise exception 'Bookshelf unavailable' using errcode = '42501';
  end if;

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
  clean_note := private.normalize_story_note(story_note);

  select s.created_by into existing_story_creator
    from public.stories s where s.id = target_upload_id;
  if found then
    if existing_story_creator is distinct from auth.uid()
       or exists (
         select 1
         from (
           select requested.bookshelf_id
           from pg_catalog.unnest(target_bookshelf_ids) as requested(bookshelf_id)
           group by requested.bookshelf_id
         ) as requested
         where not exists (
           select 1 from public.story_bookshelves sb
           where sb.story_id = target_upload_id
             and sb.bookshelf_id = requested.bookshelf_id
         )
       ) then
      raise exception 'Story unavailable' using errcode = '42501';
    end if;
  else
    insert into public.stories (id, created_by, story_type, title, note, book_title, author, prompt, media_paths)
      values (target_upload_id, auth.uid(), clean_story_type, story_title, clean_note,
              clean_book_title, clean_author, clean_prompt, target_media_paths);

    for requested_bookshelf_id in
      select targets.bookshelf_id
      from (
        select requested.bookshelf_id, pg_catalog.min(requested.ordinality) as first_position
        from pg_catalog.unnest(target_bookshelf_ids) with ordinality as requested(bookshelf_id, ordinality)
        group by requested.bookshelf_id
      ) as targets
      order by targets.first_position
    loop
      insert into public.story_bookshelves (story_id, bookshelf_id)
        values (target_upload_id, requested_bookshelf_id)
        on conflict (story_id, bookshelf_id) do nothing;
    end loop;
  end if;

  select coalesce(
      pg_catalog.array_agg(requested.bookshelf_id order by requested.first_position),
      '{}'::uuid[]
    ) into linked_bookshelf_ids
  from (
    select requested.bookshelf_id, pg_catalog.min(requested.ordinality) as first_position
    from pg_catalog.unnest(target_bookshelf_ids) with ordinality as requested(bookshelf_id, ordinality)
    group by requested.bookshelf_id
  ) as requested
  join public.story_bookshelves sb
    on sb.story_id = target_upload_id
   and sb.bookshelf_id = requested.bookshelf_id
   and sb.removed_at is null;

  return linked_bookshelf_ids;
end;
$$;

revoke all on function public.publish_story_upload_to_bookshelves(uuid, text[], uuid[], text, text, text, text, text, text) from public, anon;
grant execute on function public.publish_story_upload_to_bookshelves(uuid, text[], uuid[], text, text, text, text, text, text) to authenticated;

-- Drop the 0020 8-arg signature so the new defaulted argument cannot create an ambiguous overload.
drop function if exists public.prepare_mux_story_upload(uuid, uuid[], text, text, text, text, text, integer);

create function public.prepare_mux_story_upload(
  target_upload_id uuid,
  target_bookshelf_ids uuid[],
  target_story_title text default null,
  target_story_type text default null,
  target_book_title text default null,
  target_author text default null,
  target_prompt text default null,
  target_segment_count integer default null,
  target_story_note text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  reservation public.story_uploads%rowtype;
  clean_title text := nullif(pg_catalog.btrim(target_story_title), '');
  clean_note text;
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
  if target_segment_count is not null and (target_segment_count < 1 or target_segment_count > 20) then
    raise exception 'Choose between 1 and 20 segments' using errcode = '22023';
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

  select * into selection from private.normalize_story_selection(
    target_story_type, target_book_title, target_author, target_prompt);
  clean_note := private.normalize_story_note(target_story_note);

  if reservation.mux_target_bookshelf_ids is not null
     and (reservation.mux_target_bookshelf_ids is distinct from canonical_targets
       or reservation.mux_story_title is distinct from clean_title
       or reservation.mux_segment_count is distinct from target_segment_count::smallint) then
    raise exception 'Upload selection cannot change after upload setup' using errcode = '42501';
  end if;

  if reservation.mux_target_bookshelf_ids is null then
    update public.story_uploads
      set mux_target_bookshelf_ids = canonical_targets,
          mux_story_title = clean_title,
          mux_story_note = clean_note,
          mux_story_type = selection.clean_story_type,
          mux_book_title = selection.clean_book_title,
          mux_author = selection.clean_author,
          mux_prompt = selection.clean_prompt,
          mux_segment_count = target_segment_count::smallint
    where id = target_upload_id;
  else
    -- Retries keep the first prepared selection and note; title, Bookshelves,
    -- and segment count were checked above and cannot differ.
    update public.story_uploads
      set mux_target_bookshelf_ids = canonical_targets,
          mux_story_title = clean_title
    where id = target_upload_id;
  end if;
end;
$$;

revoke all on function public.prepare_mux_story_upload(uuid, uuid[], text, text, text, text, text, integer, text)
  from public, anon;
grant execute on function public.prepare_mux_story_upload(uuid, uuid[], text, text, text, text, text, integer, text)
  to authenticated;

-- Update Mux finalization RPC (same 7-arg signature as 0020) to copy mux_story_note onto public.stories.
create or replace function public.finalize_mux_story_upload(
  target_event_id text,
  target_upload_id text,
  target_asset_id text,
  target_playback_id text,
  target_story_id uuid,
  target_segment_index integer default null,
  target_duration_seconds double precision default null
)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare
  reservation public.story_uploads%rowtype;
  segment_row public.story_mux_segments%rowtype;
  existing_creator uuid;
  existing_provider text;
  requested_bookshelf_id uuid;
  linked_bookshelf_ids uuid[];
  ready_segments integer;
  total_duration double precision;
  record_asset_id text := target_asset_id;
  record_playback_id text := target_playback_id;
begin
  if target_event_id is null or pg_catalog.char_length(target_event_id) not between 1 and 255
     or target_upload_id is null or pg_catalog.char_length(target_upload_id) not between 1 and 255
     or target_asset_id is null or pg_catalog.char_length(target_asset_id) not between 1 and 255
     or target_playback_id is null or target_playback_id !~ '^[A-Za-z0-9_-]{1,255}$'
     or target_story_id is null
     or (target_segment_index is not null and (target_segment_index < 0 or target_segment_index > 19))
     or (target_segment_index is not null and (target_duration_seconds is null
       or not (target_duration_seconds > 0 and target_duration_seconds < 1000000000))) then
    raise exception 'Mux finalization unavailable' using errcode = '22023';
  end if;

  insert into public.mux_webhook_events (event_id, event_type, story_id)
    values (target_event_id, 'video.asset.ready', target_story_id)
    on conflict (event_id) do nothing;

  select * into reservation from public.story_uploads
    where id = target_story_id
    for update;
  if not found or reservation.mux_target_bookshelf_ids is null
     or not (reservation.bookshelf_id = any(reservation.mux_target_bookshelf_ids))
     or exists (select 1 from public.story_deletions d where d.story_id = target_story_id)
     or (reservation.expires_at <= pg_catalog.clock_timestamp()
       and not exists (select 1 from public.stories s where s.id = target_story_id)) then
    raise exception 'Mux finalization unavailable' using errcode = '42501';
  end if;

  if reservation.mux_segment_count is null then
    if (target_segment_index is not null and target_segment_index <> 0)
       or reservation.mux_upload_id is distinct from target_upload_id
       or (reservation.mux_asset_id is not null and reservation.mux_asset_id <> target_asset_id) then
      raise exception 'Mux finalization unavailable' using errcode = '42501';
    end if;
  else
    if target_segment_index is null or target_segment_index >= reservation.mux_segment_count then
      raise exception 'Mux finalization unavailable' using errcode = '42501';
    end if;
    select * into segment_row from public.story_mux_segments s
      where s.story_id = target_story_id and s.segment_index = target_segment_index
      for update;
    if not found or segment_row.mux_upload_id <> target_upload_id
       or (segment_row.mux_asset_id is not null and segment_row.mux_asset_id <> target_asset_id)
       or (segment_row.mux_playback_id is not null and segment_row.mux_playback_id <> target_playback_id) then
      raise exception 'Mux finalization unavailable' using errcode = '42501';
    end if;
    if segment_row.status = 'errored' then
      return '{}'::uuid[];
    end if;

    if target_duration_seconds > 1800 and segment_row.status <> 'ready' then
      update public.story_mux_segments
        set status = 'errored', mux_asset_id = coalesce(mux_asset_id, target_asset_id),
            updated_at = pg_catalog.now()
      where story_id = target_story_id and segment_index = target_segment_index;
      update public.story_uploads set mux_status = 'errored' where id = target_story_id;
      return '{}'::uuid[];
    end if;

    update public.story_mux_segments
      set mux_asset_id = target_asset_id,
          mux_playback_id = target_playback_id,
          status = 'ready',
          duration_seconds = target_duration_seconds,
          updated_at = pg_catalog.now()
    where story_id = target_story_id and segment_index = target_segment_index;

    if not exists (select 1 from public.stories s where s.id = target_story_id) then
      select pg_catalog.count(*) filter (where s.status = 'ready'),
             coalesce(pg_catalog.sum(s.duration_seconds) filter (where s.status = 'ready'), 0)
        into ready_segments, total_duration
      from public.story_mux_segments s
      where s.story_id = target_story_id;
      if total_duration > 1800 then
        update public.story_uploads set mux_status = 'errored' where id = target_story_id;
        return '{}'::uuid[];
      end if;
      if ready_segments < reservation.mux_segment_count then
        update public.story_uploads set mux_status = 'processing'
          where id = target_story_id and mux_status in ('waiting', 'processing');
        return '{}'::uuid[];
      end if;
    end if;

    if reservation.mux_segment_count = 1 then
      select s.mux_asset_id, s.mux_playback_id into record_asset_id, record_playback_id
        from public.story_mux_segments s
        where s.story_id = target_story_id and s.segment_index = 0;
    end if;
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
    if reservation.mux_segment_count is null then
      update public.story_uploads set mux_asset_id = target_asset_id, mux_status = 'errored'
        where id = target_story_id;
    else
      update public.story_uploads set mux_status = 'errored' where id = target_story_id;
    end if;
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
    insert into public.stories (id, created_by, story_type, title, note, book_title, author, prompt, media_paths, media_provider)
      values (target_story_id, reservation.reader_id, coalesce(reservation.mux_story_type, 'personal'),
              reservation.mux_story_title, reservation.mux_story_note, reservation.mux_book_title,
              reservation.mux_author, reservation.mux_prompt, null, 'mux');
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

  if reservation.mux_segment_count is null or reservation.mux_segment_count = 1 then
    insert into public.recordings (story_id, mux_asset_id, mux_playback_id)
      values (target_story_id, record_asset_id, record_playback_id)
      on conflict (story_id) do update
        set mux_asset_id = excluded.mux_asset_id,
            mux_playback_id = excluded.mux_playback_id
        where public.recordings.mux_asset_id is null
           or (public.recordings.mux_asset_id = excluded.mux_asset_id
             and public.recordings.mux_playback_id = excluded.mux_playback_id);
    if not found then
      raise exception 'Mux finalization unavailable' using errcode = '23505';
    end if;
  end if;

  if reservation.mux_segment_count is null then
    update public.story_uploads set mux_asset_id = target_asset_id, mux_status = 'ready'
      where id = target_story_id;
  else
    update public.story_uploads set mux_status = 'ready' where id = target_story_id;
  end if;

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

revoke all on function public.finalize_mux_story_upload(text, text, text, text, uuid, integer, double precision)
  from public, anon, authenticated;
grant execute on function public.finalize_mux_story_upload(text, text, text, text, uuid, integer, double precision)
  to service_role;
