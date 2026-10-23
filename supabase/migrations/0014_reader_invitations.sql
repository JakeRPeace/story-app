-- Reader invitations are managed only through the authenticated Edge Function.
-- Invitation email addresses and token hashes are private service data.
create table public.reader_invitations (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and char_length(email) between 3 and 320),
  display_name text check (display_name is null or char_length(display_name) between 1 and 80),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  staged_token_hash text unique check (staged_token_hash is null or staged_token_hash ~ '^[0-9a-f]{64}$'),
  staged_token_ciphertext text,
  staged_expires_at timestamptz,
  staged_created_at timestamptz,
  last_stage_at timestamptz,
  staged_previous_status text,
  staged_send_count integer,
  resend_window_started_at timestamptz,
  resend_stage_count integer not null default 0 check (resend_stage_count >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'cancelled', 'expired', 'declined')),
  expires_at timestamptz not null,
  accepted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  cancelled_at timestamptz
);

create table public.reader_invitation_bookshelves (
  invitation_id uuid not null references public.reader_invitations (id) on delete cascade,
  bookshelf_id uuid not null references public.bookshelves (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'removed', 'cancelled', 'declined')),
  reader_id uuid references auth.users (id) on delete set null,
  primary key (invitation_id, bookshelf_id)
);

create index reader_invitations_parent_status_idx
  on public.reader_invitations (created_by, status, expires_at desc);
create index reader_invitations_creator_created_at_idx
  on public.reader_invitations (created_by, created_at desc);
create index reader_invitations_email_pending_idx
  on public.reader_invitations (email, created_at desc)
  where status = 'pending';
create unique index reader_invitation_one_pending_per_parent_email_idx
  on public.reader_invitations (created_by, email)
  where status = 'pending';
create index reader_invitation_bookshelves_bookshelf_idx
  on public.reader_invitation_bookshelves (bookshelf_id, invitation_id);

alter table public.reader_invitations enable row level security;
alter table public.reader_invitations force row level security;
alter table public.reader_invitation_bookshelves enable row level security;
alter table public.reader_invitation_bookshelves force row level security;
revoke all on table public.reader_invitations from public, anon, authenticated;
revoke all on table public.reader_invitation_bookshelves from public, anon, authenticated;
grant all on table public.reader_invitations to service_role;
grant all on table public.reader_invitation_bookshelves to service_role;

-- Internal cleanup used by the invitation mutation RPCs when a staged resend expires.
create function public.clear_expired_reader_invitation_resend(target_invitation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare restored_status text;
begin
  update public.reader_invitations i
  set status = coalesce(i.staged_previous_status, 'pending'),
    staged_token_hash = null, staged_token_ciphertext = null, staged_expires_at = null,
    staged_created_at = null, staged_previous_status = null, staged_send_count = null
  where i.id = target_invitation_id and i.staged_expires_at <= now()
  returning i.status into restored_status;
  if not found then return false; end if;

  if restored_status = 'declined' then
    update public.reader_invitation_bookshelves ib set status = 'declined'
    where ib.invitation_id = target_invitation_id;
  end if;
  return true;
end;
$$;

-- The authenticated listing function exposes Readers only to an active Parent member.
create function public.list_bookshelf_readers(target_bookshelf_id uuid)
returns table (
  id text,
  reader_id uuid,
  email text,
  display_name text,
  status text,
  expires_at timestamptz,
  bookshelf_ids uuid[],
  story_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  if caller_id is null or not exists (
    select 1 from public.bookshelves b
    where b.id = target_bookshelf_id and b.owner_id = caller_id
  ) then
    raise exception 'Readers unavailable' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.bookshelf_members m
    where m.bookshelf_id = target_bookshelf_id and m.user_id = caller_id
      and m.role = 'parent' and m.status = 'active'
  ) then
    return;
  end if;

  return query
  select
    'reader:' || m.user_id::text,
    m.user_id,
    u.email::text,
    p.display_name,
    m.status,
    null::timestamptz,
    array[target_bookshelf_id],
    (select count(*) from public.story_bookshelves sb
      join public.stories s on s.id = sb.story_id
      where sb.bookshelf_id = target_bookshelf_id and sb.removed_at is null
        and s.created_by = m.user_id
        and not exists (select 1 from public.story_deletions d where d.story_id = s.id))
  from public.bookshelf_members m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.user_id = m.user_id
  where m.bookshelf_id = target_bookshelf_id
    and m.role = 'reader'
    and m.status in ('active', 'removed', 'declined', 'expired')

  union all

  select
    i.id::text,
    null::uuid,
    i.email,
    i.display_name,
    case
      when i.staged_token_hash is not null and i.staged_expires_at > now() then 'pending'
      when i.status = 'pending' and i.expires_at <= now() then 'expired'
      when ib.status = 'removed' then 'removed'
      else i.status
    end,
    coalesce(i.staged_expires_at, i.expires_at),
    array[target_bookshelf_id],
    0::bigint
  from public.reader_invitations i
  join public.reader_invitation_bookshelves ib on ib.invitation_id = i.id
  where ib.bookshelf_id = target_bookshelf_id
    and ib.status <> 'active'
    and i.status <> 'accepted'
    and i.status <> 'cancelled'
  order by 5, 3;
end;
$$;
comment on function public.list_bookshelf_readers(uuid) is
  'Active Parent listing shows each Reader CURRENT account email from auth.users, not the address originally invited.';
revoke all on function public.list_bookshelf_readers(uuid) from public, anon;
grant execute on function public.list_bookshelf_readers(uuid) to authenticated;

-- These SECURITY DEFINER mutations accept a caller id only because execution is
-- restricted to service_role. The Edge Function obtains that id from getUser().
create function public.create_reader_invitation(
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
  expiry timestamptz := now() + interval '7 days';
  requested_count integer;
  hourly_count bigint;
  daily_count bigint;
  recipient_count bigint;
  -- Defaults: 10 per Parent/hour, 30 per Parent/24 hours, 3 per email/24 hours, and 10 per Bookshelf/24 hours.
  default_hourly_invitation_limit constant integer := 10;
  default_daily_invitation_limit constant integer := 30;
  default_recipient_daily_limit constant integer := 3;
  default_bookshelf_daily_limit constant integer := 10;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if caller_id is null or target_email <> lower(btrim(target_email))
     or char_length(target_email) < 3 or char_length(target_email) > 320
     or target_token_hash !~ '^[0-9a-f]{64}$'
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
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller_id::text, 0));
  -- Serialize creation limit checks across Parents so recipient and Bookshelf counts cannot race.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('reader-invitation-create-limits', 0));
  update public.reader_invitations i
  set status = 'expired'
  where i.created_by = caller_id and i.email = target_email
    and i.status = 'pending' and i.expires_at <= now();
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
      and i.expires_at > now()
  ) then
    raise exception 'A pending invitation already exists for this email. Resend it or wait for it to expire before creating another.' using errcode = '23505';
  end if;

  select count(*) into hourly_count from public.reader_invitations i
  where i.created_by = caller_id and i.created_at >= now() - interval '1 hour';
  if hourly_count >= default_hourly_invitation_limit then
    raise exception 'reader invitation rate limit: hourly' using errcode = 'RL429';
  end if;
  select count(*) into daily_count from public.reader_invitations i
  where i.created_by = caller_id and i.created_at >= now() - interval '24 hours';
  if daily_count >= default_daily_invitation_limit then
    raise exception 'reader invitation rate limit: daily' using errcode = 'RL429';
  end if;
  select count(*) into recipient_count from public.reader_invitations i
  where lower(i.email) = lower(target_email) and i.created_at >= now() - interval '24 hours';
  if recipient_count >= default_recipient_daily_limit then
    raise exception 'reader invitation rate limit: recipient' using errcode = 'RL429';
  end if;
  if exists (
    select 1 from unnest(target_bookshelf_ids) as requested(id)
    where (
      select count(*)
      from public.reader_invitation_bookshelves ib
      join public.reader_invitations i on i.id = ib.invitation_id
      where ib.bookshelf_id = requested.id and i.created_at >= now() - interval '24 hours'
    ) >= default_bookshelf_daily_limit
  ) then
    raise exception 'reader invitation rate limit: bookshelf' using errcode = 'RL429';
  end if;

  insert into public.reader_invitations as i (created_by, email, display_name, token_hash, expires_at)
  values (caller_id, target_email, nullif(btrim(target_display_name), ''), target_token_hash, expiry)
  returning i.id into new_id;
  insert into public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  select new_id, x.id from unnest(target_bookshelf_ids) as x(id);
  return query select new_id, expiry;
end;
$$;

create function public.stage_reader_invitation_resend(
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
  next_window_start timestamptz;
  next_stage_count integer;
  next_send_count integer;
  new_stage_created_at timestamptz;
  -- Defaults: at most 3 sends for one staged token and 5 new stages per 24 hours.
  default_staged_sends_per_stage constant integer := 3;
  default_new_stages_per_24_hours constant integer := 5;
  -- A discarded or finalized stage still starts this 60-second cooldown.
  default_new_stage_cooldown constant interval := interval '60 seconds';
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
  if invite.staged_token_hash is not null and invite.staged_expires_at > now() then
    if coalesce(invite.staged_send_count, 1) >= default_staged_sends_per_stage then
      raise exception 'reader invitation rate limit: resend' using errcode = 'RL429';
    end if;
    next_send_count := coalesce(invite.staged_send_count, 1) + 1;
    update public.reader_invitations i set staged_send_count = next_send_count
    where i.id = invite.id;
    return query select invite.email, invite.display_name, invite.staged_token_hash,
      invite.staged_token_ciphertext, invite.staged_expires_at, true,
      invite.staged_created_at, next_send_count;
    return;
  end if;
  if target_token_hash !~ '^[0-9a-f]{64}$' or target_token_ciphertext is null then
    raise exception 'Invitation unavailable' using errcode = '22023';
  end if;
  if invite.last_stage_at is not null
     and invite.last_stage_at > clock_timestamp() - default_new_stage_cooldown then
    raise exception 'reader invitation rate limit: cooldown' using errcode = 'RL429';
  end if;
  if invite.resend_window_started_at is null
     or invite.resend_window_started_at < now() - interval '24 hours' then
    next_window_start := now();
    next_stage_count := 1;
  else
    if invite.resend_stage_count >= default_new_stages_per_24_hours then
      raise exception 'reader invitation rate limit: resend' using errcode = 'RL429';
    end if;
    next_window_start := invite.resend_window_started_at;
    next_stage_count := invite.resend_stage_count + 1;
  end if;
  new_stage_created_at := clock_timestamp();
  update public.reader_invitations i set staged_token_hash = target_token_hash,
    staged_token_ciphertext = target_token_ciphertext, staged_expires_at = now() + interval '7 days',
    staged_created_at = new_stage_created_at, last_stage_at = new_stage_created_at,
    staged_previous_status = coalesce(invite.staged_previous_status, invite.status), staged_send_count = 1,
    resend_window_started_at = next_window_start, resend_stage_count = next_stage_count, status = 'pending'
  where i.id = invite.id;
  update public.reader_invitation_bookshelves ib set status = 'pending'
  where ib.invitation_id = invite.id and ib.status = 'declined';
  return query select invite.email, invite.display_name, target_token_hash,
    target_token_ciphertext, now() + interval '7 days', false, new_stage_created_at, 1;
end;
$$;

create function public.finalize_reader_invitation_resend(caller_id uuid, target_invitation_id uuid, target_token_hash text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare invite public.reader_invitations%rowtype;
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
  if public.clear_expired_reader_invitation_resend(target_invitation_id) then return null; end if;
  select i.* into invite from public.reader_invitations i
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
  for update;
  if not found then raise exception 'Invitation unavailable' using errcode = '42501'; end if;
  if invite.status in ('cancelled', 'declined') then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if invite.status = 'accepted' then
    if target_token_hash is distinct from invite.staged_token_hash then
      raise exception 'Invitation unavailable' using errcode = '42501';
    end if;
    update public.reader_invitations i set token_hash = i.staged_token_hash,
      expires_at = greatest(i.expires_at, coalesce(i.staged_expires_at, i.expires_at)),
      staged_token_hash = null, staged_token_ciphertext = null, staged_expires_at = null,
      staged_created_at = null, staged_previous_status = null, staged_send_count = null
    where i.id = invite.id;
    return greatest(invite.expires_at, coalesce(invite.staged_expires_at, invite.expires_at));
  end if;
  if invite.status = 'pending' and invite.token_hash = target_token_hash then
    return invite.expires_at;
  end if;
  if invite.staged_token_hash is null or invite.staged_token_hash <> target_token_hash or invite.staged_expires_at <= now() then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  update public.reader_invitations i set status = 'pending', token_hash = i.staged_token_hash,
    expires_at = i.staged_expires_at, staged_token_hash = null, staged_token_ciphertext = null,
    staged_expires_at = null, staged_created_at = null, staged_previous_status = null,
    staged_send_count = null, cancelled_at = null where i.id = invite.id;
  update public.reader_invitation_bookshelves ib
  set status = 'pending', reader_id = null
  where ib.invitation_id = target_invitation_id and ib.status <> 'active';
  return invite.staged_expires_at;
end;
$$;

create function public.discard_staged_reader_invitation_resend(caller_id uuid, target_invitation_id uuid, target_token_hash text)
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
  update public.reader_invitation_bookshelves ib set status = 'declined'
  where ib.invitation_id = target_invitation_id
    and (select i.status from public.reader_invitations i where i.id = target_invitation_id) = 'declined';
end;
$$;

create function public.cancel_reader_invitation(caller_id uuid, target_invitation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare stage_was_cleared boolean;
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
  stage_was_cleared := public.clear_expired_reader_invitation_resend(target_invitation_id);
  update public.reader_invitations i
  set status = 'cancelled', cancelled_at = now(), staged_token_hash = null,
    staged_token_ciphertext = null, staged_expires_at = null, staged_created_at = null, staged_previous_status = null,
    staged_send_count = null
  where i.id = target_invitation_id and i.created_by = caller_id
    and i.status = 'pending'
    and exists (select 1 from public.reader_invitation_bookshelves ib where ib.invitation_id = i.id)
    and not exists (
      select 1 from public.reader_invitation_bookshelves ib
      join public.bookshelves b on b.id = ib.bookshelf_id
      where ib.invitation_id = i.id and (b.owner_id <> caller_id or not exists (
        select 1 from public.bookshelf_members m
        where m.bookshelf_id = b.id and m.user_id = caller_id and m.role = 'parent' and m.status = 'active'
      ))
    );
  if not found then
    if stage_was_cleared then return false; end if;
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  update public.reader_invitation_bookshelves ib
  set status = 'cancelled'
  where ib.invitation_id = target_invitation_id and ib.status = 'pending';
  return true;
end;
$$;

create function public.decline_reader_invitation(target_token_hash text, caller_id uuid, caller_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.reader_invitations%rowtype;
  invitation_id uuid;
  stage_was_cleared boolean := false;
  was_staged_token boolean := false;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  select i.id, i.staged_token_hash = target_token_hash into invitation_id, was_staged_token
  from public.reader_invitations i
  where (i.token_hash = target_token_hash or i.staged_token_hash = target_token_hash)
    and i.status = 'pending';
  if found then
    stage_was_cleared := public.clear_expired_reader_invitation_resend(invitation_id);
    if stage_was_cleared and was_staged_token then return false; end if;
  end if;
  select i.* into invite from public.reader_invitations i
  where (i.token_hash = target_token_hash or i.staged_token_hash = target_token_hash)
    and i.status = 'pending'
  for update;
  if not found then
    if stage_was_cleared then return false; end if;
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if (target_token_hash = invite.token_hash and invite.expires_at <= now())
     or (target_token_hash = invite.token_hash and invite.staged_token_hash is not null
       and invite.staged_previous_status in ('declined', 'expired'))
     or (target_token_hash = invite.staged_token_hash and invite.staged_expires_at <= now())
     or lower(btrim(invite.email)) <> lower(btrim(coalesce(caller_email, '')))
     or not exists (select 1 from auth.users u where u.id = caller_id
       and lower(u.email) = lower(btrim(invite.email)) and u.email_confirmed_at is not null) then
    if stage_was_cleared then return false; end if;
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  update public.reader_invitations i set status = 'declined', staged_token_hash = null,
    staged_token_ciphertext = null, staged_expires_at = null, staged_created_at = null, staged_previous_status = null,
    staged_send_count = null where i.id = invite.id;
  update public.reader_invitation_bookshelves ib set status = 'declined'
  where ib.invitation_id = invite.id and ib.status = 'pending';
  return true;
end;
$$;

create function public.remove_bookshelf_reader(caller_id uuid, target_bookshelf_id uuid, target_reader_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation_id uuid;
  stage_was_cleared boolean := false;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Reader unavailable' using errcode = '42501';
  end if;
  if caller_id is null or caller_id = target_reader_id or not exists (
    select 1 from public.bookshelves b
    where b.id = target_bookshelf_id and b.owner_id = caller_id
      and exists (select 1 from public.bookshelf_members m
        where m.bookshelf_id = b.id and m.user_id = caller_id
          and m.role = 'parent' and m.status = 'active')
  ) then
    raise exception 'Reader unavailable' using errcode = '42501';
  end if;
  for invitation_id in
    select distinct ib.invitation_id
    from public.reader_invitation_bookshelves ib
    where ib.bookshelf_id = target_bookshelf_id and ib.reader_id = target_reader_id
  loop
    if public.clear_expired_reader_invitation_resend(invitation_id) then
      stage_was_cleared := true;
    end if;
  end loop;
  update public.bookshelf_members m
  set status = 'removed'
  where m.bookshelf_id = target_bookshelf_id and m.user_id = target_reader_id
    and m.role = 'reader' and m.status = 'active';
  if not found then
    if stage_was_cleared then return false; end if;
    raise exception 'Reader unavailable' using errcode = '42501';
  end if;
  update public.reader_invitation_bookshelves ib
  set status = 'removed'
  from public.reader_invitations i
  where ib.invitation_id = i.id and ib.bookshelf_id = target_bookshelf_id
    and ib.reader_id = target_reader_id and ib.status = 'active';
  return true;
end;
$$;

create function public.accept_reader_invitation(
  target_token_hash text,
  caller_id uuid,
  caller_email text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.reader_invitations%rowtype;
  invitation_id uuid;
  stage_was_cleared boolean := false;
  was_staged_token boolean := false;
  accepted_count integer := 0;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if caller_id is null or target_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  select i.id, i.staged_token_hash = target_token_hash into invitation_id, was_staged_token
  from public.reader_invitations i
  where (i.token_hash = target_token_hash or i.staged_token_hash = target_token_hash)
    and (i.status = 'pending' or (i.status = 'accepted' and i.accepted_by = caller_id));
  if found then
    stage_was_cleared := public.clear_expired_reader_invitation_resend(invitation_id);
    if stage_was_cleared and was_staged_token then return -1; end if;
  end if;
  select i.* into invite from public.reader_invitations i
  where (i.token_hash = target_token_hash or i.staged_token_hash = target_token_hash)
    and (i.status = 'pending' or (i.status = 'accepted' and i.accepted_by = caller_id))
  for update;
  if not found then
    if stage_was_cleared then return -1; end if;
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if (target_token_hash = invite.token_hash and invite.expires_at <= now())
     or (target_token_hash = invite.token_hash and invite.staged_token_hash is not null
       and invite.staged_previous_status in ('declined', 'expired'))
     or (target_token_hash = invite.staged_token_hash and invite.staged_expires_at <= now())
     or lower(btrim(invite.email)) <> lower(btrim(coalesce(caller_email, '')))
     or not exists (
       select 1 from auth.users u where u.id = caller_id
         and lower(u.email) = lower(btrim(invite.email))
         and u.email_confirmed_at is not null
     ) then
    if stage_was_cleared then return -1; end if;
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  if invite.status = 'accepted' then return 0; end if;

  insert into public.bookshelf_members as existing_member (bookshelf_id, user_id, role, status)
  select ib.bookshelf_id, caller_id, 'reader', 'active'
  from public.reader_invitation_bookshelves ib
  join public.bookshelves b on b.id = ib.bookshelf_id
  where ib.invitation_id = invite.id and ib.status = 'pending'
    and b.owner_id = invite.created_by
    and not exists (
      select 1 from public.bookshelf_members parent_member
      where parent_member.bookshelf_id = ib.bookshelf_id and parent_member.user_id = caller_id
        and parent_member.role = 'parent' and parent_member.status = 'active'
    )
  on conflict (bookshelf_id, user_id) do update
    set role = 'reader', status = 'active'
    where existing_member.role = 'reader'
      and existing_member.status in ('pending', 'removed', 'declined', 'expired');
  get diagnostics accepted_count = row_count;
  if accepted_count = 0 and not exists (
    select 1 from public.reader_invitation_bookshelves ib
    join public.bookshelf_members parent_member on parent_member.bookshelf_id = ib.bookshelf_id
      and parent_member.user_id = caller_id and parent_member.role = 'parent' and parent_member.status = 'active'
    where ib.invitation_id = invite.id and ib.status = 'pending'
  ) then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;

  update public.reader_invitation_bookshelves ib
  set status = 'active', reader_id = caller_id
  where ib.invitation_id = invite.id and ib.status = 'pending'
    and not exists (
      select 1 from public.bookshelf_members parent_member
      where parent_member.bookshelf_id = ib.bookshelf_id and parent_member.user_id = caller_id
        and parent_member.role = 'parent' and parent_member.status = 'active'
    );
  update public.reader_invitations i
  set status = 'accepted', accepted_by = caller_id, accepted_at = now(),
    token_hash = case when invite.staged_token_hash = target_token_hash then invite.staged_token_hash else i.token_hash end,
    expires_at = case when invite.staged_token_hash = target_token_hash
      then greatest(i.expires_at, coalesce(i.staged_expires_at, i.expires_at)) else i.expires_at end,
    staged_token_hash = null, staged_token_ciphertext = null, staged_expires_at = null, staged_created_at = null,
    staged_previous_status = null, staged_send_count = null
  where i.id = invite.id;
  return accepted_count;
end;
$$;

revoke all on function public.create_reader_invitation(uuid, text, text, uuid[], text) from public, anon, authenticated;
revoke all on function public.stage_reader_invitation_resend(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.finalize_reader_invitation_resend(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.discard_staged_reader_invitation_resend(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.cancel_reader_invitation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.decline_reader_invitation(text, uuid, text) from public, anon, authenticated;
revoke all on function public.remove_bookshelf_reader(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.accept_reader_invitation(text, uuid, text) from public, anon, authenticated;
revoke all on function public.clear_expired_reader_invitation_resend(uuid) from public, anon, authenticated;
grant execute on function public.create_reader_invitation(uuid, text, text, uuid[], text) to service_role;
grant execute on function public.stage_reader_invitation_resend(uuid, uuid, text, text) to service_role;
grant execute on function public.finalize_reader_invitation_resend(uuid, uuid, text) to service_role;
grant execute on function public.discard_staged_reader_invitation_resend(uuid, uuid, text) to service_role;
grant execute on function public.cancel_reader_invitation(uuid, uuid) to service_role;
grant execute on function public.decline_reader_invitation(text, uuid, text) to service_role;
grant execute on function public.remove_bookshelf_reader(uuid, uuid, uuid) to service_role;
grant execute on function public.accept_reader_invitation(text, uuid, text) to service_role;
grant execute on function public.clear_expired_reader_invitation_resend(uuid) to service_role;
