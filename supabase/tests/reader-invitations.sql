\set ON_ERROR_STOP on

-- Synthetic Reader invitation fixtures; all changes are rolled back below.
BEGIN;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000000701', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'synthetic-parent-a@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent A"}', now(), now()),
  ('00000000-0000-4000-8000-000000000702', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accept-reader@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Reader A"}', now(), now()),
  ('00000000-0000-4000-8000-000000000703', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'synthetic-parent-b@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent B"}', now(), now()),
  ('00000000-0000-4000-8000-000000000704', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'unrelated-reader@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Reader B"}', now(), now()),
  ('00000000-0000-4000-8000-000000000705', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'removed-parent@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent Removed"}', now(), now()),
  ('00000000-0000-4000-8000-000000000706', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'existing-reader@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Existing Reader"}', now(), now()),
  ('00000000-0000-4000-8000-000000000707', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'wrong-email-caller@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Wrong Email Caller"}', now(), now()),
  ('00000000-0000-4000-8000-000000000708', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'decline-reader@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Declining Reader"}', now(), now()),
  ('00000000-0000-4000-8000-000000000709', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'wrong-decline-caller@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Decline Caller"}', now(), now()),
  ('00000000-0000-4000-8000-00000000070a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'expired-reader@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Expired Reader"}', now(), now()),
  ('00000000-0000-4000-8000-00000000070b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cancelled-reader@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Cancelled Reader"}', now(), now()),
  ('00000000-0000-4000-8000-00000000070c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'remove-reader@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Removed Reader"}', now(), now()),
  ('00000000-0000-4000-8000-00000000070d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'resend-reader@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Resend Reader"}', now(), now()),
  ('00000000-0000-4000-8000-00000000070e', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'discard-reader@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Discard Reader"}', now(), now()),
  ('00000000-0000-4000-8000-00000000070f', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'discarded-resend@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Discarded Resend Reader"}', now(), now()),
  ('00000000-0000-4000-8000-000000000713', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staged-original@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Staged Original Reader"}', now(), now()),
  ('00000000-0000-4000-8000-000000000714', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staged-token@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Staged Token Reader"}', now(), now()),
  ('00000000-0000-4000-8000-000000000715', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'expired-resend@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Expired Resend Reader"}', now(), now()),
  ('00000000-0000-4000-8000-000000000716', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'synthetic-rate-parent@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Rate Parent"}', now(), now()),
  ('00000000-0000-4000-8000-000000000717', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'synthetic-expired-stage@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Expired Stage Reader"}', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bookshelves (id, owner_id, child_name)
VALUES
  ('00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-000000000701', 'Synthetic Child A'),
  ('00000000-0000-4000-8000-000000000711', '00000000-0000-4000-8000-000000000701', 'Synthetic Child B'),
  ('00000000-0000-4000-8000-000000000712', '00000000-0000-4000-8000-000000000701', 'Synthetic Child C'),
  ('00000000-0000-4000-8000-000000000720', '00000000-0000-4000-8000-000000000703', 'Synthetic Other Family Child'),
  ('00000000-0000-4000-8000-000000000721', '00000000-0000-4000-8000-000000000705', 'Synthetic Removed Parent Child'),
  ('00000000-0000-4000-8000-000000000722', '00000000-0000-4000-8000-000000000716', 'Synthetic Rate Limit Child'),
  ('00000000-0000-4000-8000-000000000723', '00000000-0000-4000-8000-000000000716', 'Synthetic Rate Limit Child Two'),
  ('00000000-0000-4000-8000-000000000724', '00000000-0000-4000-8000-000000000716', 'Synthetic Rate Limit Child Three'),
  ('00000000-0000-4000-8000-000000000725', '00000000-0000-4000-8000-000000000716', 'Synthetic Rate Limit Child Four'),
  ('00000000-0000-4000-8000-000000000730', '00000000-0000-4000-8000-000000000701', 'Synthetic Co-Parent Child');

INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES
  ('00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-000000000701', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000711', '00000000-0000-4000-8000-000000000701', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000712', '00000000-0000-4000-8000-000000000701', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000720', '00000000-0000-4000-8000-000000000703', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000721', '00000000-0000-4000-8000-000000000705', 'parent', 'removed'),
  ('00000000-0000-4000-8000-000000000722', '00000000-0000-4000-8000-000000000716', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000723', '00000000-0000-4000-8000-000000000716', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000724', '00000000-0000-4000-8000-000000000716', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000725', '00000000-0000-4000-8000-000000000716', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-000000000706', 'reader', 'active'),
  ('00000000-0000-4000-8000-000000000720', '00000000-0000-4000-8000-000000000704', 'reader', 'active'),
  ('00000000-0000-4000-8000-000000000730', '00000000-0000-4000-8000-000000000701', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000730', '00000000-0000-4000-8000-000000000703', 'parent', 'active');

-- A fixed private row gives direct-write checks stable identifiers.
INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, expires_at)
VALUES ('00000000-0000-4000-8000-000000000777', '00000000-0000-4000-8000-000000000701',
  'direct-write-fixture@example.com', 'Synthetic Direct Write Fixture',
  encode(sha256(convert_to('synthetic-direct-write-fixture-token', 'UTF8')), 'hex'), now() + interval '7 days');
INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
VALUES ('00000000-0000-4000-8000-000000000777', '00000000-0000-4000-8000-000000000710');

SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$
DECLARE created_id uuid;
BEGIN
  SELECT invitation_id INTO created_id
  FROM public.create_reader_invitation(
    '00000000-0000-4000-8000-000000000701', 'accept-reader@example.com', 'Synthetic Reader A',
    ARRAY['00000000-0000-4000-8000-000000000710'::uuid, '00000000-0000-4000-8000-000000000711'::uuid],
    encode(sha256(convert_to('synthetic-create-accept-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-create-accept-token', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  IF created_id IS NULL
     OR (SELECT count(*) FROM public.reader_invitations WHERE id = created_id) <> 1
     OR (SELECT count(*) FROM public.reader_invitation_bookshelves WHERE invitation_id = created_id) <> 2
     OR EXISTS (SELECT 1 FROM public.reader_invitation_bookshelves
       WHERE invitation_id = created_id AND bookshelf_id NOT IN (
         '00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-000000000711')) THEN
    RAISE EXCEPTION 'A Parent invitation must contain exactly the requested Bookshelves';
  END IF;
  RAISE NOTICE 'PASS create invitation covers exactly selected Bookshelves';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE affected integer;
BEGIN
  affected := public.accept_reader_invitation(
    encode(sha256(convert_to('synthetic-create-accept-token', 'UTF8')), 'hex'),
    '00000000-0000-4000-8000-000000000702', 'accept-reader@example.com');
  IF affected <> 2
     OR (SELECT count(*) FROM public.bookshelf_members WHERE user_id = '00000000-0000-4000-8000-000000000702') <> 2
     OR EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-000000000702'
         AND (bookshelf_id NOT IN ('00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-000000000711')
           OR role <> 'reader' OR status <> 'active'))
     OR (SELECT count(*) FROM public.reader_invitation_bookshelves
       WHERE invitation_id = (SELECT id FROM public.reader_invitations
         WHERE email = 'accept-reader@example.com' AND created_by = '00000000-0000-4000-8000-000000000701')
         AND status = 'active' AND reader_id = '00000000-0000-4000-8000-000000000702') <> 2 THEN
    RAISE EXCEPTION 'Acceptance must add only active Reader membership on selected Bookshelves';
  END IF;
  RAISE NOTICE 'PASS accepting invitation assigns only selected Bookshelves';
END $$;

DO $$
DECLARE mixed_invitation uuid; parent_only_invitation uuid; accepted_count integer;
BEGIN
  SELECT cr.invitation_id INTO mixed_invitation
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'synthetic-parent-b@example.com', 'Synthetic Parent B',
    ARRAY['00000000-0000-4000-8000-000000000710'::uuid, '00000000-0000-4000-8000-000000000730'::uuid],
    encode(sha256(convert_to('synthetic-parent-mixed-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-parent-mixed-token', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  accepted_count := public.accept_reader_invitation(
    encode(sha256(convert_to('synthetic-parent-mixed-token', 'UTF8')), 'hex'),
    '00000000-0000-4000-8000-000000000703', 'synthetic-parent-b@example.com');
  IF accepted_count <> 1
     OR (SELECT role FROM public.bookshelf_members WHERE bookshelf_id = '00000000-0000-4000-8000-000000000730'
       AND user_id = '00000000-0000-4000-8000-000000000703') <> 'parent'
     OR (SELECT status FROM public.bookshelf_members WHERE bookshelf_id = '00000000-0000-4000-8000-000000000730'
       AND user_id = '00000000-0000-4000-8000-000000000703') <> 'active'
     OR NOT EXISTS (SELECT 1 FROM public.bookshelf_members WHERE bookshelf_id = '00000000-0000-4000-8000-000000000710'
       AND user_id = '00000000-0000-4000-8000-000000000703' AND role = 'reader' AND status = 'active')
     OR (SELECT status FROM public.reader_invitation_bookshelves WHERE invitation_id = mixed_invitation
       AND bookshelf_id = '00000000-0000-4000-8000-000000000730') <> 'pending'
     OR (SELECT reader_id FROM public.reader_invitation_bookshelves WHERE invitation_id = mixed_invitation
       AND bookshelf_id = '00000000-0000-4000-8000-000000000730') IS NOT NULL
     OR (SELECT status FROM public.reader_invitations WHERE id = mixed_invitation) <> 'accepted' THEN
    RAISE EXCEPTION 'Accepting Parent access must preserve the Parent role and grant Reader only on other selected shelves';
  END IF;

  SELECT cr.invitation_id INTO parent_only_invitation
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'synthetic-parent-b@example.com', 'Synthetic Parent B', ARRAY['00000000-0000-4000-8000-000000000730'::uuid],
    encode(sha256(convert_to('synthetic-parent-only-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-parent-only-token', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  accepted_count := public.accept_reader_invitation(
    encode(sha256(convert_to('synthetic-parent-only-token', 'UTF8')), 'hex'),
    '00000000-0000-4000-8000-000000000703', 'synthetic-parent-b@example.com');
  IF accepted_count <> 0
     OR (SELECT status FROM public.reader_invitations WHERE id = parent_only_invitation) <> 'accepted'
     OR (SELECT role FROM public.bookshelf_members WHERE bookshelf_id = '00000000-0000-4000-8000-000000000730'
       AND user_id = '00000000-0000-4000-8000-000000000703') <> 'parent'
     OR (SELECT status FROM public.reader_invitation_bookshelves WHERE invitation_id = parent_only_invitation
       AND bookshelf_id = '00000000-0000-4000-8000-000000000730') <> 'pending'
     OR (SELECT reader_id FROM public.reader_invitation_bookshelves WHERE invitation_id = parent_only_invitation
       AND bookshelf_id = '00000000-0000-4000-8000-000000000730') IS NOT NULL THEN
    RAISE EXCEPTION 'An invitation with only active Parent shelves must be accepted without changing membership';
  END IF;
  RAISE NOTICE 'PASS invitation acceptance preserves active Parent membership on picked shelves';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE invite_number integer; denied boolean; hourly_rows bigint; daily_rows bigint; failure_message text;
BEGIN
  FOR invite_number IN 1..10 LOOP
    PERFORM public.create_reader_invitation(
      '00000000-0000-4000-8000-000000000716',
      format('synthetic-hour-%s@example.com', invite_number), 'Synthetic Hourly Rate Reader',
      ARRAY[CASE invite_number % 4
        WHEN 1 THEN '00000000-0000-4000-8000-000000000722'::uuid
        WHEN 2 THEN '00000000-0000-4000-8000-000000000723'::uuid
        WHEN 3 THEN '00000000-0000-4000-8000-000000000724'::uuid
        ELSE '00000000-0000-4000-8000-000000000725'::uuid END],
      encode(sha256(convert_to('synthetic-hour-rate-token-' || invite_number::text, 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-hour-rate-token-' || invite_number::text, 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  END LOOP;
  UPDATE public.reader_invitations SET status = 'cancelled'
  WHERE created_by = '00000000-0000-4000-8000-000000000716'
    AND email LIKE 'synthetic-hour-%@example.com';
  denied := false;
  BEGIN
    PERFORM public.create_reader_invitation(
      '00000000-0000-4000-8000-000000000716', 'synthetic-hour-11@example.com', 'Synthetic Hourly Rate Reader',
      ARRAY['00000000-0000-4000-8000-000000000722'::uuid],
      encode(sha256(convert_to('synthetic-hour-rate-token-11', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-hour-rate-token-11', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: hourly'
     OR EXISTS (SELECT 1 FROM public.reader_invitations
      WHERE created_by = '00000000-0000-4000-8000-000000000716'
        AND email = 'synthetic-hour-11@example.com') THEN
    RAISE EXCEPTION 'The 11th invitation in an hour must fail without creating a row';
  END IF;

  UPDATE public.reader_invitations SET created_at = now() - interval '2 hours'
  WHERE created_by = '00000000-0000-4000-8000-000000000716'
    AND email LIKE 'synthetic-hour-%@example.com';
  UPDATE public.reader_invitation_send_events e SET created_at = clock_timestamp() - interval '2 hours'
  WHERE e.invitation_id IN (SELECT i.id FROM public.reader_invitations i
    WHERE i.created_by = '00000000-0000-4000-8000-000000000716'
      AND i.email LIKE 'synthetic-hour-%@example.com');
  FOR invite_number IN 1..20 LOOP
    INSERT INTO public.reader_invitations (created_by, email, display_name, token_hash, status, expires_at, created_at)
    VALUES ('00000000-0000-4000-8000-000000000716',
      format('synthetic-daily-backdate-%s@example.com', invite_number), 'Synthetic Daily Rate Reader',
      encode(sha256(convert_to('synthetic-daily-backdate-token-' || invite_number::text, 'UTF8')), 'hex'),
      'cancelled', now() + interval '7 days', now() - interval '2 hours');
  END LOOP;
  INSERT INTO public.reader_invitation_send_events (created_by, recipient_key_hmac, kind, created_at)
  SELECT '00000000-0000-4000-8000-000000000716',
    encode(sha256(convert_to(format('synthetic-hmac:daily-backdate-%s', n), 'UTF8')), 'hex'),
    'create', clock_timestamp() - interval '2 hours'
  FROM generate_series(1, 20) AS series(n);
  SELECT count(*) FILTER (WHERE created_at >= now() - interval '1 hour'), count(*)
    INTO hourly_rows, daily_rows
  FROM public.reader_invitation_send_events
  WHERE created_by = '00000000-0000-4000-8000-000000000716'
    AND created_at >= now() - interval '24 hours';
  IF hourly_rows <> 0 OR daily_rows <> 30 THEN
    RAISE EXCEPTION 'Daily cap fixture must contain 30 rows outside the hourly window';
  END IF;
  denied := false;
  BEGIN
    PERFORM public.create_reader_invitation(
      '00000000-0000-4000-8000-000000000716', 'synthetic-daily-31@example.com', 'Synthetic Daily Rate Reader',
      ARRAY['00000000-0000-4000-8000-000000000722'::uuid],
      encode(sha256(convert_to('synthetic-daily-rate-token-31', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-daily-rate-token-31', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: daily'
     OR EXISTS (SELECT 1 FROM public.reader_invitations
      WHERE created_by = '00000000-0000-4000-8000-000000000716'
        AND email = 'synthetic-daily-31@example.com') THEN
    RAISE EXCEPTION 'The 31st invitation in 24 hours must fail without creating a row';
  END IF;
  UPDATE public.reader_invitation_send_events
  SET created_at = clock_timestamp() - interval '25 hours'
  WHERE created_by = '00000000-0000-4000-8000-000000000716';
  RAISE NOTICE 'PASS hourly and daily invitation creation limits include cancelled rows';
END $$;

DO $$
DECLARE attempt integer; denied boolean; invite_id uuid; failure_message text;
BEGIN
  FOR attempt IN 1..4 LOOP
    denied := false;
    invite_id := NULL;
    BEGIN
      SELECT cr.invitation_id INTO invite_id
      FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
        'recipient-loop@example.com', 'Synthetic Recipient Loop', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
        encode(sha256(convert_to('synthetic-recipient-loop-' || attempt::text, 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:recipient-loop', 'UTF8')), 'hex')) AS cr;
    EXCEPTION WHEN SQLSTATE 'RL429' THEN denied := true;
    END;
    IF attempt < 4 THEN
      IF denied OR invite_id IS NULL THEN RAISE EXCEPTION 'The first three recipient invitations must be created'; END IF;
      PERFORM public.cancel_reader_invitation('00000000-0000-4000-8000-000000000701', invite_id);
      UPDATE public.reader_invitation_send_events
      SET created_at = clock_timestamp() - interval '2 hours'
      WHERE recipient_key_hmac = encode(sha256(convert_to('synthetic-hmac:recipient-loop', 'UTF8')), 'hex');
    ELSIF NOT denied THEN
      RAISE EXCEPTION 'The fourth create/cancel invitation for one address must fail';
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM public.reader_invitations WHERE email = 'recipient-loop@example.com') <> 3 THEN
    RAISE EXCEPTION 'Recipient limit must count cancelled invitations';
  END IF;

  FOR attempt IN 1..3 LOOP
    IF attempt % 2 = 1 THEN
      SELECT cr.invitation_id INTO invite_id
      FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
        'cross-parent-recipient@example.com', 'Synthetic Cross Parent', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
        encode(sha256(convert_to('synthetic-cross-parent-' || attempt::text, 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:cross-parent-recipient', 'UTF8')), 'hex')) AS cr;
      PERFORM public.cancel_reader_invitation('00000000-0000-4000-8000-000000000701', invite_id);
    ELSE
      SELECT cr.invitation_id INTO invite_id
      FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000703',
        'cross-parent-recipient@example.com', 'Synthetic Cross Parent', ARRAY['00000000-0000-4000-8000-000000000720'::uuid],
        encode(sha256(convert_to('synthetic-cross-parent-' || attempt::text, 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:cross-parent-recipient', 'UTF8')), 'hex')) AS cr;
      PERFORM public.cancel_reader_invitation('00000000-0000-4000-8000-000000000703', invite_id);
    END IF;
    UPDATE public.reader_invitation_send_events
    SET created_at = clock_timestamp() - interval '2 hours'
    WHERE recipient_key_hmac = encode(sha256(convert_to('synthetic-hmac:cross-parent-recipient', 'UTF8')), 'hex');
  END LOOP;
  denied := false;
  BEGIN
    PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000703',
      'cross-parent-recipient@example.com', 'Synthetic Cross Parent', ARRAY['00000000-0000-4000-8000-000000000720'::uuid],
      encode(sha256(convert_to('synthetic-cross-parent-fourth', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:cross-parent-recipient', 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: recipient_daily'
     OR (SELECT count(*) FROM public.reader_invitations WHERE email = 'cross-parent-recipient@example.com') <> 3 THEN
    RAISE EXCEPTION 'Recipient invitation limits must combine invitations across Parents';
  END IF;
  RAISE NOTICE 'PASS rolling recipient limit counts cancelled invitations across Parents';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE attempt integer; invite_id uuid; denied boolean; failure_message text;
BEGIN
  FOR attempt IN 1..10 LOOP
    PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
      format('synthetic-shelf-cap-%s@example.com', attempt), 'Synthetic Bookshelf Cap',
      ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
      encode(sha256(convert_to('synthetic-shelf-cap-token-' || attempt::text, 'UTF8')), 'hex'),
      encode(sha256(convert_to('synthetic-hmac:shelf-cap:' || attempt::text, 'UTF8')), 'hex'));
  END LOOP;
  UPDATE public.reader_invitations
  SET created_at = clock_timestamp() - interval '2 hours'
  WHERE created_by = '00000000-0000-4000-8000-000000000701'
    AND email LIKE 'synthetic-shelf-cap-%@example.com';
  UPDATE public.reader_invitation_send_events e
  SET created_at = clock_timestamp() - interval '2 hours'
  WHERE e.created_by = '00000000-0000-4000-8000-000000000701'
    AND e.kind = 'create'
    AND e.invitation_id IN (
      SELECT i.id FROM public.reader_invitations i
      WHERE i.created_by = '00000000-0000-4000-8000-000000000701'
        AND i.email LIKE 'synthetic-shelf-cap-%@example.com'
    );
  DELETE FROM public.reader_invitations
  WHERE created_by = '00000000-0000-4000-8000-000000000701'
    AND email LIKE 'synthetic-shelf-cap-%@example.com';
  IF (SELECT count(*) FROM public.reader_invitation_send_events e
      WHERE e.kind = 'create'
        AND e.bookshelf_ids @> ARRAY['00000000-0000-4000-8000-000000000710'::uuid]
        AND e.created_at >= now() - interval '24 hours') <> 10 THEN
    RAISE EXCEPTION 'Deleting invitation rows must leave the ten Bookshelf create events in the ledger';
  END IF;
  denied := false;
  BEGIN
    PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
      'synthetic-eleventh-shelf-cap@example.com', 'Synthetic Bookshelf Cap', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
      encode(sha256(convert_to('synthetic-eleventh-shelf-cap', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-eleventh-shelf-cap', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: bookshelf'
     OR EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'synthetic-eleventh-shelf-cap@example.com') THEN
    RAISE EXCEPTION 'The 11th Bookshelf invitation in 24 hours must fail without creating a row';
  END IF;
  RAISE NOTICE 'PASS Bookshelf create cap remains after invitation rows are deleted';
END $$;

DO $$
DECLARE
  attempt integer;
  invite_id uuid := '00000000-0000-4000-8000-000000000780';
  returned_count integer;
  reused boolean;
  stage_hash text;
BEGIN
  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, expires_at, recipient_key_hmac)
  VALUES (invite_id, '00000000-0000-4000-8000-000000000716', 'synthetic-stage-send-cap@example.com',
    'Synthetic Stage Send Cap', encode(sha256(convert_to('synthetic-stage-send-original', 'UTF8')), 'hex'),
    now() + interval '7 days', encode(sha256(convert_to('synthetic-hmac:stage-send-cap', 'UTF8')), 'hex'));
  INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  VALUES (invite_id, '00000000-0000-4000-8000-000000000722');
  FOR attempt IN 1..3 LOOP
    IF attempt > 1 THEN
      UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '25 hours'
      WHERE invitation_id = invite_id;
      UPDATE public.reader_invitations SET last_stage_at = clock_timestamp() - interval '61 seconds'
      WHERE id = invite_id;
    END IF;
    stage_hash := encode(sha256(convert_to('synthetic-stage-send-' || attempt::text, 'UTF8')), 'hex');
    SELECT s.staged_send_count, s.reused INTO returned_count, reused
    FROM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000716', invite_id,
      stage_hash, 'synthetic-stage-send-ciphertext') AS s;
    IF returned_count <> attempt OR (attempt = 1 AND reused) OR (attempt > 1 AND NOT reused) THEN
      RAISE EXCEPTION 'The first three sends must stay in one capped staged-token batch';
    END IF;
  END LOOP;
  IF (SELECT staged_send_count FROM public.reader_invitations WHERE id = invite_id) <> 3 THEN
    RAISE EXCEPTION 'A resend batch must track exactly three send attempts';
  END IF;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '25 hours'
  WHERE invitation_id = invite_id;
  UPDATE public.reader_invitations SET last_stage_at = clock_timestamp() - interval '61 seconds'
  WHERE id = invite_id;
  stage_hash := encode(sha256(convert_to('synthetic-stage-send-rollover', 'UTF8')), 'hex');
  SELECT s.staged_send_count, s.reused INTO returned_count, reused
  FROM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000716', invite_id,
    stage_hash, 'synthetic-stage-send-rollover-ciphertext') AS s;
  IF reused OR returned_count <> 1
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = invite_id) <> stage_hash THEN
    RAISE EXCEPTION 'An exhausted resend batch must roll over to a new token after cooldown';
  END IF;
  RAISE NOTICE 'PASS exhausted resend batches start a new token after cooldown';
END $$;

DO $$
DECLARE
  invite_id uuid := '00000000-0000-4000-8000-000000000781';
  denied boolean;
  failure_message text;
  stage_hash text := encode(sha256(convert_to('synthetic-stage-window-sixth', 'UTF8')), 'hex');
BEGIN
  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, expires_at, recipient_key_hmac)
  VALUES (invite_id, '00000000-0000-4000-8000-000000000716', 'synthetic-stage-window@example.com',
    'Synthetic Stage Window', encode(sha256(convert_to('synthetic-stage-window-original', 'UTF8')), 'hex'),
    now() + interval '7 days', encode(sha256(convert_to('synthetic-hmac:stage-window', 'UTF8')), 'hex'));
  INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  VALUES (invite_id, '00000000-0000-4000-8000-000000000722');
  -- Distinct synthetic keys isolate the per-invitation batch cap from the
  -- stricter recipient-wide daily cap.
  INSERT INTO public.reader_invitation_send_events (invitation_id, created_by, recipient_key_hmac, kind, created_at)
  SELECT invite_id, '00000000-0000-4000-8000-000000000716',
    encode(sha256(convert_to('synthetic-hmac:stage-window-history:' || n::text, 'UTF8')), 'hex'),
    'new_batch', clock_timestamp() - interval '23 hours'
  FROM generate_series(1, 5) AS series(n);
  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000716', invite_id,
      stage_hash, 'synthetic-stage-window-ciphertext');
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: resend'
     OR (SELECT resend_stage_count FROM public.reader_invitations WHERE id = invite_id) <> 0 THEN
    RAISE EXCEPTION 'A sixth new resend batch in 24 hours must fail without using the legacy counter';
  END IF;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '25 hours'
  WHERE invitation_id = invite_id;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000716', invite_id,
    stage_hash, 'synthetic-stage-window-ciphertext');
  IF (SELECT resend_stage_count FROM public.reader_invitations WHERE id = invite_id) <> 0
     OR (SELECT resend_window_started_at FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL
     OR (SELECT count(*) FROM public.reader_invitation_send_events
         WHERE invitation_id = invite_id AND kind = 'new_batch'
           AND created_at >= clock_timestamp() - interval '24 hours') <> 1 THEN
    RAISE EXCEPTION 'Rolling resend batch counts must reset based on event time';
  END IF;
  RAISE NOTICE 'PASS new resend batches are capped at five per rolling 24 hours';
END $$;

DO $$
DECLARE invite_id uuid; denied boolean; failure_message text;
  first_hash text := encode(sha256(convert_to('synthetic-cooldown-stage-one', 'UTF8')), 'hex');
  second_hash text := encode(sha256(convert_to('synthetic-cooldown-stage-two', 'UTF8')), 'hex');
  third_hash text := encode(sha256(convert_to('synthetic-cooldown-stage-three', 'UTF8')), 'hex');
BEGIN
  SELECT cr.invitation_id INTO invite_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'synthetic-cooldown@example.com', 'Synthetic Cooldown', ARRAY['00000000-0000-4000-8000-000000000711'::uuid],
    encode(sha256(convert_to('synthetic-cooldown-original', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-cooldown-original', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 hours'
  WHERE invitation_id = invite_id;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', invite_id,
    first_hash, 'synthetic-cooldown-stage-one-ciphertext');
  PERFORM public.discard_staged_reader_invitation_resend('00000000-0000-4000-8000-000000000701', invite_id, first_hash);

  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', invite_id,
      second_hash, 'synthetic-cooldown-stage-two-ciphertext');
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: cooldown'
     OR EXISTS (SELECT 1 FROM public.reader_invitation_send_events
       WHERE invitation_id = invite_id AND kind = 'new_batch') THEN
    RAISE EXCEPTION 'A discarded new batch must leave cooldown active and refund its event';
  END IF;

  UPDATE public.reader_invitations SET last_stage_at = now() - interval '61 seconds' WHERE id = invite_id;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', invite_id,
    second_hash, 'synthetic-cooldown-stage-two-ciphertext');
  PERFORM public.finalize_reader_invitation_resend('00000000-0000-4000-8000-000000000701', invite_id, second_hash);
  IF (SELECT count(*) FROM public.reader_invitation_send_events
      WHERE invitation_id = invite_id AND kind = 'new_batch') <> 1 THEN
    RAISE EXCEPTION 'Finalizing a resend must preserve its event-ledger batch count';
  END IF;

  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '61 seconds'
  WHERE invitation_id = invite_id AND kind = 'new_batch';
  UPDATE public.reader_invitations SET last_stage_at = now() - interval '61 seconds' WHERE id = invite_id;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', invite_id,
    third_hash, 'synthetic-cooldown-stage-three-ciphertext');
  PERFORM public.cancel_reader_invitation('00000000-0000-4000-8000-000000000701', invite_id);
  IF (SELECT count(*) FROM public.reader_invitation_send_events
      WHERE invitation_id = invite_id AND kind = 'new_batch') <> 2
     OR (SELECT resend_stage_count FROM public.reader_invitations WHERE id = invite_id) <> 0
     OR (SELECT staged_created_at FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Cancelling an invitation must preserve event history and clear the current stage';
  END IF;
  RAISE NOTICE 'PASS new resend batches enforce cooldown and keep rolling event history';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE invite_id uuid := '00000000-0000-4000-8000-000000000782';
  finalize_hash text := encode(sha256(convert_to('synthetic-expired-stage-finalize-token', 'UTF8')), 'hex');
  accept_hash text := encode(sha256(convert_to('synthetic-expired-stage-accept-token', 'UTF8')), 'hex');
  finalized_at timestamptz; accept_result integer;
BEGIN
  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, status, expires_at, recipient_key_hmac)
  VALUES (invite_id, '00000000-0000-4000-8000-000000000716', 'synthetic-expired-stage@example.com',
    'Synthetic Expired Stage', encode(sha256(convert_to('synthetic-expired-stage-original', 'UTF8')), 'hex'),
    'expired', now() - interval '1 minute', encode(sha256(convert_to('synthetic-hmac:expired-stage', 'UTF8')), 'hex'));
  INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  VALUES (invite_id, '00000000-0000-4000-8000-000000000722');
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000716', invite_id,
    finalize_hash, 'synthetic-expired-stage-finalize-ciphertext');
  UPDATE public.reader_invitations SET staged_expires_at = now() - interval '1 minute'
  WHERE id = invite_id;
  finalized_at := public.finalize_reader_invitation_resend(
    '00000000-0000-4000-8000-000000000716', invite_id, finalize_hash);
  IF finalized_at IS NOT NULL THEN RAISE EXCEPTION 'An expired staged token must not finalize'; END IF;
  IF (SELECT status FROM public.reader_invitations WHERE id = invite_id) <> 'expired'
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL
     OR (SELECT staged_token_ciphertext FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL
     OR (SELECT staged_expires_at FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL
     OR (SELECT staged_send_count FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL
     OR (SELECT staged_created_at FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL
     OR (SELECT staged_previous_status FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Expired resend cleanup must clear staged fields and restore the prior status';
  END IF;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '61 seconds'
  WHERE invitation_id = invite_id;
  UPDATE public.reader_invitations SET last_stage_at = now() - interval '61 seconds' WHERE id = invite_id;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000716', invite_id,
    accept_hash, 'synthetic-expired-stage-accept-ciphertext');
  UPDATE public.reader_invitations SET staged_expires_at = now() - interval '1 minute'
  WHERE id = invite_id;
  accept_result := public.accept_reader_invitation(accept_hash,
    '00000000-0000-4000-8000-000000000717', 'synthetic-expired-stage@example.com');
  IF accept_result <> -1 OR (SELECT status FROM public.reader_invitations WHERE id = invite_id) <> 'expired'
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL
     OR (SELECT staged_token_ciphertext FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL THEN
    RAISE EXCEPTION 'An expired staged token must not accept and its stage must be cleared';
  END IF;
  RAISE NOTICE 'PASS expired resend cleanup restores status and rejects the staged token';
END $$;

DO $$
BEGIN
  PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'expired-reader@example.com', 'Synthetic Expired Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-expired-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-expired-token', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

RESET ROLE;
UPDATE public.reader_invitations SET expires_at = now() - interval '1 minute'
  WHERE created_by = '00000000-0000-4000-8000-000000000701' AND email = 'expired-reader@example.com';
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$
DECLARE denied boolean; result integer; v_invitation_id uuid;
BEGIN
  result := public.accept_reader_invitation(
    encode(sha256(convert_to('synthetic-create-accept-token', 'UTF8')), 'hex'),
    '00000000-0000-4000-8000-000000000702', 'accept-reader@example.com');
  IF result <> 0 THEN RAISE EXCEPTION 'Retry by the accepting Reader should be idempotent'; END IF;
  IF (SELECT status FROM public.reader_invitations
      WHERE email = 'accept-reader@example.com' AND created_by = '00000000-0000-4000-8000-000000000701')
       IS DISTINCT FROM 'accepted'
     OR (SELECT count(*) FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-000000000702' AND status = 'active') <> 2 THEN
    RAISE EXCEPTION 'An accepted Reader retry must leave the accepted invitation unchanged';
  END IF;

  denied := false;
  BEGIN
    PERFORM public.accept_reader_invitation(
      encode(sha256(convert_to('synthetic-create-accept-token', 'UTF8')), 'hex'),
      '00000000-0000-4000-8000-000000000707', 'accept-reader@example.com');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A different account must not reuse an accepted token'; END IF;
  IF (SELECT status FROM public.reader_invitations
      WHERE email = 'accept-reader@example.com' AND created_by = '00000000-0000-4000-8000-000000000701')
       IS DISTINCT FROM 'accepted'
     OR EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-000000000707') THEN
    RAISE EXCEPTION 'Rejected reuse of an accepted token must leave invitation state unchanged';
  END IF;

  PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'invited-target@example.com', 'Synthetic Invited Target', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-wrong-email-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-wrong-email-token', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  denied := false;
  BEGIN
    PERFORM public.accept_reader_invitation(
      encode(sha256(convert_to('synthetic-wrong-email-token', 'UTF8')), 'hex'),
      '00000000-0000-4000-8000-000000000707', 'wrong-email-caller@example.com');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A mismatched invitee email must be rejected'; END IF;
  IF (SELECT status FROM public.reader_invitations WHERE email = 'invited-target@example.com')
       IS DISTINCT FROM 'pending'
     OR EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-000000000707') THEN
    RAISE EXCEPTION 'Rejected wrong-email acceptance must leave invitation state unchanged';
  END IF;

  denied := false;
  BEGIN
    PERFORM public.accept_reader_invitation(
      encode(sha256(convert_to('synthetic-expired-token', 'UTF8')), 'hex'),
      '00000000-0000-4000-8000-00000000070a', 'expired-reader@example.com');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'An expired invitation token must be rejected'; END IF;
  IF (SELECT status FROM public.reader_invitations WHERE email = 'expired-reader@example.com')
       IS DISTINCT FROM 'pending'
     OR EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-00000000070a') THEN
    RAISE EXCEPTION 'Rejected expired acceptance must leave invitation state unchanged';
  END IF;

  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'cancelled-reader@example.com', 'Synthetic Cancelled Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-cancelled-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-cancelled-token', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  PERFORM public.cancel_reader_invitation('00000000-0000-4000-8000-000000000701', v_invitation_id);
  denied := false;
  BEGIN
    PERFORM public.accept_reader_invitation(
      encode(sha256(convert_to('synthetic-cancelled-token', 'UTF8')), 'hex'),
      '00000000-0000-4000-8000-00000000070b', 'cancelled-reader@example.com');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A cancelled invitation token must be rejected'; END IF;
  IF (SELECT status FROM public.reader_invitations WHERE id = v_invitation_id)
       IS DISTINCT FROM 'cancelled'
     OR EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-00000000070b') THEN
    RAISE EXCEPTION 'Rejected cancelled acceptance must leave invitation state unchanged';
  END IF;
  RAISE NOTICE 'PASS wrong email expired and cancelled tokens are rejected; accepted Reader retry is idempotent';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE v_invitation_id uuid; denied boolean;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'decline-reader@example.com', 'Synthetic Declining Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-decline-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-decline-token', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  PERFORM public.decline_reader_invitation(
    encode(sha256(convert_to('synthetic-decline-token', 'UTF8')), 'hex'),
    '00000000-0000-4000-8000-000000000708', 'decline-reader@example.com');
  IF (SELECT status FROM public.reader_invitations WHERE id = v_invitation_id) <> 'declined'
     OR (SELECT status FROM public.reader_invitation_bookshelves ib WHERE ib.invitation_id = v_invitation_id) <> 'declined'
     OR EXISTS (SELECT 1 FROM public.bookshelf_members WHERE user_id = '00000000-0000-4000-8000-000000000708') THEN
    RAISE EXCEPTION 'Declining must mark the invitation and create no membership';
  END IF;

  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'decline-target@example.com', 'Synthetic Decline Target', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-wrong-decline-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-wrong-decline-token', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  denied := false;
  BEGIN
    PERFORM public.decline_reader_invitation(
      encode(sha256(convert_to('synthetic-wrong-decline-token', 'UTF8')), 'hex'),
      '00000000-0000-4000-8000-000000000709', 'wrong-decline-caller@example.com');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Decline with a non-invitee email must be rejected'; END IF;
  IF (SELECT status FROM public.reader_invitations WHERE id = v_invitation_id)
       IS DISTINCT FROM 'pending'
     OR (SELECT status FROM public.reader_invitation_bookshelves WHERE invitation_id = v_invitation_id)
       IS DISTINCT FROM 'pending'
     OR EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-000000000709') THEN
    RAISE EXCEPTION 'Rejected wrong-email decline must leave invitation state unchanged';
  END IF;
  RAISE NOTICE 'PASS decline marks pending invitation without membership and rejects wrong email';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE v_invitation_id uuid; denied boolean;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'cancel-test-reader@example.com', 'Synthetic Cancel Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-cancel-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-cancel-token', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  denied := false;
  BEGIN
    PERFORM public.cancel_reader_invitation('00000000-0000-4000-8000-000000000703', v_invitation_id);
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A different Parent must not cancel this invitation'; END IF;
  IF (SELECT status FROM public.reader_invitations WHERE id = v_invitation_id)
       IS DISTINCT FROM 'pending'
     OR (SELECT status FROM public.reader_invitation_bookshelves WHERE invitation_id = v_invitation_id)
       IS DISTINCT FROM 'pending'
     OR (SELECT token_hash FROM public.reader_invitations WHERE id = v_invitation_id)
       IS DISTINCT FROM encode(sha256(convert_to('synthetic-cancel-token', 'UTF8')), 'hex') THEN
    RAISE EXCEPTION 'Rejected cancellation by another Parent must leave invitation state unchanged';
  END IF;
  PERFORM public.cancel_reader_invitation('00000000-0000-4000-8000-000000000701', v_invitation_id);
  IF (SELECT status FROM public.reader_invitations WHERE id = v_invitation_id) <> 'cancelled'
     OR (SELECT count(*) FROM public.reader_invitation_bookshelves
       WHERE invitation_id = v_invitation_id AND status = 'cancelled') <> 1 THEN
    RAISE EXCEPTION 'The creating Parent must cancel the pending invitation and its Bookshelf rows';
  END IF;
  RAISE NOTICE 'PASS creating Parent cancels pending invitation; other Parent is denied';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE v_invitation_id uuid; denied boolean;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'resend-reader@example.com', 'Synthetic Resend Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-resend-old-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-resend-old-token', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 hours'
  WHERE invitation_id = v_invitation_id;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    encode(sha256(convert_to('synthetic-resend-new-token', 'UTF8')), 'hex'), 'synthetic-test-ciphertext');
  PERFORM public.finalize_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    encode(sha256(convert_to('synthetic-resend-new-token', 'UTF8')), 'hex'));
  IF (SELECT token_hash FROM public.reader_invitations WHERE id = v_invitation_id)
       <> encode(sha256(convert_to('synthetic-resend-new-token', 'UTF8')), 'hex')
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = v_invitation_id) IS NOT NULL
     OR (SELECT staged_created_at FROM public.reader_invitations WHERE id = v_invitation_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Finalizing a resend must activate the staged hash and clear its stage';
  END IF;
  denied := false;
  BEGIN
    PERFORM public.accept_reader_invitation(
      encode(sha256(convert_to('synthetic-resend-old-token', 'UTF8')), 'hex'),
      '00000000-0000-4000-8000-00000000070d', 'resend-reader@example.com');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'The old token must not accept after a resend is finalized'; END IF;
  IF (SELECT status FROM public.reader_invitations WHERE id = v_invitation_id)
       IS DISTINCT FROM 'pending'
     OR (SELECT token_hash FROM public.reader_invitations WHERE id = v_invitation_id)
       IS DISTINCT FROM encode(sha256(convert_to('synthetic-resend-new-token', 'UTF8')), 'hex')
     OR EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-00000000070d') THEN
    RAISE EXCEPTION 'Rejected old resend token must leave the invitation unchanged';
  END IF;
  PERFORM public.accept_reader_invitation(
    encode(sha256(convert_to('synthetic-resend-new-token', 'UTF8')), 'hex'),
    '00000000-0000-4000-8000-00000000070d', 'resend-reader@example.com');

  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'discard-reader@example.com', 'Synthetic Discard Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-discard-old-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-discard-old-token', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 hours'
  WHERE invitation_id = v_invitation_id;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    encode(sha256(convert_to('synthetic-discard-new-token', 'UTF8')), 'hex'), 'synthetic-discard-ciphertext');
  PERFORM public.discard_staged_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    encode(sha256(convert_to('synthetic-discard-new-token', 'UTF8')), 'hex'));
  IF (SELECT token_hash FROM public.reader_invitations WHERE id = v_invitation_id)
       <> encode(sha256(convert_to('synthetic-discard-old-token', 'UTF8')), 'hex')
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = v_invitation_id) IS NOT NULL
     OR (SELECT staged_created_at FROM public.reader_invitations WHERE id = v_invitation_id) IS NOT NULL
     OR (SELECT status FROM public.reader_invitations WHERE id = v_invitation_id) <> 'pending' THEN
    RAISE EXCEPTION 'Discarding a staged resend must preserve the original pending token';
  END IF;
  PERFORM public.accept_reader_invitation(
    encode(sha256(convert_to('synthetic-discard-old-token', 'UTF8')), 'hex'),
    '00000000-0000-4000-8000-00000000070e', 'discard-reader@example.com');
  RAISE NOTICE 'PASS resend rotates token after finalize and discard preserves the old token';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE
  v_invitation_id uuid;
  v_denied boolean := false;
  v_affected integer;
  v_original_hash text := encode(sha256(convert_to('synthetic-discard-safety-original', 'UTF8')), 'hex');
  v_discarded_hash text := encode(sha256(convert_to('synthetic-discard-safety-staged', 'UTF8')), 'hex');
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'discarded-resend@example.com', 'Synthetic Discarded Resend Reader', ARRAY['00000000-0000-4000-8000-000000000711'::uuid],
    v_original_hash,
    encode(sha256(convert_to('synthetic-hmac:' || (v_original_hash), 'UTF8')), 'hex')) AS cr;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 hours'
  WHERE invitation_id = v_invitation_id;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    v_discarded_hash, 'synthetic-discard-safety-ciphertext');
  PERFORM public.discard_staged_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    v_discarded_hash);

  BEGIN
    PERFORM public.accept_reader_invitation(v_discarded_hash,
      '00000000-0000-4000-8000-00000000070f', 'discarded-resend@example.com');
  EXCEPTION WHEN SQLSTATE '42501' THEN v_denied := true;
  END;
  IF NOT v_denied OR EXISTS (SELECT 1 FROM public.bookshelf_members
      WHERE user_id = '00000000-0000-4000-8000-00000000070f') THEN
    RAISE EXCEPTION 'A discarded resend token must be rejected without creating membership';
  END IF;

  v_affected := public.accept_reader_invitation(v_original_hash,
    '00000000-0000-4000-8000-00000000070f', 'discarded-resend@example.com');
  IF v_affected <> 1
     OR (SELECT count(*) FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-00000000070f') <> 1
     OR NOT EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-00000000070f'
         AND bookshelf_id = '00000000-0000-4000-8000-000000000711'
         AND role = 'reader' AND status = 'active') THEN
    RAISE EXCEPTION 'The original token must accept and create exactly the selected membership';
  END IF;
  RAISE NOTICE 'PASS discarded resend token is rejected and the original token still accepts';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE
  v_original_invitation uuid;
  v_staged_invitation uuid;
  v_affected integer;
  v_original_hash text := encode(sha256(convert_to('synthetic-while-staged-original', 'UTF8')), 'hex');
  v_original_invite_staged_hash text := encode(sha256(convert_to('synthetic-while-staged-original-next', 'UTF8')), 'hex');
  v_second_original_hash text := encode(sha256(convert_to('synthetic-while-staged-second-original', 'UTF8')), 'hex');
  v_staged_hash text := encode(sha256(convert_to('synthetic-while-staged-usable', 'UTF8')), 'hex');
BEGIN
  SELECT cr.invitation_id INTO v_original_invitation
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'staged-original@example.com', 'Synthetic Staged Original Reader', ARRAY['00000000-0000-4000-8000-000000000712'::uuid],
    v_original_hash,
    encode(sha256(convert_to('synthetic-hmac:' || (v_original_hash), 'UTF8')), 'hex')) AS cr;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 hours'
  WHERE invitation_id = v_original_invitation;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_original_invitation,
    v_original_invite_staged_hash, 'synthetic-original-stage-ciphertext');
  IF (SELECT token_hash FROM public.reader_invitations WHERE id = v_original_invitation) <> v_original_hash
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = v_original_invitation) <> v_original_invite_staged_hash THEN
    RAISE EXCEPTION 'Staging must preserve the original token hash until finalize';
  END IF;
  v_affected := public.accept_reader_invitation(v_original_hash,
    '00000000-0000-4000-8000-000000000713', 'staged-original@example.com');
  IF v_affected <> 1
     OR (SELECT count(*) FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-000000000713') <> 1
     OR NOT EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-000000000713'
         AND bookshelf_id = '00000000-0000-4000-8000-000000000712'
         AND role = 'reader' AND status = 'active') THEN
    RAISE EXCEPTION 'The original pending token must remain usable while a resend is staged';
  END IF;

  SELECT cr.invitation_id INTO v_staged_invitation
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'staged-token@example.com', 'Synthetic Staged Token Reader', ARRAY['00000000-0000-4000-8000-000000000711'::uuid],
    v_second_original_hash,
    encode(sha256(convert_to('synthetic-hmac:' || (v_second_original_hash), 'UTF8')), 'hex')) AS cr;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 hours'
  WHERE invitation_id = v_staged_invitation;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_staged_invitation,
    v_staged_hash, 'synthetic-staged-token-ciphertext');
  v_affected := public.accept_reader_invitation(v_staged_hash,
    '00000000-0000-4000-8000-000000000714', 'staged-token@example.com');
  IF v_affected <> 1
     OR (SELECT count(*) FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-000000000714') <> 1
     OR NOT EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE user_id = '00000000-0000-4000-8000-000000000714'
         AND bookshelf_id = '00000000-0000-4000-8000-000000000711'
         AND role = 'reader' AND status = 'active') THEN
    RAISE EXCEPTION 'The staged pending token must be usable before finalize';
  END IF;
  RAISE NOTICE 'PASS while a resend is staged the original and staged tokens both stay usable';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE
  v_invitation_id uuid;
  v_first_hash text := encode(sha256(convert_to('synthetic-reused-stage-first', 'UTF8')), 'hex');
  v_second_hash text := encode(sha256(convert_to('synthetic-reused-stage-second', 'UTF8')), 'hex');
  v_returned_hash text;
  v_reused boolean;
  v_denied boolean := false;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'reused-stage@example.com', 'Synthetic Reused Stage Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-reused-stage-original', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-reused-stage-original', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 hours'
  WHERE invitation_id = v_invitation_id;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    v_first_hash, 'synthetic-reused-stage-first-ciphertext');
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '61 seconds'
  WHERE invitation_id = v_invitation_id AND kind = 'new_batch';
  UPDATE public.reader_invitations SET last_stage_at = clock_timestamp() - interval '61 seconds'
  WHERE id = v_invitation_id;
  SELECT staged_token_hash, reused INTO v_returned_hash, v_reused
  FROM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    v_second_hash, 'synthetic-reused-stage-second-ciphertext');
  IF NOT v_reused OR v_returned_hash <> v_first_hash
     OR (SELECT staged_send_count FROM public.reader_invitations WHERE id = v_invitation_id) <> 2 THEN
    RAISE EXCEPTION 'The second resend stage must reuse the first token and increment its send count';
  END IF;

  BEGIN
    PERFORM public.discard_staged_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
      v_first_hash);
  EXCEPTION WHEN SQLSTATE '42501' THEN v_denied := true;
  END;
  IF NOT v_denied
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = v_invitation_id) <> v_first_hash
     OR (SELECT staged_send_count FROM public.reader_invitations WHERE id = v_invitation_id) <> 2 THEN
    RAISE EXCEPTION 'A reused staged token must not be discarded';
  END IF;
  RAISE NOTICE 'PASS a reused resend stage cannot be discarded';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE v_invitation_id uuid;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'expired-resend@example.com', 'Synthetic Expired Resend Reader', ARRAY['00000000-0000-4000-8000-000000000712'::uuid],
    encode(sha256(convert_to('synthetic-expired-resend-original', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-expired-resend-original', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

RESET ROLE;
UPDATE public.reader_invitations
SET status = 'expired', expires_at = now() - interval '1 minute'
WHERE created_by = '00000000-0000-4000-8000-000000000701' AND email = 'expired-resend@example.com';
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$
DECLARE
  v_invitation_id uuid;
  v_original_hash text := encode(sha256(convert_to('synthetic-expired-resend-original', 'UTF8')), 'hex');
  v_staged_hash text := encode(sha256(convert_to('synthetic-expired-resend-staged', 'UTF8')), 'hex');
  v_denied boolean := false;
BEGIN
  SELECT id INTO v_invitation_id FROM public.reader_invitations
  WHERE created_by = '00000000-0000-4000-8000-000000000701' AND email = 'expired-resend@example.com';
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    v_staged_hash, 'synthetic-expired-resend-ciphertext');
  PERFORM public.discard_staged_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    v_staged_hash);
  IF (SELECT status FROM public.reader_invitations WHERE id = v_invitation_id) <> 'expired'
     OR (SELECT expires_at FROM public.reader_invitations WHERE id = v_invitation_id) >= now()
     OR (SELECT token_hash FROM public.reader_invitations WHERE id = v_invitation_id) <> v_original_hash
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = v_invitation_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Discarding a resend must restore the expired invitation state and original hash';
  END IF;
  BEGIN
    PERFORM public.accept_reader_invitation(v_original_hash,
      '00000000-0000-4000-8000-000000000715', 'expired-resend@example.com');
  EXCEPTION WHEN SQLSTATE '42501' THEN v_denied := true;
  END;
  IF NOT v_denied OR EXISTS (SELECT 1 FROM public.bookshelf_members
      WHERE user_id = '00000000-0000-4000-8000-000000000715') THEN
    RAISE EXCEPTION 'The restored expired invitation token must remain rejected';
  END IF;
  RAISE NOTICE 'PASS discarding a resend of an expired invitation restores expired';
END $$;

DO $$
DECLARE v_invitation_id uuid; denied boolean;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'stage-owner-test@example.com', 'Synthetic Stage Owner', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-noncreator-stage-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-noncreator-stage-token', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000703', v_invitation_id,
      encode(sha256(convert_to('synthetic-noncreator-stage-next-token', 'UTF8')), 'hex'), 'synthetic-stage-ciphertext');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A non-creator Parent must not stage a resend'; END IF;
  IF (SELECT token_hash FROM public.reader_invitations WHERE id = v_invitation_id)
       IS DISTINCT FROM encode(sha256(convert_to('synthetic-noncreator-stage-token', 'UTF8')), 'hex')
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = v_invitation_id) IS NOT NULL
     OR (SELECT staged_token_ciphertext FROM public.reader_invitations WHERE id = v_invitation_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Rejected resend staging by another Parent must leave invitation state unchanged';
  END IF;
  RAISE NOTICE 'PASS only the creating Parent can stage a resend';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

DO $$
DECLARE v_invitation_id uuid; denied boolean;
BEGIN
  INSERT INTO public.stories (id, created_by, story_type, title)
  VALUES ('00000000-0000-4000-8000-000000000783', '00000000-0000-4000-8000-00000000070c',
    'personal', 'Synthetic Removed Reader Story');
  INSERT INTO public.story_bookshelves (story_id, bookshelf_id)
  VALUES ('00000000-0000-4000-8000-000000000783', '00000000-0000-4000-8000-000000000710');
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'remove-reader@example.com', 'Synthetic Removed Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-remove-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-remove-token', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  PERFORM public.accept_reader_invitation(
    encode(sha256(convert_to('synthetic-remove-token', 'UTF8')), 'hex'),
    '00000000-0000-4000-8000-00000000070c', 'remove-reader@example.com');
  PERFORM public.remove_bookshelf_reader('00000000-0000-4000-8000-000000000701',
    '00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-00000000070c');
  IF (SELECT status FROM public.bookshelf_members
      WHERE bookshelf_id = '00000000-0000-4000-8000-000000000710'
        AND user_id = '00000000-0000-4000-8000-00000000070c') <> 'removed'
     OR (SELECT status FROM public.reader_invitation_bookshelves ib WHERE ib.invitation_id = v_invitation_id) <> 'removed' THEN
    RAISE EXCEPTION 'Removing a Reader must mark the membership and invitation Bookshelf row removed';
  END IF;
  denied := false;
  BEGIN
    PERFORM public.remove_bookshelf_reader('00000000-0000-4000-8000-000000000706',
      '00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-000000000702');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'A Reader must not remove another Reader'; END IF;
  IF (SELECT status FROM public.bookshelf_members
      WHERE bookshelf_id = '00000000-0000-4000-8000-000000000710'
        AND user_id = '00000000-0000-4000-8000-000000000702') IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Rejected Reader removal must leave the active Reader unchanged';
  END IF;
  denied := false;
  BEGIN
    PERFORM public.remove_bookshelf_reader('00000000-0000-4000-8000-000000000703',
      '00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-000000000702');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Another family Parent must not remove this Reader'; END IF;
  IF (SELECT status FROM public.bookshelf_members
      WHERE bookshelf_id = '00000000-0000-4000-8000-000000000710'
        AND user_id = '00000000-0000-4000-8000-000000000702') IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Rejected removal by another family Parent must leave the active Reader unchanged';
  END IF;
  RAISE NOTICE 'PASS Parent removes accepted Reader; Reader and other family Parent are denied';
END $$;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000070c","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-00000000070c';
DO $$
DECLARE visible_stories bigint;
BEGIN
  SELECT count(*) INTO visible_stories FROM public.stories
  WHERE id = '00000000-0000-4000-8000-000000000783';
  IF visible_stories <> 0 THEN
    RAISE EXCEPTION 'A removed Reader must no longer read Stories on that Bookshelf';
  END IF;
  RAISE NOTICE 'PASS removed Reader cannot read Stories on the removed Bookshelf';
END $$;

RESET ROLE;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
DECLARE invite_id uuid := '00000000-0000-4000-8000-000000000784';
  staged_hash text := encode(sha256(convert_to('synthetic-inactive-parent-stage', 'UTF8')), 'hex');
  denied boolean;
BEGIN
  UPDATE public.bookshelf_members SET status = 'active'
  WHERE bookshelf_id = '00000000-0000-4000-8000-000000000721'
    AND user_id = '00000000-0000-4000-8000-000000000705' AND role = 'parent';
  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, expires_at, recipient_key_hmac)
  VALUES (invite_id, '00000000-0000-4000-8000-000000000705', 'synthetic-inactive-parent@example.com',
    'Synthetic Inactive Parent Fixture', encode(sha256(convert_to('synthetic-inactive-parent-original', 'UTF8')), 'hex'),
    now() + interval '7 days', encode(sha256(convert_to('synthetic-hmac:inactive-parent', 'UTF8')), 'hex'));
  INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  VALUES (invite_id, '00000000-0000-4000-8000-000000000721');
  INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
  VALUES ('00000000-0000-4000-8000-000000000721', '00000000-0000-4000-8000-000000000702', 'reader', 'active');
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000705', invite_id,
    staged_hash, 'synthetic-inactive-parent-stage-ciphertext');
  UPDATE public.bookshelf_members SET status = 'removed'
  WHERE bookshelf_id = '00000000-0000-4000-8000-000000000721'
    AND user_id = '00000000-0000-4000-8000-000000000705' AND role = 'parent';

  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000705', invite_id,
      encode(sha256(convert_to('synthetic-inactive-parent-stage-again', 'UTF8')), 'hex'),
      'synthetic-inactive-parent-stage-again-ciphertext');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'An inactive Parent must not stage a resend'; END IF;

  denied := false;
  BEGIN
    PERFORM public.finalize_reader_invitation_resend('00000000-0000-4000-8000-000000000705', invite_id, staged_hash);
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'An inactive Parent must not finalize a resend'; END IF;

  denied := false;
  BEGIN
    PERFORM public.discard_staged_reader_invitation_resend('00000000-0000-4000-8000-000000000705', invite_id, staged_hash);
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'An inactive Parent must not discard a resend'; END IF;

  denied := false;
  BEGIN
    PERFORM public.cancel_reader_invitation('00000000-0000-4000-8000-000000000705', invite_id);
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'An inactive Parent must not cancel an invitation'; END IF;

  denied := false;
  BEGIN
    PERFORM public.remove_bookshelf_reader('00000000-0000-4000-8000-000000000705',
      '00000000-0000-4000-8000-000000000721', '00000000-0000-4000-8000-000000000702');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'An inactive Parent must not remove a Reader'; END IF;
  IF (SELECT status FROM public.bookshelf_members WHERE bookshelf_id = '00000000-0000-4000-8000-000000000721'
        AND user_id = '00000000-0000-4000-8000-000000000702') <> 'active' THEN
    RAISE EXCEPTION 'Rejected Reader removal by an inactive Parent must leave membership unchanged';
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000705","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000705';
DO $$
DECLARE visible_count bigint;
BEGIN
  SELECT count(*) INTO visible_count FROM public.list_bookshelf_readers('00000000-0000-4000-8000-000000000721');
  IF visible_count <> 0 THEN RAISE EXCEPTION 'An inactive Parent must see no Bookshelf Readers'; END IF;
  RAISE NOTICE 'PASS inactive owner receives no Readers from the Bookshelf listing';
END $$;

RESET ROLE;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
BEGIN
  IF (SELECT status FROM public.reader_invitations WHERE id = '00000000-0000-4000-8000-000000000784') <> 'pending'
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = '00000000-0000-4000-8000-000000000784')
       <> encode(sha256(convert_to('synthetic-inactive-parent-stage', 'UTF8')), 'hex') THEN
    RAISE EXCEPTION 'Denied inactive Parent operations must leave invitation state unchanged';
  END IF;
  RAISE NOTICE 'PASS inactive owner cannot use resend, cancel, remove, or list RPCs';
END $$;

SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
BEGIN
  IF (SELECT count(*) FROM public.reader_invitations) = 0
     OR (SELECT count(*) FROM public.reader_invitation_bookshelves) = 0 THEN
    RAISE EXCEPTION 'Invitation read-isolation fixtures must include rows in both tables';
  END IF;
  RAISE NOTICE 'PASS invitation read-isolation fixtures contain rows';
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$
DECLARE subject_id uuid; row_count bigint; denied boolean;
BEGIN
  FOR subject_id IN SELECT unnest(ARRAY[
    '00000000-0000-4000-8000-000000000701'::uuid,
    '00000000-0000-4000-8000-000000000702'::uuid,
    '00000000-0000-4000-8000-000000000703'::uuid,
    '00000000-0000-4000-8000-000000000704'::uuid]) LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', subject_id, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', subject_id::text, true);
    row_count := 0;
    denied := false;
    BEGIN SELECT count(*) INTO row_count FROM public.reader_invitations;
    EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied AND row_count <> 0 THEN RAISE EXCEPTION 'Authenticated user % read private invitations', subject_id; END IF;
    row_count := 0;
    denied := false;
    BEGIN SELECT count(*) INTO row_count FROM public.reader_invitation_bookshelves;
    EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied AND row_count <> 0 THEN RAISE EXCEPTION 'Authenticated user % read private invitation Bookshelves', subject_id; END IF;
  END LOOP;
  RAISE NOTICE 'PASS invitation table reads are isolated from Parent, Reader, invitee, and other family';
END $$;

RESET ROLE;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
BEGIN
  IF (SELECT count(*) FROM public.reader_invitations) = 0
     OR (SELECT count(*) FROM public.reader_invitation_bookshelves) = 0 THEN
    RAISE EXCEPTION 'Invitation read-isolation fixtures must include rows in both tables';
  END IF;
  RAISE NOTICE 'PASS invitation read-isolation fixtures contain rows';
END $$;

RESET ROLE;
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $$
DECLARE row_count bigint; denied boolean;
BEGIN
  row_count := 0; denied := false;
  BEGIN SELECT count(*) INTO row_count FROM public.reader_invitations;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied AND row_count <> 0 THEN RAISE EXCEPTION 'anon read private invitations'; END IF;
  row_count := 0; denied := false;
  BEGIN SELECT count(*) INTO row_count FROM public.reader_invitation_bookshelves;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied AND row_count <> 0 THEN RAISE EXCEPTION 'anon read private invitation Bookshelves'; END IF;
  RAISE NOTICE 'PASS anon cannot read invitation tables';
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000701","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000701';
DO $$
DECLARE denied boolean; affected bigint;
BEGIN
  denied := false;
  BEGIN INSERT INTO public.reader_invitations (id, created_by, email, token_hash, expires_at)
    VALUES ('00000000-0000-4000-8000-000000000778', '00000000-0000-4000-8000-000000000701',
      'authenticated-write@example.com', encode(sha256(convert_to('synthetic-auth-insert-token', 'UTF8')), 'hex'), now() + interval '1 day');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated Parent inserted a private invitation'; END IF;

  denied := false;
  BEGIN INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
    VALUES ('00000000-0000-4000-8000-000000000777', '00000000-0000-4000-8000-000000000711');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated Parent inserted a private invitation Bookshelf row'; END IF;

  denied := false; affected := 0;
  BEGIN UPDATE public.reader_invitations SET display_name = 'Synthetic Unauthorized Update'
    WHERE id = '00000000-0000-4000-8000-000000000777';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'authenticated Parent updated a private invitation'; END IF;

  denied := false; affected := 0;
  BEGIN UPDATE public.reader_invitation_bookshelves SET status = 'removed'
    WHERE invitation_id = '00000000-0000-4000-8000-000000000777';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'authenticated Parent updated private invitation Bookshelves'; END IF;

  denied := false; affected := 0;
  BEGIN DELETE FROM public.reader_invitations WHERE id = '00000000-0000-4000-8000-000000000777';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'authenticated Parent deleted a private invitation'; END IF;

  denied := false; affected := 0;
  BEGIN DELETE FROM public.reader_invitation_bookshelves
    WHERE invitation_id = '00000000-0000-4000-8000-000000000777';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'authenticated Parent deleted private invitation Bookshelves'; END IF;
  RAISE NOTICE 'PASS authenticated Parent cannot insert update or delete invitation rows';
END $$;

RESET ROLE;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.reader_invitations
      WHERE id = '00000000-0000-4000-8000-000000000778')
     OR EXISTS (SELECT 1 FROM public.reader_invitation_bookshelves
      WHERE invitation_id = '00000000-0000-4000-8000-000000000777'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000711')
     OR (SELECT count(*) FROM public.reader_invitations
      WHERE id = '00000000-0000-4000-8000-000000000777'
        AND display_name = 'Synthetic Direct Write Fixture' AND status = 'pending') <> 1
     OR (SELECT count(*) FROM public.reader_invitation_bookshelves
      WHERE invitation_id = '00000000-0000-4000-8000-000000000777'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000710' AND status = 'pending') <> 1 THEN
    RAISE EXCEPTION 'Authenticated write denials must leave invitation rows unchanged';
  END IF;
  RAISE NOTICE 'PASS authenticated write denials leave invitation rows unchanged';
END $$;

RESET ROLE;
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $$
DECLARE denied boolean; affected bigint;
BEGIN
  denied := false;
  BEGIN INSERT INTO public.reader_invitations (id, created_by, email, token_hash, expires_at)
    VALUES ('00000000-0000-4000-8000-000000000779', '00000000-0000-4000-8000-000000000701',
      'anon-write@example.com', encode(sha256(convert_to('synthetic-anon-insert-token', 'UTF8')), 'hex'), now() + interval '1 day');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'anon inserted a private invitation'; END IF;

  denied := false;
  BEGIN INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
    VALUES ('00000000-0000-4000-8000-000000000777', '00000000-0000-4000-8000-000000000712');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'anon inserted a private invitation Bookshelf row'; END IF;

  denied := false; affected := 0;
  BEGIN UPDATE public.reader_invitations SET display_name = 'Synthetic Unauthorized Update'
    WHERE id = '00000000-0000-4000-8000-000000000777';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'anon updated a private invitation'; END IF;

  denied := false; affected := 0;
  BEGIN UPDATE public.reader_invitation_bookshelves SET status = 'removed'
    WHERE invitation_id = '00000000-0000-4000-8000-000000000777';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'anon updated private invitation Bookshelves'; END IF;

  denied := false; affected := 0;
  BEGIN DELETE FROM public.reader_invitations WHERE id = '00000000-0000-4000-8000-000000000777';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'anon deleted a private invitation'; END IF;

  denied := false; affected := 0;
  BEGIN DELETE FROM public.reader_invitation_bookshelves
    WHERE invitation_id = '00000000-0000-4000-8000-000000000777';
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied AND affected > 0 THEN RAISE EXCEPTION 'anon deleted private invitation Bookshelves'; END IF;
  RAISE NOTICE 'PASS anon cannot insert update or delete invitation rows';
END $$;

RESET ROLE;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.reader_invitations
      WHERE id = '00000000-0000-4000-8000-000000000779')
     OR EXISTS (SELECT 1 FROM public.reader_invitation_bookshelves
      WHERE invitation_id = '00000000-0000-4000-8000-000000000777'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000712')
     OR (SELECT count(*) FROM public.reader_invitations
      WHERE id = '00000000-0000-4000-8000-000000000777'
        AND display_name = 'Synthetic Direct Write Fixture' AND status = 'pending') <> 1
     OR (SELECT count(*) FROM public.reader_invitation_bookshelves
      WHERE invitation_id = '00000000-0000-4000-8000-000000000777'
        AND bookshelf_id = '00000000-0000-4000-8000-000000000710' AND status = 'pending') <> 1 THEN
    RAISE EXCEPTION 'Anon write denials must leave invitation rows unchanged';
  END IF;
  RAISE NOTICE 'PASS anon write denials leave invitation rows unchanged';
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000701","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000701';
DO $$
DECLARE visible_count bigint;
BEGIN
  SELECT count(*) INTO visible_count FROM public.list_bookshelf_readers('00000000-0000-4000-8000-000000000710')
    WHERE reader_id IN ('00000000-0000-4000-8000-000000000702', '00000000-0000-4000-8000-000000000706')
      AND status = 'active';
  IF visible_count <> 2 THEN RAISE EXCEPTION 'Bookshelf Parent must see its active Readers'; END IF;
  RAISE NOTICE 'PASS Bookshelf Parent sees its Readers';
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000703","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000703';
DO $$
DECLARE denied boolean;
BEGIN
  denied := false;
  BEGIN PERFORM * FROM public.list_bookshelf_readers('00000000-0000-4000-8000-000000000710');
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Another family Parent must not list this Bookshelf Readers'; END IF;
  RAISE NOTICE 'PASS another family Parent cannot list this Bookshelf Readers';
END $$;

-- Verify function ACLs for all invitation mutations, then make real denied calls.
RESET ROLE;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
DECLARE function_name text;
BEGIN
  FOREACH function_name IN ARRAY ARRAY[
    'public.create_reader_invitation(uuid, text, text, uuid[], text, text)',
    'public.stage_reader_invitation_resend(uuid, uuid, text, text)',
    'public.finalize_reader_invitation_resend(uuid, uuid, text)',
    'public.discard_staged_reader_invitation_resend(uuid, uuid, text)',
    'public.release_reader_invitation_send(uuid, uuid, text)',
    'public.purge_closed_reader_invitations(interval)',
    'public.cancel_reader_invitation(uuid, uuid)',
    'public.clear_expired_reader_invitation_resend(uuid)',
    'public.decline_reader_invitation(text, uuid, text)',
    'public.remove_bookshelf_reader(uuid, uuid, uuid)',
    'public.accept_reader_invitation(text, uuid, text)'] LOOP
    IF has_function_privilege('anon', function_name, 'EXECUTE')
       OR has_function_privilege('authenticated', function_name, 'EXECUTE') THEN
      RAISE EXCEPTION 'Invitation mutation % is executable by an API role', function_name;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS invitation mutation RPCs are service-role only';
END $$;

RESET ROLE;
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $$
DECLARE denied boolean;
BEGIN
  denied := false;
  BEGIN PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'rpc-anon@example.com', 'Synthetic Anon RPC', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-anon-rpc-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-anon-rpc-token', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'anon executed create_reader_invitation'; END IF;
  RAISE NOTICE 'PASS anon create invitation RPC call is denied';
END $$;

RESET ROLE;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'rpc-anon@example.com')
     OR EXISTS (SELECT 1 FROM public.reader_invitation_bookshelves ib
       JOIN public.reader_invitations i ON i.id = ib.invitation_id WHERE i.email = 'rpc-anon@example.com') THEN
    RAISE EXCEPTION 'Denied anon RPC call must leave invitation state unchanged';
  END IF;
  RAISE NOTICE 'PASS anon RPC denial leaves invitation state unchanged';
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000701","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000701';
DO $$
DECLARE denied boolean;
BEGIN
  denied := false;
  BEGIN PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'rpc-authenticated@example.com', 'Synthetic Authenticated RPC', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-authenticated-rpc-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-authenticated-rpc-token', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated executed create_reader_invitation'; END IF;
  RAISE NOTICE 'PASS authenticated create invitation RPC call is denied';
END $$;

RESET ROLE;
UPDATE public.reader_invitations SET created_at = now() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 days' WHERE created_by = '00000000-0000-4000-8000-000000000701';
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'rpc-authenticated@example.com')
     OR EXISTS (SELECT 1 FROM public.reader_invitation_bookshelves ib
       JOIN public.reader_invitations i ON i.id = ib.invitation_id WHERE i.email = 'rpc-authenticated@example.com') THEN
    RAISE EXCEPTION 'Denied authenticated RPC call must leave invitation state unchanged';
  END IF;
  RAISE NOTICE 'PASS authenticated RPC denial leaves invitation state unchanged';
END $$;

-- Keep authorization denial cases together at the end of the suite.
DO $$
DECLARE denied boolean;
BEGIN
  denied := false;
  BEGIN PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000706',
    'reader-cannot-invite@example.com', 'Synthetic Reader Target', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-reader-create-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-reader-create-token', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A Reader must not create an invitation'; END IF;
  IF EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'reader-cannot-invite@example.com') THEN
    RAISE EXCEPTION 'Rejected Reader invitation creation must leave invitation state unchanged';
  END IF;

  denied := false;
  BEGIN PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000703',
    'other-family-invite@example.com', 'Synthetic Other Family Target', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-other-family-create-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-other-family-create-token', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A Parent from another family must not create an invitation'; END IF;
  IF EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'other-family-invite@example.com') THEN
    RAISE EXCEPTION 'Rejected other-family invitation creation must leave invitation state unchanged';
  END IF;

  denied := false;
  BEGIN PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000705',
    'removed-parent-invite@example.com', 'Synthetic Removed Parent Target', ARRAY['00000000-0000-4000-8000-000000000721'::uuid],
    encode(sha256(convert_to('synthetic-removed-parent-create-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-removed-parent-create-token', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A Parent with removed Bookshelf membership must not create an invitation'; END IF;
  IF EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'removed-parent-invite@example.com') THEN
    RAISE EXCEPTION 'Rejected removed-Parent invitation creation must leave invitation state unchanged';
  END IF;

  denied := false;
  BEGIN PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'mixed-bookshelf-invite@example.com', 'Synthetic Mixed Bookshelf Target',
    ARRAY['00000000-0000-4000-8000-000000000710'::uuid, '00000000-0000-4000-8000-000000000720'::uuid],
    encode(sha256(convert_to('synthetic-mixed-bookshelf-create-token', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('synthetic-mixed-bookshelf-create-token', 'UTF8')), 'hex')), 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A mixed own and foreign Bookshelf selection must be denied'; END IF;
  IF EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'mixed-bookshelf-invite@example.com') THEN
    RAISE EXCEPTION 'A mixed Bookshelf create denial must leave no invitation row';
  END IF;
  RAISE NOTICE 'PASS only active Parents can create invitations';
END $$;

RESET ROLE;
ROLLBACK;
