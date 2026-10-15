-- Metadata-only first-pass schema. Video files and storage buckets are not
-- created here; any future bucket must be private and member-scoped.

create table public.bookshelves (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  child_name text,
  created_at timestamptz not null default now()
);

create table public.bookshelf_members (
  bookshelf_id uuid not null references public.bookshelves (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('parent', 'reader')),
  status text not null default 'active'
    check (status in ('pending', 'active', 'removed', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  primary key (bookshelf_id, user_id)
);

create table public.stories (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users (id) on delete restrict,
  story_type text not null check (story_type in ('book-reading', 'personal')),
  title text,
  author text,
  prompt text,
  created_at timestamptz not null default now()
);

-- One Story can be available on several Bookshelves without duplicating media.
create table public.story_bookshelves (
  story_id uuid not null references public.stories (id) on delete cascade,
  bookshelf_id uuid not null references public.bookshelves (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, bookshelf_id)
);

-- Store provider identifiers only. Never store upload/playback URLs, tokens,
-- titles, notes, email addresses, or people in this table.
create table public.recordings (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null unique references public.stories (id) on delete cascade,
  mux_upload_id text,
  mux_asset_id text,
  created_at timestamptz not null default now()
);

-- Keep SECURITY DEFINER helpers out of the API-exposed public schema.
create schema private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- SECURITY DEFINER helpers avoid recursive RLS evaluation while deriving
-- access from the caller's auth.uid() and the contextual bookshelf membership.
create or replace function private.is_current_user_bookshelf_member(target_bookshelf_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.bookshelves as b
    where b.id = target_bookshelf_id
      and b.owner_id = auth.uid()
  ) or exists (
    select 1
    from public.bookshelf_members as m
    where m.bookshelf_id = target_bookshelf_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function private.can_current_user_access_story(target_story_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.stories as s
    join public.story_bookshelves as sb on sb.story_id = s.id
    join public.bookshelves as b on b.id = sb.bookshelf_id
    where s.id = target_story_id
      and (
        b.owner_id = auth.uid()
        or exists (
          select 1
          from public.bookshelf_members as m
          where m.bookshelf_id = b.id
            and m.user_id = auth.uid()
            and m.status = 'active'
            and (m.role = 'parent' or s.created_by = auth.uid())
        )
      )
  );
$$;

revoke all on function private.is_current_user_bookshelf_member(uuid) from public, anon;
revoke all on function private.can_current_user_access_story(uuid) from public, anon;
grant execute on function private.is_current_user_bookshelf_member(uuid) to authenticated;
grant execute on function private.can_current_user_access_story(uuid) to authenticated;

alter table public.bookshelves enable row level security;
alter table public.bookshelf_members enable row level security;
alter table public.stories enable row level security;
alter table public.story_bookshelves enable row level security;
alter table public.recordings enable row level security;
alter table public.bookshelves force row level security;
alter table public.bookshelf_members force row level security;
alter table public.stories force row level security;
alter table public.story_bookshelves force row level security;
alter table public.recordings force row level security;

-- No client write policies or write grants are present in this scaffold.
revoke all on table public.bookshelves from anon, authenticated;
revoke all on table public.bookshelf_members from anon, authenticated;
revoke all on table public.stories from anon, authenticated;
revoke all on table public.story_bookshelves from anon, authenticated;
revoke all on table public.recordings from anon, authenticated;
grant select on table public.bookshelves to authenticated;
grant select on table public.bookshelf_members to authenticated;
grant select on table public.stories to authenticated;
grant select on table public.story_bookshelves to authenticated;

create policy "active bookshelf members can read bookshelves"
  on public.bookshelves
  for select
  to authenticated
  using (private.is_current_user_bookshelf_member(id));

create policy "active bookshelf members can read memberships"
  on public.bookshelf_members
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or (
      role = 'parent'
      and private.is_current_user_bookshelf_member(bookshelf_id)
    )
  );

create policy "authorized parents and readers can read allowed stories"
  on public.stories
  for select
  to authenticated
  using (private.can_current_user_access_story(id));

create policy "members can read only story links they can access"
  on public.story_bookshelves
  for select
  to authenticated
  using (
    private.is_current_user_bookshelf_member(bookshelf_id)
    and private.can_current_user_access_story(story_id)
  );

-- recordings intentionally has no client grant or policy. Future server-side
-- playback authorization must check membership before returning a short-lived
-- signed playback token.
