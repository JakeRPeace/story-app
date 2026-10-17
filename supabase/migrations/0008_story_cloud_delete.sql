-- Tombstones have no Story FK so they survive metadata deletion.
create table public.story_deletions (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null unique,
  bookshelf_id uuid,
  requested_by uuid,
  reason text not null check (reason in ('story_deleted', 'reservation_expired')),
  status text not null default 'pending' check (status in ('pending', 'bytes_deleted', 'done', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text check (last_error is null or (char_length(last_error) <= 200 and last_error ~ '^[a-z0-9_-]+$')),
  media_paths text[] not null default '{}',
  mux_asset_id text,
  mux_upload_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now()
);
alter table public.story_deletions enable row level security;
alter table public.story_deletions force row level security;
revoke all on table public.story_deletions from public, anon, authenticated;
grant select, insert, update, delete on table public.story_deletions to service_role;

-- Preserve the existing role rules while hiding tombstoned Stories.
create or replace function private.can_current_user_access_story(target_story_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.story_deletions d where d.story_id = target_story_id)
    and exists (
      select 1 from public.stories s
      join public.story_bookshelves sb on sb.story_id = s.id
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
        and private.is_current_user_bookshelf_member(u.bookshelf_id)
        and not exists (select 1 from public.story_deletions d where d.story_id = u.id)
        and (
          (u.reader_id = auth.uid() and u.expires_at > now() and private.is_current_user_bookshelf_reader(u.bookshelf_id))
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

create or replace function public.request_story_deletion(target_story_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  deletion_id uuid;
  linked_bookshelf_id uuid;
  unshared_paths text[];
  asset_id text;
  upload_id text;
begin
  if caller_id is null then raise exception 'Story unavailable' using errcode = '42501'; end if;
  -- A retry by its original requester remains idempotent after final deletion.
  select d.id into deletion_id from public.story_deletions d
    where d.story_id = target_story_id and d.requested_by = caller_id;
  if deletion_id is not null then return deletion_id; end if;

  select sb.bookshelf_id into linked_bookshelf_id
  from public.stories s join public.story_bookshelves sb on sb.story_id = s.id
  where s.id = target_story_id and s.created_by = caller_id
    and private.is_current_user_bookshelf_reader(sb.bookshelf_id)
  order by sb.bookshelf_id limit 1;
  if linked_bookshelf_id is null then
    raise exception 'Story unavailable' using errcode = '42501';
  end if;

  select coalesce(array_agg(p.path order by p.path), '{}'::text[]) into unshared_paths
  from (
    select distinct item.path
    from public.stories s
    cross join lateral unnest(coalesce(s.media_paths, '{}'::text[])) as item(path)
    where s.id = target_story_id and item.path is not null
      and not exists (
        select 1 from public.stories other_story
        where other_story.id <> target_story_id
          and item.path = any(coalesce(other_story.media_paths, '{}'::text[]))
      )
  ) p;
  select u.mux_asset_id, u.mux_upload_id into asset_id, upload_id
    from public.story_uploads u where u.id = target_story_id;

  insert into public.story_deletions (story_id, bookshelf_id, requested_by, reason, media_paths, mux_asset_id, mux_upload_id)
    values (target_story_id, linked_bookshelf_id, caller_id, 'story_deleted', unshared_paths, asset_id, upload_id)
    on conflict (story_id) do nothing returning id into deletion_id;
  if deletion_id is null then
    select d.id into deletion_id from public.story_deletions d
      where d.story_id = target_story_id and d.requested_by = caller_id;
    if deletion_id is null then raise exception 'Story unavailable' using errcode = '42501'; end if;
  end if;
  return deletion_id;
end;
$$;

create or replace function private.enqueue_expired_story_uploads()
returns bigint language plpgsql security definer set search_path = '' as $$
declare queued bigint;
begin
  insert into public.story_deletions (story_id, bookshelf_id, requested_by, reason, media_paths, mux_asset_id, mux_upload_id)
  select u.id, u.bookshelf_id, null, 'reservation_expired',
    coalesce((
      select array_agg(o.name order by o.name) from storage.objects o
      where o.bucket_id = 'story-media'
        and o.name like u.bookshelf_id::text || '/' || u.id::text || '/%'
        and not exists (
          select 1 from public.stories s where o.name = any(coalesce(s.media_paths, '{}'::text[]))
        )
    ), '{}'::text[]), u.mux_asset_id, u.mux_upload_id
  from public.story_uploads u
  where u.expires_at <= now()
    and not exists (select 1 from public.stories s where s.id = u.id)
    and not exists (select 1 from public.story_deletions d where d.story_id = u.id)
  on conflict (story_id) do nothing;
  get diagnostics queued = row_count;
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
  delete from public.story_bookshelves where story_id = target_story_id;
  delete from public.stories where id = target_story_id;
  delete from public.story_uploads where id = target_story_id;
  update public.story_deletions set status = 'done', last_error = null, updated_at = now(), next_attempt_at = now()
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
    where d.status in ('pending', 'failed') and d.attempts < 10 and d.next_attempt_at <= claim_time
    order by d.next_attempt_at, d.created_at for update skip locked limit least(batch, 100)
  )
  update public.story_deletions d
  set attempts = d.attempts + 1, next_attempt_at = claim_time + interval '5 minutes', updated_at = claim_time
  from due where d.id = due.id returning d.*;
end;
$$;

create or replace function public.mark_story_deletion_bytes_deleted(target_deletion_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.story_deletions set status = 'bytes_deleted', last_error = null, updated_at = now(), next_attempt_at = now()
    where id = target_deletion_id and status in ('pending', 'failed', 'bytes_deleted');
  if not found then raise exception 'Story deletion unavailable' using errcode = '55000'; end if;
end;
$$;

create or replace function public.mark_story_deletion_failed(target_deletion_id uuid, code text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if code is null or char_length(code) > 200 or code !~ '^[a-z0-9_-]+$' then
    raise exception 'Invalid deletion error code' using errcode = '22023';
  end if;
  update public.story_deletions
  set status = 'failed', last_error = code, updated_at = now(),
      next_attempt_at = now() + make_interval(secs => least(86400, 60 * (2 ^ least(attempts, 10))::integer))
  where id = target_deletion_id and status in ('pending', 'failed', 'bytes_deleted');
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

revoke all on function public.request_story_deletion(uuid) from public, anon;
grant execute on function public.request_story_deletion(uuid) to authenticated;
revoke all on function private.enqueue_expired_story_uploads(), private.finish_story_deletion(uuid),
  private.cleanup_expired_story_uploads() from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.enqueue_expired_story_uploads(), private.finish_story_deletion(uuid),
  private.cleanup_expired_story_uploads() to service_role;
revoke all on function public.claim_story_deletions(integer), public.mark_story_deletion_bytes_deleted(uuid),
  public.mark_story_deletion_failed(uuid, text), public.finish_story_deletion(uuid),
  public.enqueue_expired_story_uploads() from public, anon, authenticated;
grant execute on function public.claim_story_deletions(integer), public.mark_story_deletion_bytes_deleted(uuid),
  public.mark_story_deletion_failed(uuid, text), public.finish_story_deletion(uuid),
  public.enqueue_expired_story_uploads() to service_role;
