-- Carry the Reader's Book Reading / Personal Story selection onto the finished
-- Story. The new optional arguments default to the previous behavior, so older
-- callers (including publish_story_upload) keep publishing 'personal' Stories.
-- Mux-path Stories (finalize_mux_story_upload) are unchanged and stay 'personal'.
-- Cover URLs and notes are never accepted here.

-- Drop the five-argument signature so the defaults cannot create an ambiguous overload.
drop function if exists public.publish_story_upload_to_bookshelves(uuid, text[], uuid[], text, text);

create function public.publish_story_upload_to_bookshelves(
  target_upload_id uuid,
  target_media_paths text[],
  target_bookshelf_ids uuid[],
  story_title text default null,
  story_note text default null,
  story_type text default 'personal',
  story_book_title text default null,
  story_author text default null,
  story_prompt text default null
)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare
  reserved_bookshelf_id uuid;
  existing_story_creator uuid;
  requested_bookshelf_id uuid;
  linked_bookshelf_ids uuid[];
  clean_story_type text := coalesce(nullif(pg_catalog.btrim(story_type), ''), 'personal');
  clean_book_title text;
  clean_author text;
  clean_prompt text;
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

  -- Selection metadata is validated after every authorization check. Control
  -- characters and runs of whitespace collapse to one space, mirroring the
  -- display normalization used by 0017.
  if clean_story_type not in ('book-reading', 'personal') then
    raise exception 'Story type unavailable' using errcode = '22023';
  end if;
  if clean_story_type = 'book-reading' then
    clean_book_title := nullif(pg_catalog.btrim(
      pg_catalog.regexp_replace(story_book_title, '[[:cntrl:][:space:]]+', ' ', 'g')), '');
    clean_author := nullif(pg_catalog.btrim(
      pg_catalog.regexp_replace(story_author, '[[:cntrl:][:space:]]+', ' ', 'g')), '');
  else
    clean_prompt := nullif(pg_catalog.btrim(
      pg_catalog.regexp_replace(story_prompt, '[[:cntrl:][:space:]]+', ' ', 'g')), '');
  end if;
  if pg_catalog.char_length(clean_book_title) > 200
     or pg_catalog.char_length(clean_author) > 120
     or pg_catalog.char_length(clean_prompt) > 200 then
    raise exception 'Story details are too long' using errcode = '22023';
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
    -- A retry with a different title or selection is ignored on purpose: the
    -- first published metadata wins, and Readers change titles through the
    -- title update path.
    insert into public.stories (id, created_by, story_type, title, book_title, author, prompt, media_paths)
      values (target_upload_id, auth.uid(), clean_story_type, story_title,
              clean_book_title, clean_author, clean_prompt, target_media_paths);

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

revoke all on function public.publish_story_upload_to_bookshelves(uuid, text[], uuid[], text, text, text, text, text, text) from public, anon;
grant execute on function public.publish_story_upload_to_bookshelves(uuid, text[], uuid[], text, text, text, text, text, text) to authenticated;
