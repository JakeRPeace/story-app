-- Revoke future authenticated defaults while preserving 0001's read grants.
alter default privileges for role postgres in schema public
  revoke all on tables from authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from authenticated;

-- Re-assert 0001's authenticated read grants after revoking future defaults.
grant select on table public.bookshelves to authenticated;
grant select on table public.bookshelf_members to authenticated;
grant select on table public.stories to authenticated;
grant select on table public.story_bookshelves to authenticated;
