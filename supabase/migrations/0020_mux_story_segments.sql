-- Multi-segment Stories on Mux. A camera recording that was paused or interrupted
-- is several MP4 files; each one becomes its own Mux asset and the Story is
-- published, in one transaction, only when every segment is ready. Deploy this
-- migration (after 0018 and 0019) before any Edge Function or client that sends
-- segment fields; see supabase/README.md.
--
-- Compatibility:
--   * story_uploads.mux_segment_count is NULL for a reservation prepared before this
--     migration (or by a caller that sends no segment count). Those keep the single
--     asset path (story_uploads.mux_upload_id / mux_asset_id and one recordings row).
--   * A count of 1..20 selects the segment path: per-segment state lives in
--     story_mux_segments, and the Story is published when all segments are ready.
--   * Existing published Mux Stories keep their recordings row untouched.

alter table public.story_uploads
  add column mux_segment_count smallint
    check (mux_segment_count is null or mux_segment_count between 1 and 20);
-- Like the other mux_* columns this is written only by the SECURITY DEFINER
-- prepare function below; clients keep their 0006 grants.

-- One row per segment of a reservation. Service-only, like recordings and
-- mux_webhook_events. Rows disappear with their reservation (finish_story_deletion
-- and the expired-reservation sweep delete story_uploads), so a Story deletion or an
-- abandoned upload leaves no segment state behind once story-cleanup has removed
-- the Mux assets it lists.
create table public.story_mux_segments (
  story_id uuid not null references public.story_uploads (id) on delete cascade,
  segment_index smallint not null check (segment_index between 0 and 19),
  mux_upload_id text not null unique check (char_length(mux_upload_id) between 1 and 255),
  mux_asset_id text check (mux_asset_id is null or char_length(mux_asset_id) between 1 and 255),
  mux_playback_id text check (mux_playback_id is null or mux_playback_id ~ '^[A-Za-z0-9_-]{1,255}$'),
  status text not null default 'waiting' check (status in ('waiting', 'ready', 'errored')),
  duration_seconds double precision check (duration_seconds is null or (duration_seconds > 0 and duration_seconds <= 1800)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (story_id, segment_index),
  check (status <> 'ready' or (mux_asset_id is not null and mux_playback_id is not null and duration_seconds is not null))
);
create unique index story_mux_segments_asset_id_unique
  on public.story_mux_segments (mux_asset_id) where mux_asset_id is not null;
alter table public.story_mux_segments enable row level security;
alter table public.story_mux_segments force row level security;
revoke all on public.story_mux_segments from public, anon, authenticated;
-- The Edge Functions bind uploads and read segments with the service role; ready
-- state and playback ids are written only by the SECURITY DEFINER finalize function.
grant select, insert on public.story_mux_segments to service_role;
grant update (mux_upload_id, mux_asset_id, mux_playback_id, status, duration_seconds, updated_at)
  on public.story_mux_segments to service_role;

-- Drop the 0019 signature so the new defaulted argument cannot create an ambiguous overload.
drop function if exists public.prepare_mux_story_upload(uuid, uuid[], text, text, text, text, text);

create function public.prepare_mux_story_upload(
  target_upload_id uuid,
  target_bookshelf_ids uuid[],
  target_story_title text default null,
  target_story_type text default null,
  target_book_title text default null,
  target_author text default null,
  target_prompt text default null,
  -- NULL keeps the single-asset path. 1..20 selects the segment path and is fixed
  -- on first prepare, like the title and Bookshelves.
  target_segment_count integer default null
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

  -- Selection metadata is validated after every authorization check, like 0018/0019.
  select * into selection from private.normalize_story_selection(
    target_story_type, target_book_title, target_author, target_prompt);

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
          mux_story_type = selection.clean_story_type,
          mux_book_title = selection.clean_book_title,
          mux_author = selection.clean_author,
          mux_prompt = selection.clean_prompt,
          mux_segment_count = target_segment_count::smallint
    where id = target_upload_id;
  else
    -- A retry keeps the first prepared selection; a different selection on retry is
    -- ignored on purpose (same as 0019). Title, Bookshelves and segment count were
    -- checked above and cannot differ.
    update public.story_uploads
      set mux_target_bookshelf_ids = canonical_targets,
          mux_story_title = clean_title
    where id = target_upload_id;
  end if;
end;
$$;

-- The webhook calls these with the Mux asset facts. target_segment_index is NULL for
-- a single-asset (pre-0020 or count-less) reservation and 0..19 for a segment.
drop function if exists public.finalize_mux_story_upload(text, text, text, text, uuid);

create function public.finalize_mux_story_upload(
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
    -- Single-asset reservation: bound to one upload on the reservation itself.
    if (target_segment_index is not null and target_segment_index <> 0)
       or reservation.mux_upload_id is distinct from target_upload_id
       or (reservation.mux_asset_id is not null and reservation.mux_asset_id <> target_asset_id) then
      raise exception 'Mux finalization unavailable' using errcode = '42501';
    end if;
  else
    -- Segment reservation: the event must name a bound segment of this reservation.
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
    -- A late ready event for a segment that already failed changes nothing.
    if segment_row.status = 'errored' then
      return '{}'::uuid[];
    end if;

    -- One asset over the cap cannot be stored as ready; fail the whole upload.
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

    -- Publish only when every segment is ready, and never past the 30 minute cap on
    -- the sum of segment durations. An already published Story is left alone.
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
      -- A one-segment Story also gets the classic recordings row, so playback and
      -- cleanup treat it like any single-asset Story.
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

drop function if exists public.fail_mux_story_upload(text, text, text, uuid);

create function public.fail_mux_story_upload(
  target_event_id text,
  target_upload_id text,
  target_asset_id text,
  target_story_id uuid,
  target_segment_index integer default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if target_event_id is null or pg_catalog.char_length(target_event_id) not between 1 and 255
     or target_upload_id is null or pg_catalog.char_length(target_upload_id) not between 1 and 255
     or target_story_id is null
     or (target_segment_index is not null and (target_segment_index < 0 or target_segment_index > 19)) then
    raise exception 'Mux finalization unavailable' using errcode = '22023';
  end if;
  insert into public.mux_webhook_events (event_id, event_type, story_id)
    values (target_event_id, 'video.asset.errored', target_story_id)
    on conflict (event_id) do nothing;

  if target_segment_index is null then
    update public.story_uploads set
      mux_asset_id = coalesce(mux_asset_id, target_asset_id),
      mux_status = 'errored'
    where id = target_story_id and mux_upload_id = target_upload_id
      and not exists (select 1 from public.stories s where s.id = target_story_id);
  else
    -- Serialize with finalize on the reservation lock, then fail the whole upload:
    -- one errored segment means the Story cannot be published as recorded.
    perform 1 from public.story_uploads u where u.id = target_story_id for update;
    update public.story_mux_segments set
      status = 'errored',
      mux_asset_id = coalesce(mux_asset_id, target_asset_id),
      updated_at = pg_catalog.now()
    where story_id = target_story_id and segment_index = target_segment_index
      and mux_upload_id = target_upload_id and status <> 'ready'
      and not exists (select 1 from public.stories s where s.id = target_story_id);
    if found then
      update public.story_uploads set mux_status = 'errored' where id = target_story_id;
    end if;
  end if;
end;
$$;

-- Restate the grants of the functions replaced above.
revoke all on function public.prepare_mux_story_upload(uuid, uuid[], text, text, text, text, text, integer)
  from public, anon;
grant execute on function public.prepare_mux_story_upload(uuid, uuid[], text, text, text, text, text, integer)
  to authenticated;
revoke all on function public.finalize_mux_story_upload(text, text, text, text, uuid, integer, double precision),
  public.fail_mux_story_upload(text, text, text, uuid, integer) from public, anon, authenticated;
grant execute on function public.finalize_mux_story_upload(text, text, text, text, uuid, integer, double precision),
  public.fail_mux_story_upload(text, text, text, uuid, integer) to service_role;
