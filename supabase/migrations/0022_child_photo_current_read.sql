-- Only the current child photo is readable. A replaced object stays in the
-- bucket until story-cleanup removes it, and nobody can select it.

create or replace function private.can_read_child_photo(object_name text)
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
      and c.photo_path = object_name
      and m.user_id = caller_id
      and m.status = 'active'
      and (
        (m.role = 'parent' and b.owner_id = caller_id and c.owner_id = caller_id)
        or m.role = 'reader'
      )
  );
end;
$$;

revoke all on function private.can_read_child_photo(text) from public, anon;
grant execute on function private.can_read_child_photo(text) to authenticated;
