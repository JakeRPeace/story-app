-- Keep the Story media path boundary aligned with the publish RPC's 20 segments.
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

do $$
begin
  if not coalesce((select relrowsecurity from pg_class where oid = 'storage.objects'::regclass), false) then
    raise exception 'storage.objects must have row-level security enabled for Story media policies';
  end if;
end;
$$;

create or replace function private.can_write_story_media(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select object_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/00[0-1][0-9]\.mp4$'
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

create or replace function private.can_read_story_media(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select object_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/00[0-1][0-9]\.mp4$'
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
