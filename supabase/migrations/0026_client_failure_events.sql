-- Client failure events: ids-only remote diagnostics for hosted preview/TestFlight.
-- Clients insert only through report_client_failure(). Authenticated/anon cannot read rows.
-- Operators poll with the service role. Retention is fourteen days.

create table public.client_failure_events (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  at timestamptz not null default now(),
  actor_id uuid references auth.users (id) on delete set null,
  install_id uuid,
  source text not null,
  phase text,
  code text,
  http_status integer,
  message text not null default '',
  platform text,
  app_version text
);

create index client_failure_events_at_idx on public.client_failure_events (at desc);
create index client_failure_events_actor_at_idx on public.client_failure_events (actor_id, at desc);
create index client_failure_events_install_at_idx on public.client_failure_events (install_id, at desc);

alter table public.client_failure_events enable row level security;
alter table public.client_failure_events force row level security;
revoke all on table public.client_failure_events from public, anon, authenticated;
grant select, insert, delete on table public.client_failure_events to service_role;

comment on table public.client_failure_events is
  'Ids-only client failure breadcrumbs. No titles, names, emails, URLs, or media paths. Service-role read; report_client_failure() is the only writer.';

create or replace function private.sanitize_client_failure_text(value text, max_len integer)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  cleaned text;
begin
  if value is null then
    return '';
  end if;
  cleaned := value;
  -- Drop URLs, emails, and absolute paths before length clipping.
  -- Keep '-' at the end of character classes so it is literal, not a range.
  cleaned := regexp_replace(cleaned, '[[:alpha:]][[:alnum:].+-]*://[^[:space:]]+', '[redacted]', 'gi');
  cleaned := regexp_replace(cleaned, '[[:alnum:]._%+-]+@[[:alnum:].-]+', '[redacted]', 'gi');
  cleaned := regexp_replace(cleaned, '(^|[[:space:]])(/[^[:space:]]+)', E'\\1[redacted]', 'g');
  cleaned := regexp_replace(cleaned, '[^[:print:][:space:]]', ' ', 'g');
  cleaned := btrim(cleaned);
  if char_length(cleaned) > max_len then
    cleaned := left(cleaned, max_len);
  end if;
  return cleaned;
end;
$$;

revoke all on function private.sanitize_client_failure_text(text, integer) from public, anon, authenticated;
grant execute on function private.sanitize_client_failure_text(text, integer) to service_role;

create or replace function public.report_client_failure(
  p_source text,
  p_phase text default null,
  p_code text default null,
  p_http_status integer default null,
  p_message text default null,
  p_platform text default null,
  p_app_version text default null,
  p_install_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  rate_now timestamptz := now();
  recent_count bigint;
  hour_limit constant integer := 60;
  allowed_sources constant text[] := array[
    'library.remote',
    'library.local',
    'auth.load',
    'auth.refresh',
    'error_boundary',
    'unhandled.js',
    'unhandled.promise',
    'story.load',
    'story.media',
    'recording',
    'invite',
    'family',
    'mux',
    'other'
  ];
  source_value text := private.sanitize_client_failure_text(p_source, 64);
  phase_value text := nullif(private.sanitize_client_failure_text(p_phase, 64), '');
  code_value text := nullif(private.sanitize_client_failure_text(p_code, 64), '');
  message_value text := private.sanitize_client_failure_text(p_message, 200);
  platform_value text := nullif(private.sanitize_client_failure_text(p_platform, 16), '');
  version_value text := nullif(private.sanitize_client_failure_text(p_app_version, 32), '');
  event_id uuid;
begin
  if source_value is null or source_value = '' or not (source_value = any (allowed_sources)) then
    raise exception 'Unsupported failure source' using errcode = '22023';
  end if;

  if caller is null and p_install_id is null then
    raise exception 'Sign-in or install id required' using errcode = '42501';
  end if;

  if p_http_status is not null and (p_http_status < 100 or p_http_status > 599) then
    raise exception 'Invalid http status' using errcode = '22023';
  end if;

  if caller is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('client-failure:' || caller::text, 0));
    select count(*) into recent_count
    from public.client_failure_events e
    where e.actor_id = caller
      and e.at > rate_now - interval '60 minutes';
  else
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('client-failure-install:' || p_install_id::text, 0));
    select count(*) into recent_count
    from public.client_failure_events e
    where e.install_id = p_install_id
      and e.at > rate_now - interval '60 minutes';
  end if;

  if recent_count >= hour_limit then
    return null;
  end if;

  insert into public.client_failure_events (
    actor_id, install_id, source, phase, code, http_status, message, platform, app_version
  ) values (
    caller, p_install_id, source_value, phase_value, code_value, p_http_status, message_value, platform_value, version_value
  )
  returning id into event_id;

  return event_id;
end;
$$;

revoke all on function public.report_client_failure(text, text, text, integer, text, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.report_client_failure(text, text, text, integer, text, text, text, uuid)
  to authenticated, anon;

comment on function public.report_client_failure(text, text, text, integer, text, text, text, uuid) is
  'Inserts one ids-only client failure event. Rate-limited to 60/hour per auth user or install id. Clients cannot select rows.';

create or replace function public.purge_client_failure_events(older_than interval default interval '14 days')
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_rows bigint;
begin
  if older_than is null or older_than < interval '1 hour' then
    raise exception 'Retention interval unavailable' using errcode = '22023';
  end if;
  delete from public.client_failure_events
  where at < now() - older_than;
  get diagnostics deleted_rows = row_count;
  return deleted_rows;
end;
$$;

revoke all on function public.purge_client_failure_events(interval) from public, anon, authenticated;
grant execute on function public.purge_client_failure_events(interval) to service_role;

comment on function public.purge_client_failure_events(interval) is
  'Deletes client failure events older than the retention window (default 14 days). Service-role only.';
