-- Parent onboarding data and secure Bookshelf creation. Child identity is kept
-- separate from the Bookshelf so avatar/profile fields have a clear owner.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (
    display_name = btrim(display_name)
    and char_length(display_name) between 1 and 80
  ),
  avatar_key text check (avatar_key is null or avatar_key in ('flower', 'leaf', 'bird', 'book')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.children (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  bookshelf_id uuid not null unique references public.bookshelves (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  avatar_key text check (avatar_key is null or avatar_key in ('flower', 'leaf', 'bird', 'book')),
  created_at timestamptz not null default now()
);

-- Keep compatibility with existing Bookshelf rows and seed fixtures while
-- giving the new app a normalized Child record. Names are immutable in this
-- onboarding slice; a later edit flow must update both records atomically.
insert into public.children (owner_id, bookshelf_id, name)
select b.owner_id, b.id, coalesce(nullif(btrim(b.child_name), ''), 'Your child')
from public.bookshelves b
on conflict (bookshelf_id) do nothing;

-- Preserve a useful display name for existing accounts that already supplied
-- one during the internal preview. Accounts without one complete setup in-app.
insert into public.profiles (user_id, display_name)
select u.id, btrim(u.raw_user_meta_data ->> 'display_name')
from auth.users u
where nullif(btrim(u.raw_user_meta_data ->> 'display_name'), '') is not null
  and char_length(btrim(u.raw_user_meta_data ->> 'display_name')) <= 80
on conflict (user_id) do nothing;

alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.children enable row level security;
alter table public.children force row level security;

revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.children from public, anon, authenticated;
grant select, insert, update on table public.profiles to authenticated;
grant select on table public.children to authenticated;

-- Profile policy queries run under the caller's RLS context. Resolve the
-- Parent-to-Reader relationship in a narrow definer helper so the profile
-- policy does not depend on the caller being able to read Reader membership
-- rows directly.
create function private.can_current_user_read_reader_profile(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.bookshelves b
    join public.bookshelf_members m on m.bookshelf_id = b.id
    where b.owner_id = auth.uid()
      and m.user_id = target_user_id
      and m.role = 'reader'
      and m.status = 'active'
  );
$$;
revoke all on function private.can_current_user_read_reader_profile(uuid) from public, anon;
grant execute on function private.can_current_user_read_reader_profile(uuid) to authenticated;

create policy "people read their own profile and shared Readers"
  on public.profiles
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or private.can_current_user_read_reader_profile(user_id)
  );

create policy "people insert their own profile"
  on public.profiles
  for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "people update their own profile"
  on public.profiles
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Bookshelf members read its Child"
  on public.children
  for select
  to authenticated
  using (private.is_current_user_bookshelf_member(bookshelf_id));

-- A Parent account is created by completing a profile and creating its first
-- Bookshelf; role remains contextual to each Bookshelf.
create function public.create_child_bookshelf(target_child_name text, target_avatar_key text default null)
returns table (bookshelf_id uuid, child_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  clean_name text := regexp_replace(btrim(coalesce(target_child_name, '')), '[[:space:]]+', ' ', 'g');
  new_bookshelf_id uuid;
  new_child_id uuid;
begin
  if caller_id is null then
    raise exception 'Could not create this Bookshelf' using errcode = '42501';
  end if;
  if char_length(clean_name) < 1 or char_length(clean_name) > 60 then
    raise exception 'Enter a Child name to create this Bookshelf' using errcode = '22023';
  end if;
  if target_avatar_key is not null and target_avatar_key not in ('flower', 'leaf', 'bird', 'book') then
    raise exception 'Choose an available avatar' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.user_id = caller_id) then
    raise exception 'Complete your profile before creating a Bookshelf' using errcode = '42501';
  end if;

  insert into public.bookshelves (owner_id, child_name)
  values (caller_id, clean_name)
  returning id into new_bookshelf_id;

  insert into public.children (owner_id, bookshelf_id, name, avatar_key)
  values (caller_id, new_bookshelf_id, clean_name, target_avatar_key)
  returning id into new_child_id;

  insert into public.bookshelf_members (bookshelf_id, user_id, role, status)
  values (new_bookshelf_id, caller_id, 'parent', 'active');

  return query select new_bookshelf_id, new_child_id;
end;
$$;

-- Sharing adds only availability links. The original Story and its media paths
-- remain unchanged, and a pending deletion cannot be made visible again.
create function public.share_stories_with_owned_bookshelf(
  target_source_bookshelf_id uuid,
  target_bookshelf_id uuid,
  target_story_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  linked_count integer := 0;
  requested_count integer;
  distinct_count integer;
begin
  if caller_id is null
     or target_source_bookshelf_id = target_bookshelf_id
     or not exists (
       select 1 from public.bookshelves b
       where b.id = target_source_bookshelf_id and b.owner_id = caller_id
     )
     or not exists (
       select 1 from public.bookshelves b
       where b.id = target_bookshelf_id and b.owner_id = caller_id
     ) then
    raise exception 'These Stories are not available to add' using errcode = '42501';
  end if;

  if target_story_ids is null then
    raise exception 'Choose Stories to add' using errcode = '22023';
  end if;
  requested_count := cardinality(target_story_ids);
  if requested_count > 100 then
    raise exception 'Choose fewer Stories to add' using errcode = '22023';
  end if;
  if requested_count = 0 then return 0; end if;

  select count(distinct item.story_id)::integer into distinct_count
  from unnest(target_story_ids) as item(story_id);
  if distinct_count <> requested_count or exists (
    select 1 from unnest(target_story_ids) as item(story_id) where item.story_id is null
  ) then
    raise exception 'These Stories are not available to add' using errcode = '22023';
  end if;

  -- Match Story-deletion RPC lock ordering, then recheck the source link.
  perform s.id from public.stories s
  where s.id = any(target_story_ids)
  order by s.id
  for update;

  if (
    select count(*) from public.stories s
    join public.story_bookshelves sb on sb.story_id = s.id
      and sb.bookshelf_id = target_source_bookshelf_id and sb.removed_at is null
    where s.id = any(target_story_ids)
      and not exists (select 1 from public.story_deletions d where d.story_id = s.id)
  ) <> requested_count then
    raise exception 'These Stories are not available to add' using errcode = '42501';
  end if;

  insert into public.story_bookshelves (story_id, bookshelf_id)
  select requested.story_id, target_bookshelf_id
  from unnest(target_story_ids) as requested(story_id)
  on conflict (story_id, bookshelf_id) do update
    set removed_at = null
    where story_bookshelves.removed_at is not null;
  get diagnostics linked_count = row_count;
  return linked_count;
end;
$$;

revoke all on function public.create_child_bookshelf(text, text) from public, anon;
revoke all on function public.share_stories_with_owned_bookshelf(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.create_child_bookshelf(text, text) to authenticated;
grant execute on function public.share_stories_with_owned_bookshelf(uuid, uuid, uuid[]) to authenticated;
