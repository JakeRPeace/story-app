-- Story creators may delete and restore their Story from any active role.
-- Deletion events contain identifiers only and are retained for ninety days.

create table public.story_deletion_events (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  story_id uuid not null,
  actor_id uuid,
  action text not null check (action in ('requested', 'restored', 'operator_removed', 'purged')),
  at timestamptz not null default now()
);

create index story_deletion_events_at_idx on public.story_deletion_events (at);
alter table public.story_deletion_events enable row level security;
alter table public.story_deletion_events force row level security;
revoke all on table public.story_deletion_events from public, anon, authenticated, service_role;
grant all on table public.story_deletion_events to service_role;

-- Queue transitions are the single audit boundary for user requests, restores,
-- and completed purges, including last-link removals.
create or replace function private.audit_story_deletion_queue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.reason in ('story_deleted', 'last_link_removed') then
    insert into public.story_deletion_events (story_id, actor_id, action)
    values (new.story_id, new.requested_by, 'requested');
  elsif tg_op = 'UPDATE' and old.status <> 'done' and new.status = 'done'
        and new.reason in ('story_deleted', 'last_link_removed') then
    insert into public.story_deletion_events (story_id, actor_id, action)
    values (new.story_id, null, 'purged');
  elsif tg_op = 'DELETE' and old.status in ('pending', 'failed')
        and old.reason in ('story_deleted', 'last_link_removed') then
    insert into public.story_deletion_events (story_id, actor_id, action)
    values (old.story_id, auth.uid(),
      case when auth.uid() is null then 'operator_removed' else 'restored' end);
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function private.audit_story_deletion_queue() from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.audit_story_deletion_queue() to service_role;

create trigger story_deletion_events_audit
  after insert or update or delete on public.story_deletions
  for each row execute function private.audit_story_deletion_queue();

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
    and m.user_id = caller_id and m.status = 'active'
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
     requested_time, greatest(requested_time + interval '720 hours', now()))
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
  if not found or deletion_row.requested_by is distinct from caller_id
     or deletion_row.claimed_at is not null
     or (deletion_row.lease_until is not null and deletion_row.lease_until > now())
     or deletion_row.requested_at + interval '720 hours' <= now()
     or not exists (
       select 1 from public.stories s
       join public.story_bookshelves sb on sb.story_id = s.id and sb.removed_at is null
       join public.bookshelf_members m on m.bookshelf_id = sb.bookshelf_id
       where s.id = target_story_id and s.created_by = caller_id
         and m.user_id = caller_id and m.status = 'active'
     ) then
    raise exception 'Story unavailable' using errcode = '42501';
  end if;
  delete from public.story_deletions where id = deletion_row.id;
end;
$$;

create or replace function public.list_my_story_deletions()
returns table (story_id uuid, title text, requested_at timestamptz, restore_until timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id,
    coalesce(
      nullif(pg_catalog.btrim(pg_catalog.left(
        pg_catalog.btrim(pg_catalog.regexp_replace(s.title, '[[:cntrl:][:space:]]+', ' ', 'g')), 60
      )), ''),
      case when s.story_type = 'personal' then nullif(pg_catalog.btrim(s.prompt), '')
        else nullif(pg_catalog.btrim(s.book_title), '') end,
      'Untitled Story'
    )::text,
    d.requested_at,
    d.requested_at + interval '720 hours'
  from public.story_deletions d
  join public.stories s on s.id = d.story_id
  where auth.uid() is not null
    and d.requested_by = auth.uid()
    and s.created_by = auth.uid()
    and d.reason = 'story_deleted'
    and d.status in ('pending', 'failed')
    and d.claimed_at is null
    and (d.lease_until is null or d.lease_until <= now())
    and d.requested_at + interval '720 hours' > now()
  order by d.requested_at desc, s.id;
$$;

-- Preserve the same deadline for pre-migration rows and for both worker claim paths.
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
      and (d.reason not in ('story_deleted', 'last_link_removed')
        or d.requested_at + interval '720 hours' <= claim_time)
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
      and (d.reason not in ('story_deleted', 'last_link_removed')
        or d.requested_at + interval '720 hours' <= claim_time)
      and (d.lease_until is null or d.lease_until <= claim_time)
    for update skip locked limit 1
  )
  update public.story_deletions d
  set attempts = d.attempts + 1, claimed_at = claim_time,
      lease_until = claim_time + interval '5 minutes', updated_at = claim_time
  from due where d.id = due.id returning d.*;
end;
$$;

create or replace function public.requeue_story_deletion(target_deletion_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.story_deletions d
  set status = case when d.status = 'bytes_deleted' then 'bytes_deleted' else 'pending' end,
      attempts = 0, last_error = null,
      next_attempt_at = case
        when d.reason in ('story_deleted', 'last_link_removed')
          then greatest(d.requested_at + interval '720 hours', now())
        else now()
      end,
      mux_search_page = null, claimed_at = null, lease_until = null, updated_at = now()
  where d.id = target_deletion_id;
  if not found then raise exception 'Story deletion unavailable' using errcode = '55000'; end if;
end;
$$;

create or replace function public.purge_story_deletions(older_than interval default interval '720 hours')
returns bigint language plpgsql security definer set search_path = '' as $$
declare purged bigint;
begin
  if older_than is null or older_than <= interval '0' then
    raise exception 'Invalid deletion retention interval' using errcode = '22023';
  end if;
  delete from public.story_deletions
  where status = 'done' and updated_at < now() - older_than
    and (reason not in ('story_deleted', 'last_link_removed')
      or requested_at + interval '720 hours' <= now());
  get diagnostics purged = row_count;
  delete from public.story_deletion_events where at < now() - interval '90 days';
  return purged;
end;
$$;

revoke all on function public.request_story_deletion(uuid), public.restore_story_deletion(uuid),
  public.list_my_story_deletions() from public, anon;
grant execute on function public.request_story_deletion(uuid), public.restore_story_deletion(uuid),
  public.list_my_story_deletions() to authenticated;

revoke all on function public.requeue_story_deletion(uuid), public.purge_story_deletions(interval)
  from public, anon, authenticated;
grant execute on function public.requeue_story_deletion(uuid), public.purge_story_deletions(interval)
  to service_role;
