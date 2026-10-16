-- Only the Reader who created a Story may update its title. Column grants
-- prevent clients from changing any other Story metadata.
-- Enforce Garnet's 60-character cap for new/updated rows without rejecting
-- existing longer titles during migration. App reads sanitize legacy titles.
alter table public.stories
  add constraint stories_title_length check (char_length(title) <= 60) not valid;

revoke update on table public.stories from public, anon, authenticated;
revoke update (id, created_by, story_type, title, author, prompt, created_at)
  on table public.stories from public, anon, authenticated;
grant update (title) on table public.stories to authenticated;

create policy "owning Readers can update Story titles"
  on public.stories
  for update
  to authenticated
  using (
    created_by = auth.uid()
    and exists (
      select 1
      from public.story_bookshelves as sb
      join public.bookshelf_members as bm
        on bm.bookshelf_id = sb.bookshelf_id
      where sb.story_id = stories.id
        and bm.user_id = auth.uid()
        and bm.role = 'reader'
        and bm.status = 'active'
    )
  )
  with check (
    created_by = auth.uid()
    and exists (
      select 1
      from public.story_bookshelves as sb
      join public.bookshelf_members as bm
        on bm.bookshelf_id = sb.bookshelf_id
      where sb.story_id = stories.id
        and bm.user_id = auth.uid()
        and bm.role = 'reader'
        and bm.status = 'active'
    )
  );
