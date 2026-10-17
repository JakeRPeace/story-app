-- Publish a Story only after the Reader chooses its destination Bookshelves.
-- The only story_bookshelves INSERT is in publish_story_upload_to_bookshelves;
-- the four-argument RPC delegates there. Both RPCs lock an unexpired reservation.
-- Authenticated clients have no direct INSERT privilege or INSERT policy.
-- Parent unlink and restore RPCs keep managing links through UPDATEs. An
-- existing Story may retry only with a subset of its original link set.

drop policy "Readers can link uploads only to their reserved Bookshelf" on public.story_bookshelves;
revoke insert on public.story_bookshelves from authenticated;
-- 0006 granted INSERT at column level, which is separate from table INSERT.
revoke insert (story_id, bookshelf_id) on public.story_bookshelves from authenticated;

-- The former helper existed only to authorize 0006's direct INSERT policy.
-- No storage policy or other migration helper uses it.
drop function private.can_link_story_upload(uuid, uuid);

create function public.publish_story_upload_to_bookshelves(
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
       where not private.is_current_user_bookshelf_reader(requested.bookshelf_id)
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
    -- SECURITY DEFINER bypasses RLS, so repeat 0006's stories INSERT policy
    -- checks explicitly and keep Story type and note fixed here.
    -- A retry with a different title is ignored on purpose: the first published
    -- title wins, and Readers change titles through the title update path.
    insert into public.stories (id, created_by, story_type, title, note, media_paths)
      values (target_upload_id, auth.uid(), 'personal', story_title, null, target_media_paths);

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

-- Keep the original RPC contract for existing callers. Its single reserved
-- Bookshelf goes through the same locked, validated publication path above.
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
     or not private.is_current_user_bookshelf_reader(reserved_bookshelf_id)
     or not private.can_publish_story_upload(target_upload_id, target_media_paths) then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;

  -- story_note remains in the RPC signature for compatibility; preview notes
  -- stay on the device and the Story row always receives note = NULL.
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

revoke all on function public.publish_story_upload_to_bookshelves(uuid, text[], uuid[], text, text) from public, anon;
grant execute on function public.publish_story_upload_to_bookshelves(uuid, text[], uuid[], text, text) to authenticated;
revoke all on function public.publish_story_upload(uuid, text[], text, text) from public, anon;
grant execute on function public.publish_story_upload(uuid, text[], text, text) to authenticated;
