-- Synthetic preview only. P-09: a shelf owner records as the Story's creator.
-- Keep Reader visibility and 0010 direct INSERT lockdown; creator edits remain owner-only.
create function private.can_current_user_record_to_bookshelf(target_bookshelf_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    exists (select 1 from public.bookshelves b where b.id = target_bookshelf_id and b.owner_id = auth.uid())
    or private.is_current_user_bookshelf_reader(target_bookshelf_id)
  );
$$;
revoke all on function private.can_current_user_record_to_bookshelf(uuid) from public, anon;
grant execute on function private.can_current_user_record_to_bookshelf(uuid) to authenticated;

alter policy "Readers can reserve their own uploads" on public.story_uploads
  with check (reader_id = auth.uid() and private.can_current_user_record_to_bookshelf(bookshelf_id));
alter policy "Readers can read their own active upload reservations" on public.story_uploads
  using (reader_id = auth.uid() and private.can_current_user_record_to_bookshelf(bookshelf_id)
    and (expires_at > now() or exists (select 1 from public.stories s where s.id = story_uploads.id)));

create or replace function private.can_write_story_media(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select object_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/00[0-1][0-9]\.mp4$'
    and exists (
      select 1 from public.story_uploads u
      where u.bookshelf_id::text = split_part(object_name, '/', 1)
        and u.id::text = split_part(object_name, '/', 2)
        and u.reader_id = auth.uid() and u.expires_at > now()
        and private.can_current_user_record_to_bookshelf(u.bookshelf_id)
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
            and private.can_current_user_record_to_bookshelf(u.bookshelf_id))
          or private.can_current_user_access_story(u.id)
        )
    );
$$;

create or replace function private.can_publish_story_upload(target_id uuid, paths text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(cardinality(paths) between 1 and 20, false) and exists (
    select 1 from public.story_uploads u
    where u.id = target_id and u.reader_id = auth.uid() and u.expires_at > now()
      and private.can_current_user_record_to_bookshelf(u.bookshelf_id)
      and not exists (select 1 from public.story_deletions d where d.story_id = u.id)
      and not exists (
        select 1 from unnest(paths) with ordinality as p(path, position)
        where p.path is null
          or p.path <> u.bookshelf_id::text || '/' || u.id::text || '/' || lpad((p.position - 1)::text, 4, '0') || '.mp4'
          or not exists (select 1 from storage.objects o where o.bucket_id = 'story-media' and o.name = p.path)
      )
  );
$$;

create or replace function public.publish_story_upload_to_bookshelves(
  target_upload_id uuid,
  target_media_paths text[],
  target_bookshelf_ids uuid[],
  story_title text default null,
  story_note text default null
)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare
  reserved_bookshelf_id uuid;
  existing_story_creator uuid;
  requested_bookshelf_id uuid;
  linked_bookshelf_ids uuid[];
begin
  if auth.uid() is null then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;

  -- This helper locks only a reservation owned by auth.uid() and checks expiry
  -- after the lock is acquired.
  reserved_bookshelf_id := private.lock_story_upload_reservation(target_upload_id);
  if reserved_bookshelf_id is null then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;
  if not coalesce(pg_catalog.cardinality(target_media_paths) between 1 and 20, false) then
    raise exception 'Story must have between 1 and 20 segments' using errcode = '23514';
  end if;

  -- Match deletion's Story-row lock so a pending deletion cannot race a retry.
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

  select s.created_by into existing_story_creator
    from public.stories s where s.id = target_upload_id;
  if found then
    -- Retries may address any subset of the original destination set, but may
    -- never add a new link. A removed link still counts as part of that set.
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
    -- SECURITY DEFINER bypasses RLS, so repeat 0006's Stories INSERT checks
    -- explicitly.
    -- A retry with a different title is ignored on purpose: the first published
    -- title wins, and Readers change titles through the title update path.
    insert into public.stories (id, created_by, story_type, title, media_paths)
      values (target_upload_id, auth.uid(), 'personal', story_title, target_media_paths);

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

create or replace function public.publish_story_upload(
  target_upload_id uuid,
  target_media_paths text[],
  story_title text default null,
  story_note text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  reserved_bookshelf_id uuid;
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

  -- Keep the same lock order and deletion check as the multi-Bookshelf RPC.
  perform 1 from public.stories s where s.id = target_upload_id for update;
  if exists (select 1 from public.story_deletions d where d.story_id = target_upload_id)
     or not private.can_current_user_record_to_bookshelf(reserved_bookshelf_id)
     or not private.can_publish_story_upload(target_upload_id, target_media_paths) then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;

  -- Keep story_note in the RPC signature for compatibility; preview notes
  -- stay on the device.
  perform public.publish_story_upload_to_bookshelves(
    target_upload_id,
    target_media_paths,
    array[reserved_bookshelf_id],
    story_title,
    story_note
  );
  return target_upload_id;
end;
$$;

-- A Parent who records is the Reader-owner of that Story. Ownership alone
-- never lets a Parent edit a Story made by someone else; removed Readers
-- still need a currently recordable, active link for creator edits.
alter policy "owning Readers can update Story titles" on public.stories
  using (
    created_by = auth.uid() and exists (
      select 1 from public.story_bookshelves sb
      where sb.story_id = stories.id and sb.removed_at is null
        and private.can_current_user_record_to_bookshelf(sb.bookshelf_id)
    )
  )
  with check (
    created_by = auth.uid() and exists (
      select 1 from public.story_bookshelves sb
      where sb.story_id = stories.id and sb.removed_at is null
        and private.can_current_user_record_to_bookshelf(sb.bookshelf_id)
    )
  );
