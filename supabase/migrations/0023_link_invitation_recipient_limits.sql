-- Share links use the same per-recipient hourly and daily caps as email invites.
-- The handler keys every link for one child to the same recipient HMAC, so the
-- cap is per child rather than a fresh budget for every token.

create or replace function public.create_reader_link_invitation(
  caller_id uuid,
  target_bookshelf_id uuid,
  target_display_name text,
  target_token_hash text,
  target_recipient_key_hmac text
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
  clean_display_name text;
  hourly_count bigint;
  daily_count bigint;
  recipient_hourly_count bigint;
  recipient_daily_count bigint;
  bookshelf_daily_count bigint;
  pending_link_count bigint;
  default_hourly_invitation_limit constant integer := 10;
  default_daily_invitation_limit constant integer := 30;
  default_recipient_hourly_limit constant integer := 2;
  default_recipient_daily_limit constant integer := 3;
  default_bookshelf_daily_limit constant integer := 10;
  default_pending_links_per_bookshelf constant integer := 20;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;

  clean_display_name := nullif(pg_catalog.btrim(coalesce(target_display_name, '')), '');

  if caller_id is null
     or target_bookshelf_id is null
     or target_token_hash is null or target_token_hash !~ '^[0-9a-f]{64}$'
     or target_recipient_key_hmac is null or target_recipient_key_hmac !~ '^[0-9a-f]{64}$'
     or (clean_display_name is not null and pg_catalog.char_length(clean_display_name) > 80) then
    raise exception 'Invitation details unavailable' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.bookshelves b
    join public.bookshelf_members m on m.bookshelf_id = b.id
    where b.id = target_bookshelf_id
      and b.owner_id = caller_id
      and m.user_id = caller_id
      and m.role = 'parent'
      and m.status = 'active'
  ) then
    raise exception 'Invitation details unavailable' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller_id::text, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'reader-invitation-recipient-hmac:' || target_recipient_key_hmac, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('reader-invitation-create-limits', 0));

  rate_now := clock_timestamp();
  expiry := rate_now + interval '7 days';

  update public.reader_invitations i
  set status = 'expired'
  where i.created_by = caller_id
    and i.delivery_mode = 'link'
    and i.status = 'pending'
    and i.expires_at <= rate_now;

  select count(*) into hourly_count
  from public.reader_invitation_send_events e
  where e.created_by = caller_id and e.created_at >= rate_now - interval '1 hour';
  if hourly_count >= default_hourly_invitation_limit then
    raise exception 'reader invitation rate limit: hourly' using errcode = 'RL429';
  end if;

  select count(*) into daily_count
  from public.reader_invitation_send_events e
  where e.created_by = caller_id and e.created_at >= rate_now - interval '24 hours';
  if daily_count >= default_daily_invitation_limit then
    raise exception 'reader invitation rate limit: daily' using errcode = 'RL429';
  end if;

  select count(*) into recipient_hourly_count
  from public.reader_invitation_send_events e
  where e.recipient_key_hmac = target_recipient_key_hmac
    and e.created_at >= rate_now - interval '1 hour';
  if recipient_hourly_count >= default_recipient_hourly_limit then
    raise exception 'reader invitation rate limit: recipient_hourly' using errcode = 'RL429';
  end if;

  select count(*) into recipient_daily_count
  from public.reader_invitation_send_events e
  where e.recipient_key_hmac = target_recipient_key_hmac
    and e.created_at >= rate_now - interval '24 hours';
  if recipient_daily_count >= default_recipient_daily_limit then
    raise exception 'reader invitation rate limit: recipient_daily' using errcode = 'RL429';
  end if;

  select count(*) into bookshelf_daily_count
  from public.reader_invitation_send_events e
  where e.kind = 'create'
    and e.bookshelf_ids @> array[target_bookshelf_id]
    and e.created_at >= rate_now - interval '24 hours';
  if bookshelf_daily_count >= default_bookshelf_daily_limit then
    raise exception 'reader invitation rate limit: bookshelf' using errcode = 'RL429';
  end if;

  select count(*) into pending_link_count
  from public.reader_invitations i
  join public.reader_invitation_bookshelves ib on ib.invitation_id = i.id
  where ib.bookshelf_id = target_bookshelf_id
    and i.created_by = caller_id
    and i.delivery_mode = 'link'
    and i.status = 'pending'
    and i.expires_at > rate_now;
  if pending_link_count >= default_pending_links_per_bookshelf then
    raise exception 'reader invitation rate limit: bookshelf' using errcode = 'RL429';
  end if;

  insert into public.reader_invitations as i
    (created_by, email, display_name, token_hash, expires_at, recipient_key_hmac, delivery_mode)
  values
    (caller_id, null, clean_display_name, target_token_hash, expiry, target_recipient_key_hmac, 'link')
  returning i.id into new_id;

  insert into public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  values (new_id, target_bookshelf_id);

  insert into public.reader_invitation_send_events
    (invitation_id, created_by, recipient_key_hmac, bookshelf_ids, kind, created_at)
  values
    (new_id, caller_id, target_recipient_key_hmac, array[target_bookshelf_id], 'create', rate_now);

  return query select new_id, expiry;
end;
$$;

revoke all on function public.create_reader_link_invitation(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.create_reader_link_invitation(uuid, uuid, text, text, text) to service_role;
