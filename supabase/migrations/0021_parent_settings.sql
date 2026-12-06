-- Parent settings: child editing, private child profile photos with cleanup,
-- and child-scoped shareable Reader invite links.

-- ---------------------------------------------------------------------------
-- 1. Child profile photos column, cleanup queue, and triggers
-- ---------------------------------------------------------------------------

alter table public.children
  add column photo_path text
  check (
    photo_path is null
    or photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
  );

create table public.child_photo_deletions (
  id uuid primary key default gen_random_uuid(),
  bookshelf_id uuid not null,
  child_id uuid not null,
  photo_path text check (
    photo_path is null
    or photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
  ),
  reason text not null check (reason in ('replaced', 'removed', 'child_deleted')),
  status text not null default 'pending'
    check (status in ('pending', 'done', 'failed', 'abandoned')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text check (
    last_error is null
    or (char_length(last_error) <= 200 and last_error ~ '^[a-z0-9_-]+$')
  ),
  requested_at timestamptz not null default now(),
  claimed_at timestamptz,
  lease_until timestamptz,
  next_attempt_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index child_photo_deletions_due_idx
  on public.child_photo_deletions (next_attempt_at, requested_at)
  where status in ('pending', 'failed');

create index child_photo_deletions_child_idx
  on public.child_photo_deletions (bookshelf_id, child_id);

alter table public.child_photo_deletions enable row level security;
alter table public.child_photo_deletions force row level security;
revoke all on table public.child_photo_deletions from public, anon, authenticated;
grant all on table public.child_photo_deletions to service_role;

create function private.enqueue_child_photo_deletion_on_child_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.child_photo_deletions (bookshelf_id, child_id, photo_path, reason)
  values (old.bookshelf_id, old.id, old.photo_path, 'child_deleted');
  return old;
end;
$$;

revoke all on function private.enqueue_child_photo_deletion_on_child_delete() from public, anon, authenticated;

create trigger children_enqueue_photo_deletion_after_delete
after delete on public.children
for each row execute function private.enqueue_child_photo_deletion_on_child_delete();

create function private.enqueue_child_photo_deletion_on_photo_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.photo_path is not null and old.photo_path is distinct from new.photo_path then
    insert into public.child_photo_deletions (bookshelf_id, child_id, photo_path, reason)
    values (
      old.bookshelf_id,
      old.id,
      old.photo_path,
      case when new.photo_path is null then 'removed' else 'replaced' end
    );
  end if;
  return new;
end;
$$;

revoke all on function private.enqueue_child_photo_deletion_on_photo_change() from public, anon, authenticated;

create trigger children_enqueue_photo_deletion_after_update
after update of photo_path on public.children
for each row execute function private.enqueue_child_photo_deletion_on_photo_change();

-- ---------------------------------------------------------------------------
-- 2. Private child-photos Storage bucket & restrictive/permissive RLS policies
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('child-photos', 'child-photos', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function private.can_write_child_photo(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  target_bookshelf_id uuid;
  target_child_id uuid;
begin
  if caller_id is null
     or object_name is null
     or object_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$' then
    return false;
  end if;

  target_bookshelf_id := split_part(object_name, '/', 1)::uuid;
  target_child_id := split_part(object_name, '/', 2)::uuid;

  return exists (
    select 1
    from public.children c
    join public.bookshelves b on b.id = c.bookshelf_id
    join public.bookshelf_members m on m.bookshelf_id = b.id
    where c.bookshelf_id = target_bookshelf_id
      and c.id = target_child_id
      and b.owner_id = caller_id
      and c.owner_id = caller_id
      and m.user_id = caller_id
      and m.role = 'parent'
      and m.status = 'active'
  );
end;
$$;

create function private.can_read_child_photo(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  target_bookshelf_id uuid;
  target_child_id uuid;
begin
  if caller_id is null
     or object_name is null
     or object_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$' then
    return false;
  end if;

  target_bookshelf_id := split_part(object_name, '/', 1)::uuid;
  target_child_id := split_part(object_name, '/', 2)::uuid;

  return exists (
    select 1
    from public.children c
    join public.bookshelves b on b.id = c.bookshelf_id
    join public.bookshelf_members m on m.bookshelf_id = b.id
    where c.bookshelf_id = target_bookshelf_id
      and c.id = target_child_id
      and m.user_id = caller_id
      and m.status = 'active'
      and (
        (m.role = 'parent' and b.owner_id = caller_id and c.owner_id = caller_id)
        or (m.role = 'reader' and c.photo_path = object_name)
      )
  );
end;
$$;

revoke all on function private.can_write_child_photo(text) from public, anon;
revoke all on function private.can_read_child_photo(text) from public, anon;
grant execute on function private.can_write_child_photo(text) to authenticated;
grant execute on function private.can_read_child_photo(text) to authenticated;

-- Restrictive bucket boundaries so unrelated permissive storage.objects policies
-- cannot weaken child-photos authorization.
create policy "child photos read boundary"
  on storage.objects as restrictive
  for select
  to authenticated
  using (bucket_id <> 'child-photos' or private.can_read_child_photo(name));

create policy "child photos insert boundary"
  on storage.objects as restrictive
  for insert
  to authenticated
  with check (bucket_id <> 'child-photos' or private.can_write_child_photo(name));

create policy "child photos update boundary"
  on storage.objects as restrictive
  for update
  to authenticated
  using (bucket_id <> 'child-photos' or private.can_write_child_photo(name))
  with check (bucket_id <> 'child-photos' or private.can_write_child_photo(name));

create policy "child photos delete boundary"
  on storage.objects as restrictive
  for delete
  to authenticated
  using (bucket_id <> 'child-photos' or private.can_write_child_photo(name));

create policy "child photos anon boundary"
  on storage.objects as restrictive
  for all
  to anon
  using (bucket_id <> 'child-photos')
  with check (bucket_id <> 'child-photos');

-- Permissive storage policies for authorized Parents and active Readers.
create policy "members can read authorized child photos"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'child-photos' and private.can_read_child_photo(name));

create policy "owning Parents can insert child photos"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'child-photos' and private.can_write_child_photo(name));

create policy "owning Parents can update child photos"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'child-photos' and private.can_write_child_photo(name))
  with check (bucket_id = 'child-photos' and private.can_write_child_photo(name));

create policy "owning Parents can delete child photos"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'child-photos' and private.can_write_child_photo(name));

-- ---------------------------------------------------------------------------
-- 3. Owner-only child edit & profile photo RPCs
-- ---------------------------------------------------------------------------

create function public.update_child_bookshelf(
  target_bookshelf_id uuid,
  target_child_name text,
  target_avatar_key text default null
)
returns table (
  bookshelf_id uuid,
  child_id uuid,
  child_name text,
  avatar_key text,
  photo_path text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  clean_name text;
  updated_child_id uuid;
  updated_photo_path text;
begin
  if caller_id is null then
    raise exception 'Sign in to edit a Child' using errcode = '42501';
  end if;

  if target_bookshelf_id is null then
    raise exception 'Child unavailable' using errcode = '22023';
  end if;

  clean_name := pg_catalog.regexp_replace(
    pg_catalog.btrim(coalesce(target_child_name, '')),
    '[[:space:]]+',
    ' ',
    'g'
  );
  if pg_catalog.char_length(clean_name) < 1 or pg_catalog.char_length(clean_name) > 60 then
    raise exception 'Enter a Child name' using errcode = '22023';
  end if;

  if target_avatar_key is not null
     and target_avatar_key not in ('flower', 'leaf', 'bird', 'book') then
    raise exception 'Choose an available avatar' using errcode = '22023';
  end if;

  perform 1
  from public.bookshelves b
  join public.bookshelf_members m on m.bookshelf_id = b.id
  where b.id = target_bookshelf_id
    and b.owner_id = caller_id
    and m.user_id = caller_id
    and m.role = 'parent'
    and m.status = 'active'
  for update of b;

  if not found then
    raise exception 'Child unavailable' using errcode = '42501';
  end if;

  update public.bookshelves b
  set child_name = clean_name
  where b.id = target_bookshelf_id
    and b.owner_id = caller_id;

  update public.children c
  set name = clean_name,
      avatar_key = target_avatar_key
  where c.bookshelf_id = target_bookshelf_id
    and c.owner_id = caller_id
  returning c.id, c.photo_path into updated_child_id, updated_photo_path;

  if updated_child_id is null then
    insert into public.children (owner_id, bookshelf_id, name, avatar_key)
    values (caller_id, target_bookshelf_id, clean_name, target_avatar_key)
    returning id, photo_path into updated_child_id, updated_photo_path;
  end if;

  return query
  select target_bookshelf_id, updated_child_id, clean_name, target_avatar_key, updated_photo_path;
end;
$$;

revoke all on function public.update_child_bookshelf(uuid, text, text) from public, anon;
grant execute on function public.update_child_bookshelf(uuid, text, text) to authenticated;

create function public.set_child_profile_photo(
  target_bookshelf_id uuid,
  target_photo_path text default null
)
returns table (
  bookshelf_id uuid,
  child_id uuid,
  photo_path text,
  previous_photo_path text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  v_child public.children%rowtype;
  v_prev_photo text;
begin
  if caller_id is null then
    raise exception 'Sign in to update a Child photo' using errcode = '42501';
  end if;

  if target_bookshelf_id is null then
    raise exception 'Child unavailable' using errcode = '22023';
  end if;

  select c.*
  into v_child
  from public.children c
  join public.bookshelves b on b.id = c.bookshelf_id
  join public.bookshelf_members m on m.bookshelf_id = b.id
  where c.bookshelf_id = target_bookshelf_id
    and b.owner_id = caller_id
    and c.owner_id = caller_id
    and m.user_id = caller_id
    and m.role = 'parent'
    and m.status = 'active'
  for update of c;

  if not found then
    raise exception 'Child unavailable' using errcode = '42501';
  end if;

  if target_photo_path is not null then
    if target_photo_path !~ ('^' || target_bookshelf_id::text || '/' || v_child.id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$') then
      raise exception 'Invalid Child photo path' using errcode = '22023';
    end if;

    if not exists (
      select 1
      from storage.objects o
      where o.bucket_id = 'child-photos'
        and o.name = target_photo_path
    ) then
      raise exception 'Upload the photo before saving' using errcode = '22023';
    end if;
  end if;

  v_prev_photo := v_child.photo_path;

  update public.children c
  set photo_path = target_photo_path
  where c.id = v_child.id;

  return query
  select target_bookshelf_id, v_child.id, target_photo_path, v_prev_photo;
end;
$$;

revoke all on function public.set_child_profile_photo(uuid, text) from public, anon;
grant execute on function public.set_child_profile_photo(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Service-role child photo deletion queue RPCs (used by story-cleanup)
-- ---------------------------------------------------------------------------

create function public.claim_child_photo_deletions(batch integer default 25)
returns setof public.child_photo_deletions
language plpgsql
security definer
set search_path = ''
as $$
declare
  safe_batch integer := greatest(1, least(coalesce(batch, 25), 100));
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Cleanup unavailable' using errcode = '42501';
  end if;

  return query
  with due as (
    select d.id
    from public.child_photo_deletions d
    where d.status in ('pending', 'failed')
      and d.next_attempt_at <= now()
      and (d.lease_until is null or d.lease_until < now())
    order by d.next_attempt_at, d.requested_at
    limit safe_batch
    for update skip locked
  )
  update public.child_photo_deletions d
  set claimed_at = now(),
      lease_until = now() + interval '5 minutes',
      updated_at = now()
  from due
  where d.id = due.id
  returning d.*;
end;
$$;

create function public.mark_child_photo_deletion_done(target_deletion_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Cleanup unavailable' using errcode = '42501';
  end if;

  update public.child_photo_deletions d
  set status = 'done',
      lease_until = null,
      last_error = null,
      updated_at = now()
  where d.id = target_deletion_id
    and d.status in ('pending', 'failed');
  return found;
end;
$$;

create function public.mark_child_photo_deletion_failed(
  target_deletion_id uuid,
  code text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_code text;
  next_attempts integer;
  next_status text;
  backoff_minutes integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Cleanup unavailable' using errcode = '42501';
  end if;

  clean_code := left(
    regexp_replace(lower(coalesce(nullif(btrim(code), ''), 'cleanup_failed')), '[^a-z0-9_-]+', '_', 'g'),
    200
  );

  select d.attempts + 1 into next_attempts
  from public.child_photo_deletions d
  where d.id = target_deletion_id
    and d.status in ('pending', 'failed')
  for update;

  if not found then
    return null;
  end if;

  if next_attempts >= 20 then
    next_status := 'abandoned';
    backoff_minutes := 0;
  else
    next_status := 'failed';
    backoff_minutes := least(360, power(2, least(next_attempts, 9))::integer);
  end if;

  update public.child_photo_deletions d
  set status = next_status,
      attempts = next_attempts,
      last_error = clean_code,
      lease_until = null,
      next_attempt_at = case when next_status = 'failed' then now() + make_interval(mins => backoff_minutes) else d.next_attempt_at end,
      updated_at = now()
  where d.id = target_deletion_id;

  return next_status;
end;
$$;

create function public.purge_child_photo_deletions(older_than interval default interval '720 hours')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_rows integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Cleanup unavailable' using errcode = '42501';
  end if;

  if older_than is null or older_than < interval '0 seconds' then
    raise exception 'Retention interval unavailable' using errcode = '22023';
  end if;

  delete from public.child_photo_deletions d
  where d.status = 'done'
    and d.updated_at < now() - older_than;
  get diagnostics deleted_rows = row_count;
  return deleted_rows;
end;
$$;

revoke all on function public.claim_child_photo_deletions(integer) from public, anon, authenticated;
revoke all on function public.mark_child_photo_deletion_done(uuid) from public, anon, authenticated;
revoke all on function public.mark_child_photo_deletion_failed(uuid, text) from public, anon, authenticated;
revoke all on function public.purge_child_photo_deletions(interval) from public, anon, authenticated;
grant execute on function public.claim_child_photo_deletions(integer) to service_role;
grant execute on function public.mark_child_photo_deletion_done(uuid) to service_role;
grant execute on function public.mark_child_photo_deletion_failed(uuid, text) to service_role;
grant execute on function public.purge_child_photo_deletions(interval) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Shareable child-scoped Reader invite links (reusing reader_invitations)
-- ---------------------------------------------------------------------------

alter table public.reader_invitations
  add column delivery_mode text not null default 'email'
  check (delivery_mode in ('email', 'link'));

alter table public.reader_invitations
  alter column email drop not null;

alter table public.reader_invitations
  add constraint reader_invitations_delivery_email_check
  check (
    (delivery_mode = 'email' and email is not null)
    or (delivery_mode = 'link' and email is null)
  );

drop index public.reader_invitation_one_pending_per_parent_email_idx;
create unique index reader_invitation_one_pending_per_parent_email_idx
  on public.reader_invitations (created_by, email)
  where status = 'pending' and email is not null;

create function public.create_reader_link_invitation(
  caller_id uuid,
  target_bookshelf_id uuid,
  target_display_name text,
  target_token_hash text,
  target_recipient_key_hmac text
)
returns table (invitation_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
  expiry timestamptz;
  rate_now timestamptz;
  clean_display_name text;
  hourly_count bigint;
  daily_count bigint;
  bookshelf_daily_count bigint;
  pending_link_count bigint;
  default_hourly_invitation_limit constant integer := 10;
  default_daily_invitation_limit constant integer := 30;
  default_bookshelf_daily_limit constant integer := 10;
  default_pending_links_per_bookshelf constant integer := 20;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;

  clean_display_name := nullif(pg_catalog.btrim(coalesce(target_display_name, '')), '');

  if caller_id is null
     or target_bookshelf_id is null
     or target_token_hash is null or target_token_hash !~ '^[0-9a-f]{64}$'
     or target_recipient_key_hmac is null or target_recipient_key_hmac !~ '^[0-9a-f]{64}$'
     or (clean_display_name is not null and pg_catalog.char_length(clean_display_name) > 80) then
    raise exception 'Invitation details unavailable' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.bookshelves b
    join public.bookshelf_members m on m.bookshelf_id = b.id
    where b.id = target_bookshelf_id
      and b.owner_id = caller_id
      and m.user_id = caller_id
      and m.role = 'parent'
      and m.status = 'active'
  ) then
    raise exception 'Invitation details unavailable' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller_id::text, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'reader-invitation-recipient-hmac:' || target_recipient_key_hmac, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('reader-invitation-create-limits', 0));

  rate_now := clock_timestamp();
  expiry := rate_now + interval '7 days';

  update public.reader_invitations i
  set status = 'expired'
  where i.created_by = caller_id
    and i.delivery_mode = 'link'
    and i.status = 'pending'
    and i.expires_at <= rate_now;

  select count(*) into hourly_count
  from public.reader_invitation_send_events e
  where e.created_by = caller_id and e.created_at >= rate_now - interval '1 hour';
  if hourly_count >= default_hourly_invitation_limit then
    raise exception 'reader invitation rate limit: hourly' using errcode = 'RL429';
  end if;

  select count(*) into daily_count
  from public.reader_invitation_send_events e
  where e.created_by = caller_id and e.created_at >= rate_now - interval '24 hours';
  if daily_count >= default_daily_invitation_limit then
    raise exception 'reader invitation rate limit: daily' using errcode = 'RL429';
  end if;

  select count(*) into bookshelf_daily_count
  from public.reader_invitation_send_events e
  where e.kind = 'create'
    and e.bookshelf_ids @> array[target_bookshelf_id]
    and e.created_at >= rate_now - interval '24 hours';
  if bookshelf_daily_count >= default_bookshelf_daily_limit then
    raise exception 'reader invitation rate limit: bookshelf' using errcode = 'RL429';
  end if;

  select count(*) into pending_link_count
  from public.reader_invitations i
  join public.reader_invitation_bookshelves ib on ib.invitation_id = i.id
  where ib.bookshelf_id = target_bookshelf_id
    and i.created_by = caller_id
    and i.delivery_mode = 'link'
    and i.status = 'pending'
    and i.expires_at > rate_now;
  if pending_link_count >= default_pending_links_per_bookshelf then
    raise exception 'reader invitation rate limit: bookshelf' using errcode = 'RL429';
  end if;

  insert into public.reader_invitations as i
    (created_by, email, display_name, token_hash, expires_at, recipient_key_hmac, delivery_mode)
  values
    (caller_id, null, clean_display_name, target_token_hash, expiry, target_recipient_key_hmac, 'link')
  returning i.id into new_id;

  insert into public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  values (new_id, target_bookshelf_id);

  insert into public.reader_invitation_send_events
    (invitation_id, created_by, recipient_key_hmac, bookshelf_ids, kind, created_at)
  values
    (new_id, caller_id, target_recipient_key_hmac, array[target_bookshelf_id], 'create', rate_now);

  return query select new_id, expiry;
end;
$$;

revoke all on function public.create_reader_link_invitation(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.create_reader_link_invitation(uuid, uuid, text, text, text) to service_role;

-- Keep list_bookshelf_readers return signature unchanged while returning '' for link rows.
create or replace function public.list_bookshelf_readers(target_bookshelf_id uuid)
returns table (
  id text,
  reader_id uuid,
  email text,
  display_name text,
  status text,
  expires_at timestamptz,
  bookshelf_ids uuid[],
  story_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  if caller_id is null or not exists (
    select 1 from public.bookshelves b
    where b.id = target_bookshelf_id and b.owner_id = caller_id
  ) then
    raise exception 'Readers unavailable' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.bookshelf_members m
    where m.bookshelf_id = target_bookshelf_id and m.user_id = caller_id
      and m.role = 'parent' and m.status = 'active'
  ) then
    return;
  end if;

  return query
  select
    'reader:' || m.user_id::text,
    m.user_id,
    u.email::text,
    p.display_name,
    m.status,
    null::timestamptz,
    array[target_bookshelf_id],
    (select count(*) from public.story_bookshelves sb
      join public.stories s on s.id = sb.story_id
      where sb.bookshelf_id = target_bookshelf_id and sb.removed_at is null
        and s.created_by = m.user_id
        and not exists (select 1 from public.story_deletions d where d.story_id = s.id))
  from public.bookshelf_members m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.user_id = m.user_id
  where m.bookshelf_id = target_bookshelf_id
    and m.role = 'reader'
    and m.status in ('active', 'removed', 'declined', 'expired')

  union all

  select
    i.id::text,
    null::uuid,
    coalesce(i.email, ''),
    i.display_name,
    case
      when i.staged_token_hash is not null and i.staged_expires_at > now() then 'pending'
      when i.status = 'pending' and i.expires_at <= now() then 'expired'
      when ib.status = 'removed' then 'removed'
      else i.status
    end,
    coalesce(i.staged_expires_at, i.expires_at),
    array[target_bookshelf_id],
    0::bigint
  from public.reader_invitations i
  join public.reader_invitation_bookshelves ib on ib.invitation_id = i.id
  where ib.bookshelf_id = target_bookshelf_id
    and ib.status <> 'active'
    and i.status <> 'accepted'
    and i.status <> 'cancelled'
  order by 5, 3;
end;
$$;

-- Prevent email resend staging on link-only invitations.
create or replace function public.stage_reader_invitation_resend(
  caller_id uuid,
  target_invitation_id uuid,
  target_token_hash text,
  target_token_ciphertext text
)
returns table (
  email text,
  display_name text,
  staged_token_hash text,
  staged_token_ciphertext text,
  staged_expires_at timestamptz,
  reused boolean,
  staged_created_at timestamptz,
  staged_send_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.reader_invitations%rowtype;
  v_recipient_key_hmac text;
  v_delivery_mode text;
  rate_now timestamptz;
  next_send_count integer;
  batch_count bigint;
  hourly_count bigint;
  daily_count bigint;
  recipient_hourly_count bigint;
  recipient_daily_count bigint;
  default_staged_sends_per_batch constant integer := 3;
  default_new_batches_per_24_hours constant integer := 5;
  default_parent_hourly_limit constant integer := 10;
  default_parent_daily_limit constant integer := 30;
  default_recipient_hourly_limit constant integer := 2;
  default_recipient_daily_limit constant integer := 3;
  default_send_cooldown constant interval := interval '60 seconds';
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if caller_id is null or not exists (
    select 1 from public.reader_invitations i
    where i.id = target_invitation_id and i.created_by = caller_id
      and exists (select 1 from public.reader_invitation_bookshelves ib where ib.invitation_id = i.id)
      and not exists (
        select 1 from public.reader_invitation_bookshelves ib
        join public.bookshelves b on b.id = ib.bookshelf_id
        where ib.invitation_id = i.id and (b.owner_id <> caller_id or not exists (
          select 1 from public.bookshelf_members m where m.bookshelf_id = b.id
            and m.user_id = caller_id and m.role = 'parent' and m.status = 'active'
        ))
      )
  ) then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller_id::text, 0));
  select i.recipient_key_hmac, i.delivery_mode
    into v_recipient_key_hmac, v_delivery_mode
  from public.reader_invitations i
  where i.id = target_invitation_id and i.created_by = caller_id;
  if not found then raise exception 'Invitation unavailable' using errcode = '42501'; end if;
  if v_delivery_mode <> 'email' or v_recipient_key_hmac is null then
    raise exception 'Invitation cannot be resent' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'reader-invitation-recipient-hmac:' || v_recipient_key_hmac, 0));

  perform public.clear_expired_reader_invitation_resend(target_invitation_id);
  select i.* into invite from public.reader_invitations i
  where i.id = target_invitation_id and i.created_by = caller_id
    and i.delivery_mode = 'email'
    and i.status in ('pending', 'expired', 'declined')
    and exists (select 1 from public.reader_invitation_bookshelves ib where ib.invitation_id = i.id)
    and not exists (
      select 1 from public.reader_invitation_bookshelves ib
      join public.bookshelves b on b.id = ib.bookshelf_id
      where ib.invitation_id = i.id and (b.owner_id <> caller_id or not exists (
        select 1 from public.bookshelf_members m where m.bookshelf_id = b.id
          and m.user_id = caller_id and m.role = 'parent' and m.status = 'active'
      ))
    )
  for update;
  if not found then raise exception 'Invitation unavailable' using errcode = '42501'; end if;
  if invite.recipient_key_hmac is null then
    raise exception 'Invitation cannot be resent' using errcode = '22023';
  end if;

  rate_now := clock_timestamp();
  if (invite.last_stage_at is not null and invite.last_stage_at > rate_now - default_send_cooldown)
     or exists (
       select 1 from public.reader_invitation_send_events e
       where e.invitation_id = invite.id and e.created_at > rate_now - default_send_cooldown
     ) then
    raise exception 'reader invitation rate limit: cooldown' using errcode = 'RL429';
  end if;

  select count(*) into hourly_count from public.reader_invitation_send_events e
  where e.created_by = caller_id and e.created_at >= rate_now - interval '1 hour';
  if hourly_count >= default_parent_hourly_limit then
    raise exception 'reader invitation rate limit: hourly' using errcode = 'RL429';
  end if;
  select count(*) into daily_count from public.reader_invitation_send_events e
  where e.created_by = caller_id and e.created_at >= rate_now - interval '24 hours';
  if daily_count >= default_parent_daily_limit then
    raise exception 'reader invitation rate limit: daily' using errcode = 'RL429';
  end if;
  select count(*) into recipient_hourly_count from public.reader_invitation_send_events e
  where e.recipient_key_hmac = invite.recipient_key_hmac
    and e.created_at >= rate_now - interval '1 hour';
  if recipient_hourly_count >= default_recipient_hourly_limit then
    raise exception 'reader invitation rate limit: recipient_hourly' using errcode = 'RL429';
  end if;
  select count(*) into recipient_daily_count from public.reader_invitation_send_events e
  where e.recipient_key_hmac = invite.recipient_key_hmac
    and e.created_at >= rate_now - interval '24 hours';
  if recipient_daily_count >= default_recipient_daily_limit then
    raise exception 'reader invitation rate limit: recipient_daily' using errcode = 'RL429';
  end if;

  if invite.staged_token_hash is not null and invite.staged_expires_at > rate_now
     and coalesce(invite.staged_send_count, 1) < default_staged_sends_per_batch then
    next_send_count := coalesce(invite.staged_send_count, 1) + 1;
    update public.reader_invitations i
    set staged_send_count = next_send_count, last_stage_at = rate_now
    where i.id = invite.id;
    insert into public.reader_invitation_send_events
      (invitation_id, created_by, recipient_key_hmac, kind, created_at)
    values (invite.id, caller_id, invite.recipient_key_hmac, 'retry', rate_now);
    return query select invite.email, invite.display_name, invite.staged_token_hash,
      invite.staged_token_ciphertext, invite.staged_expires_at, true,
      invite.staged_created_at, next_send_count;
    return;
  end if;

  if target_token_hash is null or target_token_hash !~ '^[0-9a-f]{64}$'
     or target_token_ciphertext is null
     or target_token_hash is not distinct from invite.staged_token_hash then
    raise exception 'Invitation unavailable' using errcode = '22023';
  end if;
  if invite.last_stage_at is not null and invite.last_stage_at > rate_now - default_send_cooldown then
    raise exception 'reader invitation rate limit: cooldown' using errcode = 'RL429';
  end if;
  select count(*) into batch_count from public.reader_invitation_send_events e
  where e.invitation_id = invite.id and e.kind = 'new_batch'
    and e.created_at >= rate_now - interval '24 hours';
  if batch_count >= default_new_batches_per_24_hours then
    raise exception 'reader invitation rate limit: resend' using errcode = 'RL429';
  end if;

  update public.reader_invitations i set staged_token_hash = target_token_hash,
    staged_token_ciphertext = target_token_ciphertext, staged_expires_at = rate_now + interval '7 days',
    staged_created_at = rate_now, last_stage_at = rate_now,
    staged_previous_status = coalesce(invite.staged_previous_status, invite.status),
    staged_send_count = 1, status = 'pending'
  where i.id = invite.id;
  update public.reader_invitation_bookshelves ib set status = 'pending'
  where ib.invitation_id = invite.id and ib.status = 'declined';
  insert into public.reader_invitation_send_events
    (invitation_id, created_by, recipient_key_hmac, kind, created_at)
  values (invite.id, caller_id, invite.recipient_key_hmac, 'new_batch', rate_now);
  return query select invite.email, invite.display_name, target_token_hash,
    target_token_ciphertext, rate_now + interval '7 days', false, rate_now, 1;
end;
$$;

-- Support single-use link invitations on accept while preserving email matching for email invitations.
create or replace function public.accept_reader_invitation(
  target_token_hash text,
  caller_id uuid,
  caller_email text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.reader_invitations%rowtype;
  invitation_id uuid;
  stage_was_cleared boolean := false;
  was_staged_token boolean := false;
  accepted_count integer := 0;
  already_active_reader boolean := false;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if caller_id is null or target_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  select i.id, i.staged_token_hash = target_token_hash into invitation_id, was_staged_token
  from public.reader_invitations i
  where (i.token_hash = target_token_hash or i.staged_token_hash = target_token_hash)
    and (i.status = 'pending' or (i.status = 'accepted' and i.accepted_by = caller_id));
  if found then
    stage_was_cleared := public.clear_expired_reader_invitation_resend(invitation_id);
    if stage_was_cleared and was_staged_token then return -1; end if;
  end if;
  select i.* into invite from public.reader_invitations i
  where (i.token_hash = target_token_hash or i.staged_token_hash = target_token_hash)
    and (i.status = 'pending' or (i.status = 'accepted' and i.accepted_by = caller_id))
  for update;
  if not found then
    if stage_was_cleared then return -1; end if;
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;

  if (target_token_hash = invite.token_hash and invite.expires_at <= now())
     or (target_token_hash = invite.token_hash and invite.staged_token_hash is not null
       and invite.staged_previous_status in ('declined', 'expired'))
     or (target_token_hash = invite.staged_token_hash and invite.staged_expires_at <= now()) then
    if stage_was_cleared then return -1; end if;
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;

  if invite.delivery_mode = 'email' then
    if lower(btrim(invite.email)) <> lower(btrim(coalesce(caller_email, '')))
       or not exists (
         select 1 from auth.users u where u.id = caller_id
           and lower(u.email) = lower(btrim(invite.email))
           and u.email_confirmed_at is not null
       ) then
      if stage_was_cleared then return -1; end if;
      raise exception 'Invitation unavailable' using errcode = '42501';
    end if;
  else
    -- Link invitations are single-use for any confirmed authenticated user other than the owning Parent.
    if caller_id = invite.created_by
       or not exists (
         select 1 from auth.users u where u.id = caller_id
           and u.email_confirmed_at is not null
       ) then
      if stage_was_cleared then return -1; end if;
      raise exception 'Invitation unavailable' using errcode = '42501';
    end if;
  end if;

  if invite.status = 'accepted' then return 0; end if;

  insert into public.bookshelf_members as existing_member (bookshelf_id, user_id, role, status)
  select ib.bookshelf_id, caller_id, 'reader', 'active'
  from public.reader_invitation_bookshelves ib
  join public.bookshelves b on b.id = ib.bookshelf_id
  where ib.invitation_id = invite.id and ib.status = 'pending'
    and b.owner_id = invite.created_by
    and not exists (
      select 1 from public.bookshelf_members parent_member
      where parent_member.bookshelf_id = ib.bookshelf_id and parent_member.user_id = caller_id
        and parent_member.role = 'parent' and parent_member.status = 'active'
    )
  on conflict (bookshelf_id, user_id) do update
    set role = 'reader', status = 'active'
    where existing_member.role = 'reader'
      and existing_member.status in ('pending', 'removed', 'declined', 'expired');
  get diagnostics accepted_count = row_count;

  if invite.delivery_mode = 'link' and accepted_count = 0 then
    select exists (
      select 1 from public.reader_invitation_bookshelves ib
      join public.bookshelf_members existing_reader
        on existing_reader.bookshelf_id = ib.bookshelf_id
       and existing_reader.user_id = caller_id
       and existing_reader.role = 'reader'
       and existing_reader.status = 'active'
      where ib.invitation_id = invite.id and ib.status = 'pending'
    ) into already_active_reader;
  end if;

  if accepted_count = 0 and not already_active_reader and not exists (
    select 1 from public.reader_invitation_bookshelves ib
    join public.bookshelf_members parent_member on parent_member.bookshelf_id = ib.bookshelf_id
      and parent_member.user_id = caller_id and parent_member.role = 'parent' and parent_member.status = 'active'
    where ib.invitation_id = invite.id and ib.status = 'pending'
  ) then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;

  update public.reader_invitation_bookshelves ib
  set status = 'active', reader_id = caller_id
  where ib.invitation_id = invite.id and ib.status = 'pending'
    and not exists (
      select 1 from public.bookshelf_members parent_member
      where parent_member.bookshelf_id = ib.bookshelf_id and parent_member.user_id = caller_id
        and parent_member.role = 'parent' and parent_member.status = 'active'
    );
  update public.reader_invitations i
  set status = 'accepted', accepted_by = caller_id, accepted_at = now(),
    token_hash = case when invite.staged_token_hash = target_token_hash then invite.staged_token_hash else i.token_hash end,
    expires_at = case when invite.staged_token_hash = target_token_hash
      then greatest(i.expires_at, coalesce(i.staged_expires_at, i.expires_at)) else i.expires_at end,
    staged_token_hash = null, staged_token_ciphertext = null, staged_expires_at = null, staged_created_at = null,
    staged_previous_status = null, staged_send_count = null
  where i.id = invite.id;
  return accepted_count;
end;
$$;

-- Support declining link invitations by confirmed non-owner users as well.
create or replace function public.decline_reader_invitation(
  target_token_hash text,
  caller_id uuid,
  caller_email text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.reader_invitations%rowtype;
  invitation_id uuid;
  stage_was_cleared boolean := false;
  was_staged_token boolean := false;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  select i.id, i.staged_token_hash = target_token_hash into invitation_id, was_staged_token
  from public.reader_invitations i
  where (i.token_hash = target_token_hash or i.staged_token_hash = target_token_hash)
    and i.status = 'pending';
  if found then
    stage_was_cleared := public.clear_expired_reader_invitation_resend(invitation_id);
    if stage_was_cleared and was_staged_token then return false; end if;
  end if;
  select i.* into invite from public.reader_invitations i
  where (i.token_hash = target_token_hash or i.staged_token_hash = target_token_hash)
    and i.status = 'pending'
  for update;
  if not found then
    if stage_was_cleared then return false; end if;
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if (target_token_hash = invite.token_hash and invite.expires_at <= now())
     or (target_token_hash = invite.token_hash and invite.staged_token_hash is not null
       and invite.staged_previous_status in ('declined', 'expired'))
     or (target_token_hash = invite.staged_token_hash and invite.staged_expires_at <= now()) then
    if stage_was_cleared then return false; end if;
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;

  if invite.delivery_mode = 'email' then
    if lower(btrim(invite.email)) <> lower(btrim(coalesce(caller_email, '')))
       or not exists (select 1 from auth.users u where u.id = caller_id
         and lower(u.email) = lower(btrim(invite.email)) and u.email_confirmed_at is not null) then
      if stage_was_cleared then return false; end if;
      raise exception 'Invitation unavailable' using errcode = '42501';
    end if;
  else
    if caller_id is null
       or caller_id = invite.created_by
       or not exists (select 1 from auth.users u where u.id = caller_id
         and u.email_confirmed_at is not null) then
      if stage_was_cleared then return false; end if;
      raise exception 'Invitation unavailable' using errcode = '42501';
    end if;
  end if;

  update public.reader_invitations i set status = 'declined', staged_token_hash = null,
    staged_token_ciphertext = null, staged_expires_at = null, staged_created_at = null, staged_previous_status = null,
    staged_send_count = null where i.id = invite.id;
  update public.reader_invitation_bookshelves ib set status = 'declined'
  where ib.invitation_id = invite.id and ib.status = 'pending';
  return true;
end;
$$;

-- Server-only preview lookup for the web invite landing page.
-- Only reveals child name/photo for valid pending unexpired link invitations.
create function public.preview_reader_invitation(target_token_hash text)
returns table (
  delivery_mode text,
  inviter_display_name text,
  child_name text,
  child_avatar_key text,
  child_photo_path text,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;

  if target_token_hash is null or target_token_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;

  return query
  select
    i.delivery_mode,
    coalesce(nullif(pg_catalog.btrim(p.display_name), ''), 'A family member'),
    case when i.delivery_mode = 'link' then coalesce(c.name, b.child_name) else null end,
    case when i.delivery_mode = 'link' then c.avatar_key else null end,
    case when i.delivery_mode = 'link' then c.photo_path else null end,
    case when i.staged_token_hash = target_token_hash then i.staged_expires_at else i.expires_at end
  from public.reader_invitations i
  left join public.profiles p on p.user_id = i.created_by
  left join lateral (
    select ib.bookshelf_id
    from public.reader_invitation_bookshelves ib
    where ib.invitation_id = i.id
      and ib.status = 'pending'
    order by ib.bookshelf_id
    limit 1
  ) scoped_ib on i.delivery_mode = 'link'
  left join public.bookshelves b on b.id = scoped_ib.bookshelf_id
  left join public.children c on c.bookshelf_id = b.id
  where i.status = 'pending'
    and (
      (
        i.token_hash = target_token_hash
        and i.expires_at > now()
        and not (i.staged_token_hash is not null and i.staged_previous_status in ('declined', 'expired'))
      )
      or (
        i.staged_token_hash = target_token_hash
        and i.staged_expires_at > now()
      )
    )
  limit 1;
end;
$$;

revoke all on function public.preview_reader_invitation(text) from public, anon, authenticated;
grant execute on function public.preview_reader_invitation(text) to service_role;
