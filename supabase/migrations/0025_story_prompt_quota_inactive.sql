-- Drop quota rows for deleted or banned accounts, and do not count them.
-- 0024_story_prompt_quota.sql stays as it landed; this replaces the function only.

create or replace function public.consume_story_prompt_quota()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  rate_now timestamptz := pg_catalog.clock_timestamp();
  minute_count bigint;
  daily_count bigint;
  account_active boolean;
  minute_limit constant integer := 10;
  daily_limit constant integer := 40;
begin
  if caller is null then
    raise exception 'Sign-in required' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('story-prompt:' || caller::text, 0));

  select exists (
    select 1
    from auth.users u
    where u.id = caller
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= rate_now)
  ) into account_active;

  delete from public.story_prompt_requests r
  where not exists (
      select 1
      from auth.users u
      where u.id = r.user_id
        and u.deleted_at is null
        and (u.banned_until is null or u.banned_until <= rate_now)
    )
    or (r.user_id = caller and r.created_at < rate_now - interval '48 hours');

  if not account_active then
    return pg_catalog.jsonb_build_object('allowed', false, 'reason', 'inactive');
  end if;

  select count(*) into minute_count
  from public.story_prompt_requests r
  where r.user_id = caller
    and r.created_at > rate_now - interval '60 seconds'
    and exists (
      select 1
      from auth.users u
      where u.id = r.user_id
        and u.deleted_at is null
        and (u.banned_until is null or u.banned_until <= rate_now)
    );
  if minute_count >= minute_limit then
    return pg_catalog.jsonb_build_object('allowed', false, 'reason', 'minute');
  end if;

  select count(*) into daily_count
  from public.story_prompt_requests r
  where r.user_id = caller
    and r.created_at > rate_now - interval '24 hours'
    and exists (
      select 1
      from auth.users u
      where u.id = r.user_id
        and u.deleted_at is null
        and (u.banned_until is null or u.banned_until <= rate_now)
    );
  if daily_count >= daily_limit then
    return pg_catalog.jsonb_build_object('allowed', false, 'reason', 'daily');
  end if;

  insert into public.story_prompt_requests (user_id, created_at)
  values (caller, rate_now);

  return pg_catalog.jsonb_build_object('allowed', true);
end;
$$;

revoke all on function public.consume_story_prompt_quota() from public, anon, authenticated;
grant execute on function public.consume_story_prompt_quota() to authenticated;

comment on function public.consume_story_prompt_quota() is
  'Records one story-prompt request for an active auth.uid(). Allows 10 per 60 seconds and 40 per 24 hours. Deleted or banned accounts are not counted, and their rows are removed.';
