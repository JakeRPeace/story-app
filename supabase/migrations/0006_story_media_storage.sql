-- Synthetic DEV PREVIEW only. No production/privacy gate is opened here.
-- Reservations keep one id across retries; a Story/link is published atomically
-- only after every private object exists. No URLs or tokens are persisted.
create table public.story_uploads (
  id uuid primary key default gen_random_uuid(),
  reader_id uuid not null references auth.users(id) on delete restrict,
  bookshelf_id uuid not null references public.bookshelves(id) on delete cascade,
  submission_id text not null check (submission_id ~ '^[a-z0-9-]{1,160}$'),
  mux_upload_id text unique,
  mux_asset_id text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  -- One reservation (and its single Mux binding) is reused for every retry.
  unique (reader_id, submission_id)
);
alter table public.story_uploads enable row level security;
alter table public.story_uploads force row level security;
revoke all on public.story_uploads from public, anon, authenticated;
grant select on public.story_uploads to authenticated;
grant insert (reader_id, bookshelf_id, submission_id) on public.story_uploads to authenticated;
-- Mux bindings are server-owned; caller inserts/updates cannot set them.
grant select on public.story_uploads to service_role;
grant update (mux_upload_id, mux_asset_id) on public.story_uploads to service_role;

alter table public.stories add column media_paths text[]
  check (cardinality(media_paths) between 1 and 20);
alter table public.stories add column note text check (char_length(note) <= 280);
-- Submitted metadata remains immutable except for 0004's title-only UPDATE.
grant insert (id, created_by, story_type, title, note, media_paths)
  on public.stories to authenticated;
grant insert (story_id, bookshelf_id) on public.story_bookshelves to authenticated;

create function private.is_current_user_bookshelf_reader(target_bookshelf_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bookshelf_members m
    where m.bookshelf_id = target_bookshelf_id and m.user_id = auth.uid()
      and m.role = 'reader' and m.status = 'active'
  );
$$;

create policy "Readers can reserve their own uploads" on public.story_uploads
  for insert to authenticated with check (
    reader_id = auth.uid() and private.is_current_user_bookshelf_reader(bookshelf_id)
  );
create policy "Readers can read their own active upload reservations" on public.story_uploads
  for select to authenticated using (
    reader_id = auth.uid() and private.is_current_user_bookshelf_reader(bookshelf_id)
    and (expires_at > now() or exists (select 1 from public.stories s where s.id = story_uploads.id))
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('story-media', 'story-media', false, 52428800, array['video/mp4'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function private.can_write_story_media(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select object_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9]{4}\.mp4$'
    and exists (
      select 1 from public.story_uploads u
      where u.bookshelf_id::text = split_part(object_name, '/', 1)
        and u.id::text = split_part(object_name, '/', 2)
        and u.reader_id = auth.uid()
        and u.expires_at > now()
        and private.is_current_user_bookshelf_reader(u.bookshelf_id)
        -- Publishing freezes every object under this reservation, including
        -- paths that were not included in the published media_paths array.
        and not exists (select 1 from public.stories s where s.id = u.id)
    );
$$;

create function private.can_read_story_media(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select object_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9]{4}\.mp4$'
    and exists (
      select 1 from public.story_uploads u
      where u.bookshelf_id::text = split_part(object_name, '/', 1)
        and u.id::text = split_part(object_name, '/', 2)
        and private.is_current_user_bookshelf_member(u.bookshelf_id)
        and (
          (u.reader_id = auth.uid() and u.expires_at > now() and private.is_current_user_bookshelf_reader(u.bookshelf_id))
          or private.can_current_user_access_story(u.id)
        )
    );
$$;

-- Hosted Storage already enables RLS; postgres need not own this table.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'storage.objects'::regclass) then
    alter table storage.objects enable row level security;
  end if;
exception when insufficient_privilege then
  null;
end;
$$;
-- Restrictive companions prevent another bucket's broad permissive policies
-- from accidentally opening this bucket. Other buckets keep their own rules.
create policy "story media read boundary" on storage.objects as restrictive
  for select to authenticated using (bucket_id <> 'story-media' or private.can_read_story_media(name));
create policy "story media insert boundary" on storage.objects as restrictive
  for insert to authenticated with check (bucket_id <> 'story-media' or private.can_write_story_media(name));
create policy "story media update boundary" on storage.objects as restrictive
  for update to authenticated
  using (bucket_id <> 'story-media' or private.can_write_story_media(name))
  with check (bucket_id <> 'story-media' or private.can_write_story_media(name));
create policy "story media delete boundary" on storage.objects as restrictive
  for delete to authenticated using (bucket_id <> 'story-media' or private.can_write_story_media(name));
create policy "story media anon boundary" on storage.objects as restrictive
  for all to anon using (bucket_id <> 'story-media') with check (bucket_id <> 'story-media');

create policy "members can read authorized story media" on storage.objects
  for select to authenticated using (bucket_id = 'story-media' and private.can_read_story_media(name));
create policy "owning Readers can insert story media" on storage.objects
  for insert to authenticated with check (bucket_id = 'story-media' and private.can_write_story_media(name));
create policy "owning Readers can update story media" on storage.objects
  for update to authenticated
  using (bucket_id = 'story-media' and private.can_write_story_media(name))
  with check (bucket_id = 'story-media' and private.can_write_story_media(name));
create policy "owning Readers can delete story media" on storage.objects
  for delete to authenticated using (bucket_id = 'story-media' and private.can_write_story_media(name));

create function private.can_publish_story_upload(target_id uuid, paths text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(cardinality(paths) between 1 and 20, false) and exists (
    select 1 from public.story_uploads u
    where u.id = target_id and u.reader_id = auth.uid()
      and u.expires_at > now()
      and private.is_current_user_bookshelf_reader(u.bookshelf_id)
      and not exists (
        select 1 from unnest(paths) with ordinality as p(path, position)
        where p.path is null
          or p.path <> u.bookshelf_id::text || '/' || u.id::text || '/' || lpad((p.position - 1)::text, 4, '0') || '.mp4'
          or not exists (select 1 from storage.objects o where o.bucket_id = 'story-media' and o.name = p.path)
      )
  );
$$;

create function private.can_link_story_upload(target_id uuid, target_bookshelf_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.story_uploads u
    where u.id = target_id and u.bookshelf_id = target_bookshelf_id
      and u.reader_id = auth.uid() and private.is_current_user_bookshelf_reader(u.bookshelf_id)
      and exists (select 1 from public.stories s where s.id = u.id and s.created_by = auth.uid())
  );
$$;

create policy "Readers can publish complete owned uploads" on public.stories
  for insert to authenticated with check (
    created_by = auth.uid() and story_type = 'personal' and note is null
    and private.can_publish_story_upload(id, media_paths)
  );
create policy "Readers can link uploads only to their reserved Bookshelf" on public.story_bookshelves
  for insert to authenticated with check (private.can_link_story_upload(story_id, bookshelf_id));

-- Both API functions run as the caller, with the same column grants and RLS
-- as direct client writes; neither uses a service-role client or bypasses RLS.
create function public.begin_story_upload(target_bookshelf_id uuid, target_submission_id text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare upload_id uuid;
begin
  insert into public.story_uploads (reader_id, bookshelf_id, submission_id)
    values (auth.uid(), target_bookshelf_id, target_submission_id)
    on conflict (reader_id, submission_id) do nothing;
  select id into upload_id from public.story_uploads
    where reader_id = auth.uid() and submission_id = target_submission_id
      and bookshelf_id = target_bookshelf_id;
  if upload_id is null then raise exception 'Upload unavailable' using errcode = '42501'; end if;
  return upload_id;
end;
$$;

create function public.publish_story_upload(target_upload_id uuid, target_media_paths text[], story_title text default null, story_note text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare shelf_id uuid;
begin
  select bookshelf_id into shelf_id from public.story_uploads
    where id = target_upload_id and expires_at > now();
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

-- Metadata only: removing Storage objects/bytes requires a scheduled job using
-- the Storage API (later work). Never delete storage.objects rows directly.
create function private.cleanup_expired_story_uploads()
returns bigint language plpgsql security definer set search_path = '' as $$
declare removed bigint;
begin
  delete from public.story_uploads u
    where u.expires_at <= now()
      and not exists (select 1 from public.stories s where s.id = u.id);
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function private.cleanup_expired_story_uploads() from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.cleanup_expired_story_uploads() to service_role;

revoke all on function private.is_current_user_bookshelf_reader(uuid),
  private.can_write_story_media(text), private.can_read_story_media(text),
  private.can_publish_story_upload(uuid, text[]), private.can_link_story_upload(uuid, uuid)
  from public, anon;
grant execute on function private.is_current_user_bookshelf_reader(uuid),
  private.can_write_story_media(text), private.can_read_story_media(text),
  private.can_publish_story_upload(uuid, text[]), private.can_link_story_upload(uuid, uuid)
  to authenticated;
revoke all on function public.begin_story_upload(uuid, text), public.publish_story_upload(uuid, text[], text, text)
  from public, anon;
grant execute on function public.begin_story_upload(uuid, text), public.publish_story_upload(uuid, text[], text, text)
  to authenticated;
