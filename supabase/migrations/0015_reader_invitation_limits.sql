-- Rolling send limits and retention for Reader invitations.

create table public.reader_invitation_send_events (
  id bigint generated always as identity primary key,
  invitation_id uuid references public.reader_invitations (id) on delete set null,
  created_by uuid not null,
  recipient_key_hash text not null check (recipient_key_hash ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('create', 'new_batch', 'retry')),
  created_at timestamptz not null default clock_timestamp()
);

create index reader_invitation_send_events_parent_created_idx
  on public.reader_invitation_send_events (created_by, created_at);
create index reader_invitation_send_events_recipient_created_idx
  on public.reader_invitation_send_events (recipient_key_hash, created_at);
create index reader_invitation_send_events_invitation_created_idx
  on public.reader_invitation_send_events (invitation_id, created_at);

alter table public.reader_invitation_send_events enable row level security;
alter table public.reader_invitation_send_events force row level security;
revoke all on table public.reader_invitation_send_events from public, anon, authenticated;
grant all on table public.reader_invitation_send_events to service_role;
revoke all on sequence public.reader_invitation_send_events_id_seq from public, anon, authenticated;
grant all on sequence public.reader_invitation_send_events_id_seq to service_role;

create function public.reader_invitation_recipient_key(email text)
returns text
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  normalized text := pg_catalog.lower(pg_catalog.btrim(email));
  local_part text;
  domain_part text;
  at_position integer;
begin
  at_position := pg_catalog.strpos(normalized, '@');
  if at_position = 0 then return normalized; end if;

  local_part := pg_catalog.substr(normalized, 1, at_position - 1);
  domain_part := pg_catalog.substr(normalized, at_position + 1);
  local_part := pg_catalog.split_part(local_part, '+', 1);
  if domain_part in ('gmail.com', 'googlemail.com') then
    local_part := pg_catalog.replace(local_part, '.', '');
    domain_part := 'gmail.com';
  end if;
  return local_part || '@' || domain_part;
end;
$$;
comment on function public.reader_invitation_recipient_key(text) is
  'Normalizes plus tags for all domains and Gmail dots/Googlemail aliases; other providers may have aliases this key does not recognize.';

create function public.reader_invitation_recipient_key_hash(email text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(public.reader_invitation_recipient_key(email), 'UTF8')),
    'hex'
  );
$$;

revoke all on function public.reader_invitation_recipient_key(text) from public, anon, authenticated;
revoke all on function public.reader_invitation_recipient_key_hash(text) from public, anon, authenticated;
grant execute on function public.reader_invitation_recipient_key(text) to service_role;
grant execute on function public.reader_invitation_recipient_key_hash(text) to service_role;

comment on column public.reader_invitations.resend_window_started_at is
  'Retained for compatibility; 0015 uses send-event timestamps for rolling resend limits.';
comment on column public.reader_invitations.resend_stage_count is
  'Retained for compatibility; 0015 counts new_batch send events for rolling resend limits.';
comment on column public.reader_invitations.last_stage_at is
  'Tracks the most recent send attempt for the invitation cooldown, including retries.';

alter table public.reader_invitations add column closed_at timestamptz;
update public.reader_invitations i
set closed_at = coalesce(
  i.accepted_at,
  i.cancelled_at,
  case when i.status = 'expired' then i.expires_at end,
  now()
)
where i.status in ('accepted', 'declined', 'cancelled', 'expired');

create function public.set_reader_invitation_closed_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if new.status in ('accepted', 'declined', 'cancelled', 'expired') then
      new.closed_at := now();
    elsif new.status = 'pending' then
      new.closed_at := null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.set_reader_invitation_closed_at() from public, anon, authenticated;

create trigger reader_invitations_closed_at_before_update
before update of status on public.reader_invitations
for each row execute function public.set_reader_invitation_closed_at();

-- Lock order for sends: Parent, normalized recipient, then the global Bookshelf
-- create-limit lock. Resends take the first two locks in the same order.
create or replace function public.create_reader_invitation(
  caller_id uuid,
  target_email text,
  target_display_name text,
  target_bookshelf_ids uuid[],
  target_token_hash text
)
returns table (invitation_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
  expiry timestamptz;
  rate_now timestamptz;
  requested_count integer;
  hourly_count bigint;
  daily_count bigint;
  recipient_hourly_count bigint;
  recipient_daily_count bigint;
  v_recipient_key_hash text;
  default_hourly_invitation_limit constant integer := 10;
  default_daily_invitation_limit constant integer := 30;
  default_recipient_hourly_limit constant integer := 2;
  default_recipient_daily_limit constant integer := 3;
  default_bookshelf_daily_limit constant integer := 10;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if caller_id is null or target_email is null or target_email <> lower(btrim(target_email))
     or char_length(target_email) < 3 or char_length(target_email) > 320
     or target_token_hash is null or target_token_hash !~ '^[0-9a-f]{64}$'
     or target_bookshelf_ids is null or cardinality(target_bookshelf_ids) < 1
     or cardinality(target_bookshelf_ids) > 20 then
    raise exception 'Invitation details unavailable' using errcode = '22023';
  end if;
  select count(distinct x.id) into requested_count
  from unnest(target_bookshelf_ids) as x(id);
  if requested_count <> cardinality(target_bookshelf_ids)
     or exists (select 1 from unnest(target_bookshelf_ids) as x(id) where x.id is null)
     or (select count(distinct b.id)
         from public.bookshelves b
         join public.bookshelf_members m on m.bookshelf_id = b.id
         where b.id = any(target_bookshelf_ids) and b.owner_id = caller_id
           and m.user_id = caller_id and m.role = 'parent' and m.status = 'active') <> requested_count then
    raise exception 'Invitation details unavailable' using errcode = '42501';
  end if;

  v_recipient_key_hash := public.reader_invitation_recipient_key_hash(target_email);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller_id::text, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'reader-invitation-recipient:' || v_recipient_key_hash, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('reader-invitation-create-limits', 0));
  rate_now := clock_timestamp();
  expiry := rate_now + interval '7 days';

  update public.reader_invitations i
  set status = 'expired'
  where i.created_by = caller_id and i.email = target_email
    and i.status = 'pending' and i.expires_at <= rate_now;
  if exists (
    select 1 from public.bookshelves b
    join public.bookshelf_members m on m.bookshelf_id = b.id
    join auth.users u on u.id = m.user_id
    where b.id = any(target_bookshelf_ids) and b.owner_id = caller_id
      and lower(u.email) = target_email and m.role = 'reader' and m.status = 'active'
  ) then
    raise exception 'This email already has Reader access to a selected Bookshelf' using errcode = '23505';
  end if;
  if exists (
    select 1 from public.reader_invitations i
    where i.created_by = caller_id and i.email = target_email and i.status = 'pending'
      and i.expires_at > rate_now
  ) then
    raise exception 'A pending invitation already exists for this email. Resend it or wait for it to expire before creating another.' using errcode = '23505';
  end if;

  select count(*) into hourly_count from public.reader_invitation_send_events e
  where e.created_by = caller_id and e.created_at >= rate_now - interval '1 hour';
  if hourly_count >= default_hourly_invitation_limit then
    raise exception 'reader invitation rate limit: hourly' using errcode = 'RL429';
  end if;
  select count(*) into daily_count from public.reader_invitation_send_events e
  where e.created_by = caller_id and e.created_at >= rate_now - interval '24 hours';
  if daily_count >= default_daily_invitation_limit then
    raise exception 'reader invitation rate limit: daily' using errcode = 'RL429';
  end if;
  select count(*) into recipient_hourly_count from public.reader_invitation_send_events e
  where e.recipient_key_hash = v_recipient_key_hash
    and e.created_at >= rate_now - interval '1 hour';
  if recipient_hourly_count >= default_recipient_hourly_limit then
    raise exception 'reader invitation rate limit: recipient_hourly' using errcode = 'RL429';
  end if;
  select count(*) into recipient_daily_count from public.reader_invitation_send_events e
  where e.recipient_key_hash = v_recipient_key_hash
    and e.created_at >= rate_now - interval '24 hours';
  if recipient_daily_count >= default_recipient_daily_limit then
    raise exception 'reader invitation rate limit: recipient_daily' using errcode = 'RL429';
  end if;
  if exists (
    select 1 from unnest(target_bookshelf_ids) as requested(id)
    where (
      select count(*)
      from public.reader_invitation_bookshelves ib
      join public.reader_invitations i on i.id = ib.invitation_id
      where ib.bookshelf_id = requested.id and i.created_at >= rate_now - interval '24 hours'
    ) >= default_bookshelf_daily_limit
  ) then
    raise exception 'reader invitation rate limit: bookshelf' using errcode = 'RL429';
  end if;

  insert into public.reader_invitations as i (created_by, email, display_name, token_hash, expires_at)
  values (caller_id, target_email, nullif(btrim(target_display_name), ''), target_token_hash, expiry)
  returning i.id into new_id;
  insert into public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  select new_id, x.id from unnest(target_bookshelf_ids) as x(id);
  insert into public.reader_invitation_send_events (invitation_id, created_by, recipient_key_hash, kind, created_at)
  values (new_id, caller_id, v_recipient_key_hash, 'create', rate_now);
  return query select new_id, expiry;
end;
$$;

create or replace function public.stage_reader_invitation_resend(
  caller_id uuid,
  target_invitation_id uuid,
  target_token_hash text,
  target_token_ciphertext text
)
returns table (
  email text,
  display_name text,
  staged_token_hash text,
  staged_token_ciphertext text,
  staged_expires_at timestamptz,
  reused boolean,
  staged_created_at timestamptz,
  staged_send_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.reader_invitations%rowtype;
  invite_email text;
  v_recipient_key_hash text;
  rate_now timestamptz;
  next_send_count integer;
  batch_count bigint;
  hourly_count bigint;
  daily_count bigint;
  recipient_hourly_count bigint;
  recipient_daily_count bigint;
  default_staged_sends_per_batch constant integer := 3;
  default_new_batches_per_24_hours constant integer := 5;
  default_parent_hourly_limit constant integer := 10;
  default_parent_daily_limit constant integer := 30;
  default_recipient_hourly_limit constant integer := 2;
  default_recipient_daily_limit constant integer := 3;
  default_send_cooldown constant interval := interval '60 seconds';
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if caller_id is null or not exists (
    select 1 from public.reader_invitations i
    where i.id = target_invitation_id and i.created_by = caller_id
      and exists (select 1 from public.reader_invitation_bookshelves ib where ib.invitation_id = i.id)
      and not exists (
        select 1 from public.reader_invitation_bookshelves ib
        join public.bookshelves b on b.id = ib.bookshelf_id
        where ib.invitation_id = i.id and (b.owner_id <> caller_id or not exists (
          select 1 from public.bookshelf_members m where m.bookshelf_id = b.id
            and m.user_id = caller_id and m.role = 'parent' and m.status = 'active'
        ))
      )
  ) then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller_id::text, 0));
  select i.email into invite_email from public.reader_invitations i
  where i.id = target_invitation_id and i.created_by = caller_id;
  if not found then raise exception 'Invitation unavailable' using errcode = '42501'; end if;
  v_recipient_key_hash := public.reader_invitation_recipient_key_hash(invite_email);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'reader-invitation-recipient:' || v_recipient_key_hash, 0));

  perform public.clear_expired_reader_invitation_resend(target_invitation_id);
  select i.* into invite from public.reader_invitations i
  where i.id = target_invitation_id and i.created_by = caller_id
    and i.status in ('pending', 'expired', 'declined')
    and exists (select 1 from public.reader_invitation_bookshelves ib where ib.invitation_id = i.id)
    and not exists (
      select 1 from public.reader_invitation_bookshelves ib
      join public.bookshelves b on b.id = ib.bookshelf_id
      where ib.invitation_id = i.id and (b.owner_id <> caller_id or not exists (
        select 1 from public.bookshelf_members m where m.bookshelf_id = b.id
          and m.user_id = caller_id and m.role = 'parent' and m.status = 'active'
      ))
    )
  for update;
  if not found then raise exception 'Invitation unavailable' using errcode = '42501'; end if;

  rate_now := clock_timestamp();
  if (invite.last_stage_at is not null and invite.last_stage_at > rate_now - default_send_cooldown)
     or exists (
       select 1 from public.reader_invitation_send_events e
       where e.invitation_id = invite.id and e.created_at > rate_now - default_send_cooldown
     ) then
    raise exception 'reader invitation rate limit: cooldown' using errcode = 'RL429';
  end if;

  select count(*) into hourly_count from public.reader_invitation_send_events e
  where e.created_by = caller_id and e.created_at >= rate_now - interval '1 hour';
  if hourly_count >= default_parent_hourly_limit then
    raise exception 'reader invitation rate limit: hourly' using errcode = 'RL429';
  end if;
  select count(*) into daily_count from public.reader_invitation_send_events e
  where e.created_by = caller_id and e.created_at >= rate_now - interval '24 hours';
  if daily_count >= default_parent_daily_limit then
    raise exception 'reader invitation rate limit: daily' using errcode = 'RL429';
  end if;
  select count(*) into recipient_hourly_count from public.reader_invitation_send_events e
  where e.recipient_key_hash = v_recipient_key_hash
    and e.created_at >= rate_now - interval '1 hour';
  if recipient_hourly_count >= default_recipient_hourly_limit then
    raise exception 'reader invitation rate limit: recipient_hourly' using errcode = 'RL429';
  end if;
  select count(*) into recipient_daily_count from public.reader_invitation_send_events e
  where e.recipient_key_hash = v_recipient_key_hash
    and e.created_at >= rate_now - interval '24 hours';
  if recipient_daily_count >= default_recipient_daily_limit then
    raise exception 'reader invitation rate limit: recipient_daily' using errcode = 'RL429';
  end if;

  if invite.staged_token_hash is not null and invite.staged_expires_at > rate_now
     and coalesce(invite.staged_send_count, 1) < default_staged_sends_per_batch then
    next_send_count := coalesce(invite.staged_send_count, 1) + 1;
    update public.reader_invitations i
    set staged_send_count = next_send_count, last_stage_at = rate_now
    where i.id = invite.id;
    insert into public.reader_invitation_send_events (invitation_id, created_by, recipient_key_hash, kind, created_at)
    values (invite.id, caller_id, v_recipient_key_hash, 'retry', rate_now);
    return query select invite.email, invite.display_name, invite.staged_token_hash,
      invite.staged_token_ciphertext, invite.staged_expires_at, true,
      invite.staged_created_at, next_send_count;
    return;
  end if;

  if target_token_hash is null or target_token_hash !~ '^[0-9a-f]{64}$'
     or target_token_ciphertext is null
     or target_token_hash is not distinct from invite.staged_token_hash then
    raise exception 'Invitation unavailable' using errcode = '22023';
  end if;
  if invite.last_stage_at is not null and invite.last_stage_at > rate_now - default_send_cooldown then
    raise exception 'reader invitation rate limit: cooldown' using errcode = 'RL429';
  end if;
  select count(*) into batch_count from public.reader_invitation_send_events e
  where e.invitation_id = invite.id and e.kind = 'new_batch'
    and e.created_at >= rate_now - interval '24 hours';
  if batch_count >= default_new_batches_per_24_hours then
    raise exception 'reader invitation rate limit: resend' using errcode = 'RL429';
  end if;

  update public.reader_invitations i set staged_token_hash = target_token_hash,
    staged_token_ciphertext = target_token_ciphertext, staged_expires_at = rate_now + interval '7 days',
    staged_created_at = rate_now, last_stage_at = rate_now,
    staged_previous_status = coalesce(invite.staged_previous_status, invite.status),
    staged_send_count = 1, status = 'pending'
  where i.id = invite.id;
  update public.reader_invitation_bookshelves ib set status = 'pending'
  where ib.invitation_id = invite.id and ib.status = 'declined';
  insert into public.reader_invitation_send_events (invitation_id, created_by, recipient_key_hash, kind, created_at)
  values (invite.id, caller_id, v_recipient_key_hash, 'new_batch', rate_now);
  return query select invite.email, invite.display_name, target_token_hash,
    target_token_ciphertext, rate_now + interval '7 days', false, rate_now, 1;
end;
$$;

create or replace function public.discard_staged_reader_invitation_resend(
  caller_id uuid,
  target_invitation_id uuid,
  target_token_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if caller_id is null or not exists (
    select 1 from public.reader_invitations i
    where i.id = target_invitation_id and i.created_by = caller_id
      and exists (select 1 from public.reader_invitation_bookshelves ib where ib.invitation_id = i.id)
      and not exists (
        select 1 from public.reader_invitation_bookshelves ib
        join public.bookshelves b on b.id = ib.bookshelf_id
        where ib.invitation_id = i.id and (b.owner_id <> caller_id or not exists (
          select 1 from public.bookshelf_members m where m.bookshelf_id = b.id
            and m.user_id = caller_id and m.role = 'parent' and m.status = 'active'
        ))
      )
  ) then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if public.clear_expired_reader_invitation_resend(target_invitation_id) then return; end if;
  update public.reader_invitations i set status = coalesce(i.staged_previous_status, 'pending'),
    staged_token_hash = null, staged_token_ciphertext = null, staged_expires_at = null,
    staged_created_at = null, staged_previous_status = null, staged_send_count = null
  where i.id = target_invitation_id and i.created_by = caller_id and i.staged_token_hash = target_token_hash
    and i.status <> 'accepted' and i.staged_send_count = 1
    and exists (select 1 from public.reader_invitation_bookshelves ib where ib.invitation_id = i.id)
    and not exists (
      select 1 from public.reader_invitation_bookshelves ib
      join public.bookshelves b on b.id = ib.bookshelf_id
      where ib.invitation_id = i.id and (b.owner_id <> caller_id or not exists (
        select 1 from public.bookshelf_members m where m.bookshelf_id = b.id
          and m.user_id = caller_id and m.role = 'parent' and m.status = 'active'
      ))
    );
  if not found then raise exception 'Invitation unavailable' using errcode = '42501'; end if;
  delete from public.reader_invitation_send_events e
  where e.id = (
    select newest.id from public.reader_invitation_send_events newest
    where newest.invitation_id = target_invitation_id and newest.kind = 'new_batch'
      and newest.created_at >= clock_timestamp() - interval '15 minutes'
    order by newest.created_at desc, newest.id desc
    limit 1
  );
  update public.reader_invitation_bookshelves ib set status = 'declined'
  where ib.invitation_id = target_invitation_id
    and (select i.status from public.reader_invitations i where i.id = target_invitation_id) = 'declined';
end;
$$;

create function public.release_reader_invitation_send(
  caller_id uuid,
  target_invitation_id uuid,
  target_token_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.reader_invitations%rowtype;
  deleted_event_id bigint;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if caller_id is null or not exists (
    select 1 from public.reader_invitations i
    where i.id = target_invitation_id and i.created_by = caller_id
      and exists (select 1 from public.reader_invitation_bookshelves ib where ib.invitation_id = i.id)
      and not exists (
        select 1 from public.reader_invitation_bookshelves ib
        join public.bookshelves b on b.id = ib.bookshelf_id
        where ib.invitation_id = i.id and (b.owner_id <> caller_id or not exists (
          select 1 from public.bookshelf_members m where m.bookshelf_id = b.id
            and m.user_id = caller_id and m.role = 'parent' and m.status = 'active'
        ))
      )
  ) then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if public.clear_expired_reader_invitation_resend(target_invitation_id) then return false; end if;
  select i.* into invite from public.reader_invitations i
  where i.id = target_invitation_id and i.created_by = caller_id
    and i.status <> 'accepted'
    and exists (select 1 from public.reader_invitation_bookshelves ib where ib.invitation_id = i.id)
    and not exists (
      select 1 from public.reader_invitation_bookshelves ib
      join public.bookshelves b on b.id = ib.bookshelf_id
      where ib.invitation_id = i.id and (b.owner_id <> caller_id or not exists (
        select 1 from public.bookshelf_members m where m.bookshelf_id = b.id
          and m.user_id = caller_id and m.role = 'parent' and m.status = 'active'
      ))
    )
  for update;
  if not found then return false; end if;
  if invite.staged_token_hash is distinct from target_token_hash
     or coalesce(invite.staged_send_count, 1) <= 1 then
    return false;
  end if;
  delete from public.reader_invitation_send_events e
  where e.id = (
    select newest.id from public.reader_invitation_send_events newest
    where newest.invitation_id = invite.id and newest.kind = 'retry'
      and newest.created_at >= clock_timestamp() - interval '15 minutes'
    order by newest.created_at desc, newest.id desc
    limit 1
  )
  returning e.id into deleted_event_id;
  if deleted_event_id is null then return false; end if;
  update public.reader_invitations i
  set staged_send_count = coalesce(i.staged_send_count, 1) - 1
  where i.id = invite.id and i.staged_token_hash = target_token_hash
    and coalesce(i.staged_send_count, 1) > 1;
  return found;
end;
$$;

-- Thirty days is a placeholder pending Garnet's A-08 retention review.
create function public.purge_closed_reader_invitations(retention interval default interval '30 days')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_invitations integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if retention is null or retention < interval '0 seconds' then
    raise exception 'Retention interval unavailable' using errcode = '22023';
  end if;
  delete from public.reader_invitations i
  where (
    i.status in ('accepted', 'declined', 'cancelled', 'expired')
    and i.closed_at < now() - retention
  ) or (
    i.status = 'pending' and i.expires_at < now() - retention
    and not (i.staged_token_hash is not null and i.staged_expires_at > now())
  );
  get diagnostics deleted_invitations = row_count;
  delete from public.reader_invitation_send_events e
  where e.created_at < now() - interval '48 hours';
  return deleted_invitations;
end;
$$;
-- After the retention policy is reviewed, a human may schedule:
-- SELECT cron.schedule('purge-closed-reader-invitations', '17 3 * * *',
--   'SELECT public.purge_closed_reader_invitations();');

revoke all on function public.create_reader_invitation(uuid, text, text, uuid[], text) from public, anon, authenticated;
revoke all on function public.stage_reader_invitation_resend(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.finalize_reader_invitation_resend(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.discard_staged_reader_invitation_resend(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.cancel_reader_invitation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.decline_reader_invitation(text, uuid, text) from public, anon, authenticated;
revoke all on function public.remove_bookshelf_reader(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.accept_reader_invitation(text, uuid, text) from public, anon, authenticated;
revoke all on function public.clear_expired_reader_invitation_resend(uuid) from public, anon, authenticated;
revoke all on function public.release_reader_invitation_send(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.purge_closed_reader_invitations(interval) from public, anon, authenticated;
grant execute on function public.create_reader_invitation(uuid, text, text, uuid[], text) to service_role;
grant execute on function public.stage_reader_invitation_resend(uuid, uuid, text, text) to service_role;
grant execute on function public.finalize_reader_invitation_resend(uuid, uuid, text) to service_role;
grant execute on function public.discard_staged_reader_invitation_resend(uuid, uuid, text) to service_role;
grant execute on function public.cancel_reader_invitation(uuid, uuid) to service_role;
grant execute on function public.decline_reader_invitation(text, uuid, text) to service_role;
grant execute on function public.remove_bookshelf_reader(uuid, uuid, uuid) to service_role;
grant execute on function public.accept_reader_invitation(text, uuid, text) to service_role;
grant execute on function public.clear_expired_reader_invitation_resend(uuid) to service_role;
grant execute on function public.release_reader_invitation_send(uuid, uuid, text) to service_role;
grant execute on function public.purge_closed_reader_invitations(interval) to service_role;
