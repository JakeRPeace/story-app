create or replace function public.list_my_story_deletions()
returns table (
  story_id pg_catalog.uuid,
  title pg_catalog.text,
  requested_at pg_catalog.timestamptz,
  restore_until pg_catalog.timestamptz
)
language sql stable security definer set search_path = '' as $$
  select s.id,
    coalesce(
      nullif(pg_catalog.btrim(pg_catalog.left(
        pg_catalog.btrim(pg_catalog.regexp_replace(s.title, '[[:cntrl:][:space:]]+', ' ', 'g')), 60
      )), ''),
      case when s.story_type = 'personal' then
        nullif(pg_catalog.btrim(pg_catalog.left(
          pg_catalog.btrim(pg_catalog.regexp_replace(s.prompt, '[[:cntrl:][:space:]]+', ' ', 'g')), 60
        )), '')
      else
        nullif(pg_catalog.btrim(pg_catalog.left(
          pg_catalog.btrim(pg_catalog.regexp_replace(s.book_title, '[[:cntrl:][:space:]]+', ' ', 'g')), 60
        )), '')
      end,
      'Untitled Story'
    )::pg_catalog.text,
    d.requested_at,
    d.requested_at + pg_catalog.interval '720 hours'
  from public.story_deletions d
  join public.stories s on s.id = d.story_id
  where auth.uid() is not null
    and d.requested_by = auth.uid()
    and s.created_by = auth.uid()
    and d.reason = 'story_deleted'
    and d.status in ('pending', 'failed')
    and d.claimed_at is null
    and (d.lease_until is null or d.lease_until <= pg_catalog.now())
    and d.requested_at + pg_catalog.interval '720 hours' > pg_catalog.now()
  order by d.requested_at desc, s.id;
$$;

revoke all on function public.list_my_story_deletions() from public, anon, service_role;
grant execute on function public.list_my_story_deletions() to authenticated;
