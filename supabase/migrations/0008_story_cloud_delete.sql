-- Tombstones have no Story FK so they survive metadata deletion. User deletions
-- become eligible for provider cleanup after the 30-day undo window.
alter table public.story_bookshelves add column removed_at timestamptz;
create index story_bookshelves_active_story_idx
  on public.story_bookshelves (story_id, bookshelf_id) where removed_at is null;

create table public.story_deletions (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null unique,
  bookshelf_id uuid,
  requested_by uuid,
  reason text not null check (reason in ('story_deleted', 'last_link_removed', 'reservation_expired')),
  status text not null default 'pending' check (status in ('pending', 'bytes_deleted', 'done', 'failed', 'abandoned')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text check (last_error is null or (char_length(last_error) <= 200 and last_error ~ '^[a-z0-9_-]+$')),
  media_paths text[] not null default '{}',
  media_bookshelf_ids uuid[] not null default '{}',
  mux_asset_id text,
  mux_upload_id text,
  mux_search_page integer check (mux_search_page is null or mux_search_page <> 0),
  requested_at timestamptz not null default now(),
  claimed_at timestamptz,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now()
);
comment on column public.story_deletions.bookshelf_id is
  'Bookshelf whose link was removed / requested from; not where media lives';
comment on column public.story_deletions.media_bookshelf_ids is
  'Bookshelf prefixes where the Story media objects live (from story_uploads.bookshelf_id and snapshot paths); purge lists these';
comment on column public.story_deletions.mux_search_page is
  'Mux search page: positive for the initial pass, negative for verification; null starts at page 1';
alter table public.story_deletions enable row level security;
alter table public.story_deletions force row level security;
revoke all on table public.story_deletions from public, anon, authenticated;
grant select, insert, update, delete on table public.story_deletions to service_role;

-- Keep active links as the only way to see a Story. A tombstone hides every
-- linked shelf immediately, while a soft unlink affects only its own shelf.
create or replace function private.can_current_user_access_story(target_story_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.story_deletions d where d.story_id = target_story_id)
    and exists (
      select 1 from public.stories s
      join public.story_bookshelves sb on sb.story_id = s.id and sb.removed_at is null
      join public.bookshelves b on b.id = sb.bookshelf_id
      where s.id = target_story_id and (
        b.owner_id = auth.uid() or exists (
          select 1 from public.bookshelf_members m
          where m.bookshelf_id = b.id and m.user_id = auth.uid() and m.status = 'active'
            and (m.role = 'parent' or s.created_by = auth.uid())
        )
      )
    );
$$;

drop policy "members can read only story links they can access" on public.story_bookshelves;
create policy "members can read active story links they can access" on public.story_bookshelves
  for select to authenticated using (
    removed_at is null
    and private.is_current_user_bookshelf_member(bookshelf_id)
    and private.can_current_user_access_story(story_id)
  );

create or replace function private.can_write_story_media(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select object_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/00[0-1][0-9]\.mp4$'
    and exists (
      select 1 from public.story_uploads u
      where u.bookshelf_id::text = split_part(object_name, '/', 1)
        and u.id::text = split_part(object_name, '/', 2)
        and u.reader_id = auth.uid() and u.expires_at > now()
        and private.is_current_user_bookshelf_reader(u.bookshelf_id)
        and not exists (select 1 from public.stories s where s.id = u.id)
        and not exists (select 1 from public.story_deletions d where d.story_id = u.id)
    );
$$;

create or replace function private.can_read_story_media(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select object_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/00[0-1][0-9]\.mp4$'
    and exists (
      select 1 from public.story_uploads u
      where u.bookshelf_id::text = split_part(object_name, '/', 1)
        and u.id::text = split_part(object_name, '/', 2)
        and not exists (select 1 from public.story_deletions d where d.story_id = u.id)
        and (
          (u.reader_id = auth.uid() and u.expires_at > now()
            and private.is_current_user_bookshelf_reader(u.bookshelf_id))
          or private.can_current_user_access_story(u.id)
        )
    );
$$;

create or replace function private.can_publish_story_upload(target_id uuid, paths text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(cardinality(paths) between 1 and 20, false) and exists (
    select 1 from public.story_uploads u
    where u.id = target_id and u.reader_id = auth.uid() and u.expires_at > now()
      and private.is_current_user_bookshelf_reader(u.bookshelf_id)
      and not exists (select 1 from public.story_deletions d where d.story_id = u.id)
      and not exists (
        select 1 from unnest(paths) with ordinality as p(path, position)
        where p.path is null
          or p.path <> u.bookshelf_id::text || '/' || u.id::text || '/' || lpad((p.position - 1)::text, 4, '0') || '.mp4'
          or not exists (select 1 from storage.objects o where o.bucket_id = 'story-media' and o.name = p.path)
      )
  );
$$;

-- Lock a reservation without granting clients UPDATE on story_uploads. The
-- predicate is deliberately scoped to the authenticated Reader's own row.
create or replace function private.lock_story_upload_reservation(target_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  reservation_bookshelf_id uuid;
  reservation_expires_at timestamptz;
begin
  if auth.uid() is null then return null; end if;
  -- Sample expiry only after acquiring the lock, including after any wait.
  select u.bookshelf_id, u.expires_at
    into reservation_bookshelf_id, reservation_expires_at
    from public.story_uploads u
    where u.id = target_id and u.reader_id = auth.uid()
    for update;
  if not found or reservation_expires_at <= pg_catalog.clock_timestamp() then return null; end if;
  return reservation_bookshelf_id;
end;
$$;

-- Keep 0006's caller/RLS-enforced publishing contract and lock the reservation
-- before checking expiry. Expiry enqueue uses the same row lock.
create or replace function public.publish_story_upload(target_upload_id uuid, target_media_paths text[], story_title text default null, story_note text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare shelf_id uuid;
begin
  shelf_id := private.lock_story_upload_reservation(target_upload_id);
  if shelf_id is null then raise exception 'Upload unavailable' using errcode = '42501'; end if;
  if not coalesce(cardinality(target_media_paths) between 1 and 20, false) then
    raise exception 'Story must have between 1 and 20 segments' using errcode = '23514';
  end if;
  -- Keep the argument for RPC compatibility; preview notes stay on the device.
  -- ON CONFLICT would also require SELECT-policy visibility of the not-yet-linked
  -- row under RLS, so retries are made idempotent via unique_violation instead.
  begin
    insert into public.stories (id, created_by, story_type, title, note, media_paths)
      values (target_upload_id, auth.uid(), 'personal', story_title, null, target_media_paths);
  exception when unique_violation then null;
  end;
  begin
    insert into public.story_bookshelves (story_id, bookshelf_id) values (target_upload_id, shelf_id);
  exception when unique_violation then null;
  end;
  return target_upload_id;
end;
$$;

-- Provider cleanup receives a snapshot plus a live Storage listing. This
-- service-only helper excludes paths still referenced by another published Story.
create or replace function public.shared_story_media_paths(target_story_id uuid, candidate_paths text[])
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct candidate.path order by candidate.path), '{}'::text[])
  from unnest(coalesce(candidate_paths, '{}'::text[])) as candidate(path)
  where exists (
    select 1 from public.stories other_story
    where other_story.id <> target_story_id
      and candidate.path = any(coalesce(other_story.media_paths, '{}'::text[]))
  );
$$;

create or replace function public.request_story_deletion(target_story_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  deletion_id uuid;
  linked_bookshelf_id uuid;
  upload_bookshelf_id uuid;
  unshared_paths text[];
  media_bookshelf_ids uuid[];
  asset_id text;
  upload_id text;
  requested_time timestamptz := now();
begin
  if caller_id is null then raise exception 'Story unavailable' using errcode = '42501'; end if;

  -- Serialize deletion with Parent link changes so membership is checked against
  -- one stable set of active links.
  perform 1 from public.stories s where s.id = target_story_id for update;
  if not found then raise exception 'Story unavailable' using errcode = '42501'; end if;

  select sb.bookshelf_id into linked_bookshelf_id
  from public.stories s
  join public.story_bookshelves sb on sb.story_id = s.id and sb.removed_at is null
  join public.bookshelf_members m on m.bookshelf_id = sb.bookshelf_id
  where s.id = target_story_id and s.created_by = caller_id
    and m.user_id = caller_id and m.role = 'reader' and m.status = 'active'
  order by sb.bookshelf_id limit 1;
  if linked_bookshelf_id is null then
    raise exception 'Story unavailable' using errcode = '42501';
  end if;

  select d.id into deletion_id from public.story_deletions d
    where d.story_id = target_story_id and d.requested_by = caller_id and d.reason = 'story_deleted'
      and d.status in ('pending', 'failed');
  if deletion_id is not null then return deletion_id; end if;
  if exists (select 1 from public.story_deletions d where d.story_id = target_story_id) then
    raise exception 'Story unavailable' using errcode = '42501';
  end if;

  select u.bookshelf_id, u.mux_asset_id, u.mux_upload_id
    into upload_bookshelf_id, asset_id, upload_id
    from public.story_uploads u where u.id = target_story_id;
  select coalesce(array_agg(p.path order by p.path), '{}'::text[]) into unshared_paths
  from (
    select distinct candidates.path
    from (
      select item.path from public.stories s
      cross join lateral unnest(coalesce(s.media_paths, '{}'::text[])) as item(path)
      where s.id = target_story_id and item.path is not null
      union
      select o.name from storage.objects o
      where o.bucket_id = 'story-media'
        and o.name like coalesce(upload_bookshelf_id, linked_bookshelf_id)::text || '/' || target_story_id::text || '/%'
    ) candidates
    where not exists (
      select 1 from public.stories other_story
      where other_story.id <> target_story_id
        and candidates.path = any(coalesce(other_story.media_paths, '{}'::text[]))
    )
  ) p;
  select coalesce(array_agg(distinct shelves.bookshelf_id order by shelves.bookshelf_id), '{}'::uuid[])
    into media_bookshelf_ids
  from (
    select upload_bookshelf_id as bookshelf_id
    union all
    select case
      when split_part(paths.path, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then split_part(paths.path, '/', 1)::uuid
      else null
    end as bookshelf_id
    from unnest(coalesce(unshared_paths, '{}'::text[])) as paths(path)
  ) shelves
  where shelves.bookshelf_id is not null;
  insert into public.story_deletions
    (story_id, bookshelf_id, requested_by, reason, media_paths, media_bookshelf_ids, mux_asset_id, mux_upload_id,
     requested_at, next_attempt_at)
  values
    (target_story_id, linked_bookshelf_id, caller_id, 'story_deleted', unshared_paths, media_bookshelf_ids, asset_id, upload_id,
     requested_time, requested_time + interval '30 days')
  on conflict (story_id) do nothing returning id into deletion_id;
  if deletion_id is null then
    select d.id into deletion_id from public.story_deletions d
      where d.story_id = target_story_id and d.requested_by = caller_id and d.reason = 'story_deleted'
        and d.status in ('pending', 'failed');
    if deletion_id is null then raise exception 'Story unavailable' using errcode = '42501'; end if;
  end if;
  return deletion_id;
end;
$$;

create or replace function public.restore_story_deletion(target_story_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  deletion_row public.story_deletions%rowtype;
begin
  if caller_id is null then raise exception 'Story unavailable' using errcode = '42501'; end if;
  select d.* into deletion_row from public.story_deletions d
    where d.story_id = target_story_id and d.reason = 'story_deleted'
      and d.status in ('pending', 'failed')
    for update;
  if not found or deletion_row.claimed_at is not null
     or (deletion_row.lease_until is not null and deletion_row.lease_until > now())
     or deletion_row.requested_at + interval '30 days' <= now()
     or not exists (
       select 1 from public.stories s
       join public.story_bookshelves sb on sb.story_id = s.id and sb.removed_at is null
       join public.bookshelf_members m on m.bookshelf_id = sb.bookshelf_id
       where s.id = target_story_id and s.created_by = caller_id
         and m.user_id = caller_id and m.role = 'reader' and m.status = 'active'
     ) then
    raise exception 'Story unavailable' using errcode = '42501';
  end if;
  delete from public.story_deletions where id = deletion_row.id;
end;
$$;

create or replace function public.unlink_story_from_bookshelf(target_story_id uuid, target_bookshelf_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  removed_time timestamptz := now();
  active_links bigint;
  source_bookshelf_id uuid;
  unshared_paths text[];
  media_bookshelf_ids uuid[];
  asset_id text;
  upload_id text;
  deletion_id uuid;
begin
  if caller_id is null
     or not exists (
       select 1 from public.bookshelf_members m
       where m.bookshelf_id = target_bookshelf_id and m.user_id = caller_id
         and m.role = 'parent' and m.status = 'active'
     ) then
    raise exception 'Story unavailable' using errcode = '42501';
  end if;

  -- The Story row serializes concurrent unlinks from different Bookshelves;
  -- only one transaction can observe and enqueue the final-link transition.
  perform 1 from public.stories s
    where s.id = target_story_id
      and not exists (select 1 from public.story_deletions d where d.story_id = s.id)
    for update;
  if not found then raise exception 'Story unavailable' using errcode = '42501'; end if;
  select sb.bookshelf_id into source_bookshelf_id from public.story_bookshelves sb
    where sb.story_id = target_story_id and sb.bookshelf_id = target_bookshelf_id
      and sb.removed_at is null for update;
  if source_bookshelf_id is null then
    raise exception 'Story unavailable' using errcode = '42501';
  end if;
  update public.story_bookshelves set removed_at = removed_time
    where story_id = target_story_id and bookshelf_id = target_bookshelf_id and removed_at is null;
  if not found then raise exception 'Story unavailable' using errcode = '42501'; end if;

  select count(*) into active_links from public.story_bookshelves sb
    where sb.story_id = target_story_id and sb.removed_at is null;
  if active_links = 0 then
    select u.bookshelf_id, u.mux_asset_id, u.mux_upload_id
      into source_bookshelf_id, asset_id, upload_id
      from public.story_uploads u where u.id = target_story_id;
    select coalesce(array_agg(p.path order by p.path), '{}'::text[]) into unshared_paths
    from (
      select distinct candidates.path
      from (
        select item.path from public.stories s
        cross join lateral unnest(coalesce(s.media_paths, '{}'::text[])) as item(path)
        where s.id = target_story_id and item.path is not null
        union
        select o.name from storage.objects o
        where o.bucket_id = 'story-media'
          and o.name like coalesce(source_bookshelf_id, target_bookshelf_id)::text || '/' || target_story_id::text || '/%'
      ) candidates
      where not exists (
        select 1 from public.stories other_story
        where other_story.id <> target_story_id
          and candidates.path = any(coalesce(other_story.media_paths, '{}'::text[]))
      )
    ) p;
    select coalesce(array_agg(distinct shelves.bookshelf_id order by shelves.bookshelf_id), '{}'::uuid[])
      into media_bookshelf_ids
    from (
      select source_bookshelf_id as bookshelf_id
      union all
      select case
        when split_part(paths.path, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then split_part(paths.path, '/', 1)::uuid
        else null
      end as bookshelf_id
      from unnest(coalesce(unshared_paths, '{}'::text[])) as paths(path)
    ) shelves
    where shelves.bookshelf_id is not null;
    insert into public.story_deletions
      (story_id, bookshelf_id, requested_by, reason, media_paths, media_bookshelf_ids, mux_asset_id, mux_upload_id,
       requested_at, next_attempt_at)
    values
      (target_story_id, target_bookshelf_id, caller_id, 'last_link_removed', unshared_paths, media_bookshelf_ids, asset_id, upload_id,
       removed_time, removed_time + interval '30 days')
    on conflict (story_id) do nothing returning id into deletion_id;
    if deletion_id is null then
      raise exception 'Story unavailable' using errcode = '42501';
    end if;
  end if;
end;
$$;

create or replace function public.restore_story_bookshelf_link(target_story_id uuid, target_bookshelf_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  removed_time timestamptz;
  deletion_row public.story_deletions%rowtype;
begin
  if caller_id is null
     or not exists (
       select 1 from public.bookshelf_members m
       where m.bookshelf_id = target_bookshelf_id and m.user_id = caller_id
         and m.role = 'parent' and m.status = 'active'
     ) then
    raise exception 'Story unavailable' using errcode = '42501';
  end if;

  select d.* into deletion_row from public.story_deletions d
    where d.story_id = target_story_id for update;
  if found then
    if deletion_row.reason <> 'last_link_removed' or deletion_row.status not in ('pending', 'failed')
       or deletion_row.claimed_at is not null
       or (deletion_row.lease_until is not null and deletion_row.lease_until > now())
       or deletion_row.requested_at + interval '30 days' <= now() then
      raise exception 'Story unavailable' using errcode = '42501';
    end if;
  end if;

  -- Match unlink/finish lock ordering and serialize restore with unlinks from
  -- other shelves so a last-link tombstone cannot race this activation.
  perform 1 from public.stories s where s.id = target_story_id for update;
  if not found then raise exception 'Story unavailable' using errcode = '42501'; end if;
  -- If an unlink or global delete created a tombstone while this restore was
  -- waiting for the Story lock, retry against that row so its lease is checked.
  if deletion_row.id is null and exists (
    select 1 from public.story_deletions d where d.story_id = target_story_id
  ) then
    raise exception 'Story unavailable' using errcode = '42501';
  end if;
  select sb.removed_at into removed_time from public.story_bookshelves sb
    where sb.story_id = target_story_id and sb.bookshelf_id = target_bookshelf_id
    for update;
  if removed_time is null or removed_time < now() - interval '30 days' then
    raise exception 'Story unavailable' using errcode = '42501';
  end if;

  update public.story_bookshelves set removed_at = null
    where story_id = target_story_id and bookshelf_id = target_bookshelf_id and removed_at = removed_time;
  if not found then raise exception 'Story unavailable' using errcode = '42501'; end if;
  if deletion_row.id is not null then
    delete from public.story_deletions where id = deletion_row.id;
  end if;
end;
$$;

create or replace function private.enqueue_expired_story_uploads()
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  queued bigint := 0;
  reservation public.story_uploads%rowtype;
  expired_paths text[];
  media_bookshelf_ids uuid[];
  insertion_count bigint;
begin
  for reservation in
    select u.* from public.story_uploads u
    where u.expires_at <= now()
      and not exists (select 1 from public.stories s where s.id = u.id)
    order by u.expires_at, u.id
    for update of u skip locked
  loop
    -- Recheck while holding the same reservation lock used by publication.
    if reservation.expires_at <= now()
       and not exists (select 1 from public.stories s where s.id = reservation.id)
       and not exists (select 1 from public.story_deletions d where d.story_id = reservation.id) then
      select coalesce(array_agg(o.name order by o.name), '{}'::text[]) into expired_paths
      from storage.objects o
      where o.bucket_id = 'story-media'
        and o.name like reservation.bookshelf_id::text || '/' || reservation.id::text || '/%'
        and not exists (
          select 1 from public.stories s
          where o.name = any(coalesce(s.media_paths, '{}'::text[]))
        );
      select coalesce(array_agg(distinct shelves.bookshelf_id order by shelves.bookshelf_id), '{}'::uuid[])
        into media_bookshelf_ids
      from (
        select reservation.bookshelf_id as bookshelf_id
        union all
        select case
          when split_part(paths.path, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then split_part(paths.path, '/', 1)::uuid
          else null
        end as bookshelf_id
        from unnest(coalesce(expired_paths, '{}'::text[])) as paths(path)
      ) shelves
      where shelves.bookshelf_id is not null;
      insert into public.story_deletions
        (story_id, bookshelf_id, requested_by, reason, media_paths, media_bookshelf_ids, mux_asset_id, mux_upload_id,
         requested_at, next_attempt_at)
      values
        (reservation.id, reservation.bookshelf_id, null, 'reservation_expired', expired_paths, media_bookshelf_ids,
         reservation.mux_asset_id, reservation.mux_upload_id, now(), now())
      on conflict (story_id) do nothing;
      get diagnostics insertion_count = row_count;
      queued := queued + insertion_count;
    end if;
  end loop;
  return queued;
end;
$$;

create or replace function private.cleanup_expired_story_uploads()
returns bigint language sql security definer set search_path = '' as $$
  select private.enqueue_expired_story_uploads();
$$;

create or replace function private.finish_story_deletion(target_deletion_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare target_story_id uuid;
begin
  select d.story_id into target_story_id from public.story_deletions d
    where d.id = target_deletion_id and d.status = 'bytes_deleted' for update;
  if target_story_id is null then
    raise exception 'Story deletion bytes are not confirmed' using errcode = '55000';
  end if;
  -- Hard cleanup removes both currently active and previously soft-removed links.
  delete from public.story_bookshelves where story_id = target_story_id;
  delete from public.stories where id = target_story_id;
  delete from public.story_uploads where id = target_story_id;
  update public.story_deletions
  set status = 'done', last_error = null, updated_at = now(), next_attempt_at = now(), lease_until = null
  where id = target_deletion_id and status = 'bytes_deleted';
end;
$$;

create or replace function public.claim_story_deletions(batch integer)
returns setof public.story_deletions language plpgsql security definer set search_path = '' as $$
declare claim_time timestamptz := now();
begin
  if batch is null or batch < 1 then raise exception 'Invalid deletion batch' using errcode = '22023'; end if;
  return query
  with due as (
    select d.id from public.story_deletions d
    where d.status in ('pending', 'failed', 'bytes_deleted') and d.attempts < 10
      and d.next_attempt_at <= claim_time
      and (d.lease_until is null or d.lease_until <= claim_time)
    order by d.next_attempt_at, d.created_at
    for update skip locked limit least(batch, 100)
  )
  update public.story_deletions d
  set attempts = d.attempts + 1, claimed_at = claim_time,
      lease_until = claim_time + interval '5 minutes', updated_at = claim_time
  from due where d.id = due.id returning d.*;
end;
$$;

create or replace function public.claim_story_deletion(target_deletion_id uuid)
returns setof public.story_deletions language plpgsql security definer set search_path = '' as $$
declare claim_time timestamptz := now();
begin
  return query
  with due as (
    select d.id from public.story_deletions d
    where d.id = target_deletion_id
      and d.status in ('pending', 'failed', 'bytes_deleted')
      and d.attempts < 10 and d.next_attempt_at <= claim_time
      and (d.lease_until is null or d.lease_until <= claim_time)
    for update skip locked limit 1
  )
  update public.story_deletions d
  set attempts = d.attempts + 1, claimed_at = claim_time,
      lease_until = claim_time + interval '5 minutes', updated_at = claim_time
  from due where d.id = due.id returning d.*;
end;
$$;

create or replace function public.abandon_exhausted_story_deletions()
returns setof uuid language plpgsql security definer set search_path = '' as $$
declare abandon_time timestamptz := now();
begin
  return query
  update public.story_deletions d
  set status = 'abandoned', updated_at = abandon_time, next_attempt_at = abandon_time,
      lease_until = null
  where d.status in ('pending', 'failed', 'bytes_deleted') and d.attempts >= 10
    and (d.lease_until is null or d.lease_until <= abandon_time)
  returning d.id;
end;
$$;

create or replace function public.mark_story_deletion_bytes_deleted(target_deletion_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.story_deletions
  set status = 'bytes_deleted', last_error = null, updated_at = now(), next_attempt_at = now()
  where id = target_deletion_id and status in ('pending', 'failed', 'bytes_deleted');
  if not found then raise exception 'Story deletion unavailable' using errcode = '55000'; end if;
end;
$$;

create or replace function public.mark_story_deletion_failed(target_deletion_id uuid, code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare is_abandoned boolean;
begin
  if code is null or char_length(code) > 200 or code !~ '^[a-z0-9_-]+$' then
    raise exception 'Invalid deletion error code' using errcode = '22023';
  end if;
  update public.story_deletions
  set status = case when code <> 'mux_search_continuing' and attempts >= 10 then 'abandoned' else 'failed' end,
      attempts = case when code = 'mux_search_continuing' then greatest(attempts - 1, 0) else attempts end,
      last_error = code, updated_at = now(), lease_until = null,
      next_attempt_at = case when code = 'mux_search_continuing' then now() + interval '1 minute'
        when attempts >= 10 then now()
        else now() + make_interval(secs => least(86400, 60 * (2 ^ least(attempts, 10))::integer)) end
  where id = target_deletion_id and status in ('pending', 'failed', 'bytes_deleted');
  if not found then raise exception 'Story deletion unavailable' using errcode = '55000'; end if;
  select d.status = 'abandoned' into is_abandoned
    from public.story_deletions d where d.id = target_deletion_id;
  return is_abandoned;
end;
$$;

create or replace function public.set_story_deletion_mux_search_page(target_deletion_id uuid, target_page integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if target_page is null or target_page = 0 then
    raise exception 'Invalid Mux search page' using errcode = '22023';
  end if;
  update public.story_deletions
  set mux_search_page = target_page, updated_at = now()
  where id = target_deletion_id and status in ('pending', 'failed');
  if not found then raise exception 'Story deletion unavailable' using errcode = '55000'; end if;
end;
$$;

create or replace function public.finish_story_deletion(target_deletion_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.finish_story_deletion(target_deletion_id);
end;
$$;

create or replace function public.enqueue_expired_story_uploads()
returns bigint language plpgsql security definer set search_path = '' as $$
begin
  return private.enqueue_expired_story_uploads();
end;
$$;

create or replace function public.requeue_story_deletion(target_deletion_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.story_deletions
  set status = 'pending', attempts = 0, last_error = null, next_attempt_at = now(),
      mux_search_page = null, lease_until = null, updated_at = now()
  where id = target_deletion_id;
  if not found then raise exception 'Story deletion unavailable' using errcode = '55000'; end if;
end;
$$;

create or replace function public.purge_story_deletions(older_than interval default interval '30 days')
returns bigint language plpgsql security definer set search_path = '' as $$
declare purged bigint;
begin
  if older_than is null or older_than <= interval '0' then
    raise exception 'Invalid deletion retention interval' using errcode = '22023';
  end if;
  delete from public.story_deletions
  where status = 'done' and updated_at < now() - older_than;
  get diagnostics purged = row_count;
  return purged;
end;
$$;

revoke all on function public.request_story_deletion(uuid), public.restore_story_deletion(uuid),
  public.unlink_story_from_bookshelf(uuid, uuid), public.restore_story_bookshelf_link(uuid, uuid)
  from public, anon;
grant execute on function public.request_story_deletion(uuid), public.restore_story_deletion(uuid),
  public.unlink_story_from_bookshelf(uuid, uuid), public.restore_story_bookshelf_link(uuid, uuid)
  to authenticated;
revoke all on function public.shared_story_media_paths(uuid, text[]) from public, anon, authenticated;
grant execute on function public.shared_story_media_paths(uuid, text[]) to service_role;

revoke all on function private.lock_story_upload_reservation(uuid) from public, anon, authenticated;
grant execute on function private.lock_story_upload_reservation(uuid) to authenticated;

revoke all on function private.enqueue_expired_story_uploads(), private.finish_story_deletion(uuid),
  private.cleanup_expired_story_uploads() from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.enqueue_expired_story_uploads(), private.finish_story_deletion(uuid),
  private.cleanup_expired_story_uploads() to service_role;

revoke all on function public.claim_story_deletions(integer), public.mark_story_deletion_bytes_deleted(uuid),
  public.mark_story_deletion_failed(uuid, text), public.finish_story_deletion(uuid),
  public.claim_story_deletion(uuid), public.abandon_exhausted_story_deletions(),
  public.set_story_deletion_mux_search_page(uuid, integer),
  public.enqueue_expired_story_uploads(), public.purge_story_deletions(interval),
  public.requeue_story_deletion(uuid) from public, anon, authenticated;
grant execute on function public.claim_story_deletions(integer), public.mark_story_deletion_bytes_deleted(uuid),
  public.mark_story_deletion_failed(uuid, text), public.finish_story_deletion(uuid),
  public.claim_story_deletion(uuid), public.abandon_exhausted_story_deletions(),
  public.set_story_deletion_mux_search_page(uuid, integer),
  public.enqueue_expired_story_uploads(), public.purge_story_deletions(interval),
  public.requeue_story_deletion(uuid) to service_role;
