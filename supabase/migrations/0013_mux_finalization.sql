-- Mux remains a synthetic preview path and stays disabled unless both client
-- and Edge Function switches are enabled. Only webhook verification can move a
-- reservation to ready and publish its Story.

alter table public.stories
  add column media_provider text not null default 'storage'
    check (media_provider in ('storage', 'mux'));

alter table public.story_uploads
  add column mux_status text not null default 'waiting'
    check (mux_status in ('waiting', 'processing', 'ready', 'errored')),
  add column mux_target_bookshelf_ids uuid[],
  add column mux_story_title text
    check (mux_story_title is null or char_length(mux_story_title) <= 60);
grant update (mux_status) on public.story_uploads to service_role;

alter table public.recordings
  add column mux_playback_id text;
create unique index recordings_mux_asset_id_unique
  on public.recordings (mux_asset_id) where mux_asset_id is not null;
create unique index recordings_mux_playback_id_unique
  on public.recordings (mux_playback_id) where mux_playback_id is not null;
grant select, insert, update on public.recordings to service_role;

create table public.mux_webhook_events (
  event_id text primary key check (char_length(event_id) between 1 and 255),
  event_type text not null check (event_type in ('video.asset.ready', 'video.asset.errored')),
  story_id uuid,
  processed_at timestamptz not null default now()
);
alter table public.mux_webhook_events enable row level security;
alter table public.mux_webhook_events force row level security;
revoke all on public.mux_webhook_events from public, anon, authenticated;
grant select, insert on public.mux_webhook_events to service_role;

create or replace function public.prepare_mux_story_upload(
  target_upload_id uuid,
  target_bookshelf_ids uuid[],
  target_story_title text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  reservation public.story_uploads%rowtype;
  clean_title text := nullif(pg_catalog.btrim(target_story_title), '');
  canonical_targets uuid[];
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

  if reservation.mux_target_bookshelf_ids is not null
     and (reservation.mux_target_bookshelf_ids is distinct from canonical_targets
       or reservation.mux_story_title is distinct from clean_title) then
    raise exception 'Upload selection cannot change after upload setup' using errcode = '42501';
  end if;

  update public.story_uploads
    set mux_target_bookshelf_ids = canonical_targets,
        mux_story_title = clean_title
  where id = target_upload_id;
end;
$$;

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
    insert into public.stories (id, created_by, story_type, title, media_paths, media_provider)
      values (target_story_id, reservation.reader_id, 'personal', reservation.mux_story_title, null, 'mux');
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

create or replace function public.fail_mux_story_upload(
  target_event_id text,
  target_upload_id text,
  target_asset_id text,
  target_story_id uuid
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if target_event_id is null or pg_catalog.char_length(target_event_id) not between 1 and 255
     or target_upload_id is null or pg_catalog.char_length(target_upload_id) not between 1 and 255
     or target_story_id is null then
    raise exception 'Mux finalization unavailable' using errcode = '22023';
  end if;
  insert into public.mux_webhook_events (event_id, event_type, story_id)
    values (target_event_id, 'video.asset.errored', target_story_id)
    on conflict (event_id) do nothing;
  update public.story_uploads set
    mux_asset_id = coalesce(mux_asset_id, target_asset_id),
    mux_status = 'errored'
  where id = target_story_id and mux_upload_id = target_upload_id
    and not exists (select 1 from public.stories s where s.id = target_story_id);
end;
$$;

revoke all on function public.prepare_mux_story_upload(uuid, uuid[], text) from public, anon;
grant execute on function public.prepare_mux_story_upload(uuid, uuid[], text) to authenticated;
revoke all on function public.finalize_mux_story_upload(text, text, text, text, uuid),
  public.fail_mux_story_upload(text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.finalize_mux_story_upload(text, text, text, text, uuid),
  public.fail_mux_story_upload(text, text, text, uuid) to service_role;
