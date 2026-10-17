-- Allow an owning Reader to publish one Story to several active Reader Bookshelves.
-- The older four-argument publish_story_upload RPC remains available unchanged.

create or replace function private.can_link_story_upload(target_id uuid, target_bookshelf_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.story_uploads u
    where u.id = target_id
      and u.reader_id = auth.uid()
      and not exists (select 1 from public.story_deletions d where d.story_id = target_id)
      and private.is_current_user_bookshelf_reader(target_bookshelf_id)
      and exists (
        select 1 from public.stories s
        where s.id = u.id and s.created_by = auth.uid()
      )
  );
$$;

drop policy "Readers can link uploads only to their reserved Bookshelf" on public.story_bookshelves;
create policy "Readers can link own uploads to active Reader Bookshelves" on public.story_bookshelves
  for insert to authenticated with check (private.can_link_story_upload(story_id, bookshelf_id));

create function public.publish_story_upload_to_bookshelves(
  target_upload_id uuid,
  target_media_paths text[],
  target_bookshelf_ids uuid[],
  story_title text default null,
  story_note text default null
)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  reserved_bookshelf_id uuid;
  target_bookshelf_id uuid;
begin
  reserved_bookshelf_id := private.lock_story_upload_reservation(target_upload_id);
  if reserved_bookshelf_id is null then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;

  if not coalesce(cardinality(target_media_paths) between 1 and 20, false) then
    raise exception 'Story must have between 1 and 20 segments' using errcode = '23514';
  end if;
  if target_bookshelf_ids is null
     or cardinality(target_bookshelf_ids) = 0
     or not coalesce(reserved_bookshelf_id = any(target_bookshelf_ids), false)
     or exists (
       select 1
       from unnest(target_bookshelf_ids) as requested(bookshelf_id)
       where requested.bookshelf_id is null
          or not private.is_current_user_bookshelf_reader(requested.bookshelf_id)
     )
     or not private.can_publish_story_upload(target_upload_id, target_media_paths) then
    raise exception 'Upload unavailable' using errcode = '42501';
  end if;

  -- Keep story_note for RPC compatibility; preview notes stay on the device.
  -- A unique_violation handler keeps a retry idempotent under RLS.
  begin
    insert into public.stories (id, created_by, story_type, title, note, media_paths)
      values (target_upload_id, auth.uid(), 'personal', story_title, null, target_media_paths);
  exception when unique_violation then null;
  end;

  for target_bookshelf_id in
    select distinct requested.bookshelf_id
    from unnest(target_bookshelf_ids) as requested(bookshelf_id)
    order by requested.bookshelf_id
  loop
    begin
      insert into public.story_bookshelves (story_id, bookshelf_id)
        values (target_upload_id, target_bookshelf_id);
    exception when unique_violation then null;
    end;
  end loop;

  return target_upload_id;
end;
$$;

revoke all on function public.publish_story_upload_to_bookshelves(uuid, text[], uuid[], text, text) from public, anon;
grant execute on function public.publish_story_upload_to_bookshelves(uuid, text[], uuid[], text, text) to authenticated;
