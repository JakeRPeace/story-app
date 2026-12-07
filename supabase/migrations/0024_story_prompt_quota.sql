-- Shared per-user quota for Gemini story prompts.
-- Direct table access is denied. Only consume_story_prompt_quota() writes rows,
-- and it records the caller from auth.uid().

create table public.story_prompt_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);

create index story_prompt_requests_user_created_idx
  on public.story_prompt_requests (user_id, created_at);

alter table public.story_prompt_requests enable row level security;
alter table public.story_prompt_requests force row level security;
revoke all on table public.story_prompt_requests from public, anon, authenticated;
grant all on table public.story_prompt_requests to service_role;
revoke all on sequence public.story_prompt_requests_id_seq from public, anon, authenticated;
grant all on sequence public.story_prompt_requests_id_seq to service_role;

comment on table public.story_prompt_requests is
  'Per-user Gemini story-prompt quota events. No client policies; consume_story_prompt_quota() is the only writer.';

create function public.consume_story_prompt_quota()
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
  minute_limit constant integer := 10;
  daily_limit constant integer := 40;
begin
  if caller is null then
    raise exception 'Sign-in required' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('story-prompt:' || caller::text, 0));

  delete from public.story_prompt_requests r
  where r.user_id = caller
    and r.created_at < rate_now - interval '48 hours';

  select count(*) into minute_count
  from public.story_prompt_requests r
  where r.user_id = caller
    and r.created_at > rate_now - interval '60 seconds';
  if minute_count >= minute_limit then
    return pg_catalog.jsonb_build_object('allowed', false, 'reason', 'minute');
  end if;

  select count(*) into daily_count
  from public.story_prompt_requests r
  where r.user_id = caller
    and r.created_at > rate_now - interval '24 hours';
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
  'Records one story-prompt request for auth.uid(). Allows 10 per 60 seconds and 40 per 24 hours.';
