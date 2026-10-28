\set ON_ERROR_STOP on

BEGIN;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000009001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'limits-parent-a@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent A"}', now(), now()),
  ('00000000-0000-4000-8000-000000009002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'limits-parent-b@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent B"}', now(), now()),
  ('00000000-0000-4000-8000-000000009003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'limits-parent-c@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent C"}', now(), now()),
  ('00000000-0000-4000-8000-000000009004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'limits-parent-d@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Parent D"}', now(), now()),
  ('00000000-0000-4000-8000-000000009005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'limits-reader@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Reader A"}', now(), now());

INSERT INTO public.bookshelves (id, owner_id, child_name)
VALUES
  ('00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009001', 'Synthetic Child A'),
  ('00000000-0000-4000-8000-000000009102', '00000000-0000-4000-8000-000000009002', 'Synthetic Child B'),
  ('00000000-0000-4000-8000-000000009103', '00000000-0000-4000-8000-000000009003', 'Synthetic Child C'),
  ('00000000-0000-4000-8000-000000009104', '00000000-0000-4000-8000-000000009004', 'Synthetic Child D');
INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES
  ('00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009001', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009102', '00000000-0000-4000-8000-000000009002', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009103', '00000000-0000-4000-8000-000000009003', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009104', '00000000-0000-4000-8000-000000009004', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000009101', '00000000-0000-4000-8000-000000009005', 'reader', 'active');

SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$
DECLARE
  invite_a uuid;
  invite_b uuid;
  reused boolean;
  denied boolean;
  failure_message text;
BEGIN
  SELECT cr.invitation_id INTO invite_a
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000009001',
    'synthetic.reader+tag@example.com', 'Synthetic Alias Reader', ARRAY['00000000-0000-4000-8000-000000009101'::uuid],
    encode(sha256(convert_to('limits-alias-a-original', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:limits-cross-parent', 'UTF8')), 'hex')) AS cr;
  SELECT cr.invitation_id INTO invite_b
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000009002',
    'synthetic.reader@example.com', 'Synthetic Alias Reader', ARRAY['00000000-0000-4000-8000-000000009102'::uuid],
    encode(sha256(convert_to('limits-alias-b-original', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:limits-cross-parent', 'UTF8')), 'hex')) AS cr;

  UPDATE public.reader_invitation_send_events
  SET created_at = clock_timestamp() - interval '25 hours'
  WHERE invitation_id IN (invite_a, invite_b);
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_a,
    encode(sha256(convert_to('limits-alias-a-stage', 'UTF8')), 'hex'), 'synthetic-alias-a-ciphertext');
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009002', invite_b,
    encode(sha256(convert_to('limits-alias-b-stage', 'UTF8')), 'hex'), 'synthetic-alias-b-ciphertext');

  UPDATE public.reader_invitation_send_events
  SET created_at = clock_timestamp() - interval '61 seconds'
  WHERE invitation_id IN (invite_a, invite_b) AND kind = 'new_batch';
  UPDATE public.reader_invitations SET last_stage_at = clock_timestamp() - interval '61 seconds'
  WHERE id IN (invite_a, invite_b);
  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_a,
      encode(sha256(convert_to('limits-alias-a-hourly-retry', 'UTF8')), 'hex'), 'synthetic-alias-a-hourly-ciphertext');
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: recipient_hourly' THEN
    RAISE EXCEPTION 'Resend events across Parents and invitations must count toward recipient hourly limits';
  END IF;

  UPDATE public.reader_invitation_send_events
  SET created_at = clock_timestamp() - interval '23 hours'
  WHERE invitation_id IN (invite_a, invite_b);
  UPDATE public.reader_invitations SET last_stage_at = clock_timestamp() - interval '61 seconds'
  WHERE id IN (invite_a, invite_b);
  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_a,
      encode(sha256(convert_to('limits-alias-a-daily-retry', 'UTF8')), 'hex'), 'synthetic-alias-a-daily-ciphertext');
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: recipient_daily' THEN
    RAISE EXCEPTION 'Create and resend events across Parents must count toward recipient daily limits';
  END IF;
  RAISE NOTICE 'PASS matching recipient HMACs share hourly and daily budgets across Parents';
END $$;

DO $$
DECLARE
  denied boolean := false;
  failure_message text;
  legacy_invite uuid := '00000000-0000-4000-8000-000000009205';
BEGIN
  BEGIN
    PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000009003',
      'synthetic-invalid-hmac@example.com', 'Synthetic Invalid HMAC',
      ARRAY['00000000-0000-4000-8000-000000009103'::uuid],
      encode(sha256(convert_to('limits-invalid-hmac-token', 'UTF8')), 'hex'), 'invalid-hmac');
  EXCEPTION WHEN SQLSTATE '22023' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'Invitation details unavailable'
     OR EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'synthetic-invalid-hmac@example.com') THEN
    RAISE EXCEPTION 'Create must reject a recipient HMAC that is not 64 lowercase hex characters';
  END IF;

  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, expires_at)
  VALUES (legacy_invite, '00000000-0000-4000-8000-000000009003', 'synthetic-legacy-stage@example.com',
    'Synthetic Legacy Stage', encode(sha256(convert_to('limits-legacy-stage-token', 'UTF8')), 'hex'), now() + interval '7 days');
  INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  VALUES (legacy_invite, '00000000-0000-4000-8000-000000009103');
  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009003', legacy_invite,
      encode(sha256(convert_to('limits-legacy-stage-new-token', 'UTF8')), 'hex'), 'synthetic-legacy-stage-ciphertext');
  EXCEPTION WHEN SQLSTATE '22023' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'Invitation cannot be resent'
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = legacy_invite) IS NOT NULL THEN
    RAISE EXCEPTION 'A legacy invitation without a stored recipient HMAC must not be staged';
  END IF;
  RAISE NOTICE 'PASS create validates recipient HMACs and legacy invitations without one cannot be staged';
END $$;

DO $$
DECLARE
  invite_id uuid;
  denied boolean;
  failure_message text;
BEGIN
  SELECT cr.invitation_id INTO invite_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000009003',
    'parent-hourly-target@example.com', 'Synthetic Parent Hourly Target', ARRAY['00000000-0000-4000-8000-000000009103'::uuid],
    encode(sha256(convert_to('limits-parent-hourly-original', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('limits-parent-hourly-original', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '61 seconds'
  WHERE invitation_id = invite_id;
  INSERT INTO public.reader_invitation_send_events (created_by, recipient_key_hmac, kind, created_at)
  SELECT '00000000-0000-4000-8000-000000009003',
    encode(sha256(convert_to('synthetic-hmac:parent-hour:' || n::text, 'UTF8')), 'hex'),
    'retry', clock_timestamp()
  FROM generate_series(1, 9) AS n;
  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009003', invite_id,
      encode(sha256(convert_to('limits-parent-hourly-stage', 'UTF8')), 'hex'), 'synthetic-parent-hourly-ciphertext');
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: hourly' THEN
    RAISE EXCEPTION 'Ten create and resend events must hit the Parent hourly cap';
  END IF;

  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '25 hours'
  WHERE created_by = '00000000-0000-4000-8000-000000009003'
    AND invitation_id IS NULL;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009003', invite_id,
    encode(sha256(convert_to('limits-parent-hourly-stage', 'UTF8')), 'hex'), 'synthetic-parent-hourly-ciphertext');
  IF (SELECT count(*) FROM public.reader_invitation_send_events
      WHERE invitation_id = invite_id AND kind = 'new_batch') <> 1 THEN
    RAISE EXCEPTION 'Events older than 24 hours must leave rolling budgets';
  END IF;
  RAISE NOTICE 'PASS Parent hourly limit includes resend events and ignores events older than 24 hours';
END $$;

DO $$
DECLARE
  invite_id uuid;
  denied boolean;
  failure_message text;
BEGIN
  SELECT cr.invitation_id INTO invite_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000009004',
    'parent-daily-target@example.com', 'Synthetic Parent Daily Target', ARRAY['00000000-0000-4000-8000-000000009104'::uuid],
    encode(sha256(convert_to('limits-parent-daily-original', 'UTF8')), 'hex'),
    encode(sha256(convert_to('synthetic-hmac:' || (encode(sha256(convert_to('limits-parent-daily-original', 'UTF8')), 'hex')), 'UTF8')), 'hex')) AS cr;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '61 seconds'
  WHERE invitation_id = invite_id;
  INSERT INTO public.reader_invitation_send_events (created_by, recipient_key_hmac, kind, created_at)
  SELECT '00000000-0000-4000-8000-000000009004',
    encode(sha256(convert_to('synthetic-hmac:parent-daily:' || n::text, 'UTF8')), 'hex'),
    'new_batch', clock_timestamp() - interval '23 hours'
  FROM generate_series(1, 29) AS n;
  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009004', invite_id,
      encode(sha256(convert_to('limits-parent-daily-stage', 'UTF8')), 'hex'), 'synthetic-parent-daily-ciphertext');
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: daily' THEN
    RAISE EXCEPTION 'Events 23 hours old must count toward the Parent daily cap';
  END IF;
  RAISE NOTICE 'PASS Parent daily limit counts resends within the rolling 24-hour window';
END $$;

DO $$
DECLARE
  invite_id uuid := '00000000-0000-4000-8000-000000009201';
  first_hash text := encode(sha256(convert_to('limits-cooldown-first', 'UTF8')), 'hex');
  second_hash text := encode(sha256(convert_to('limits-cooldown-second', 'UTF8')), 'hex');
  returned_hash text;
  send_count integer;
  reused boolean;
  denied boolean;
  failure_message text;
BEGIN
  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, expires_at, recipient_key_hmac)
  VALUES (invite_id, '00000000-0000-4000-8000-000000009001', 'cooldown@example.com',
    'Synthetic Cooldown Reader', encode(sha256(convert_to('limits-cooldown-original', 'UTF8')), 'hex'), now() + interval '7 days',
    encode(sha256(convert_to('synthetic-hmac:limits-cooldown', 'UTF8')), 'hex'));
  INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  VALUES (invite_id, '00000000-0000-4000-8000-000000009101');
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_id,
    first_hash, 'synthetic-cooldown-first-ciphertext');
  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_id,
      second_hash, 'synthetic-cooldown-second-ciphertext');
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: cooldown' THEN
    RAISE EXCEPTION 'A retry inside 60 seconds must be blocked by the invitation cooldown';
  END IF;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '61 seconds'
  WHERE invitation_id = invite_id;
  UPDATE public.reader_invitations SET last_stage_at = clock_timestamp() - interval '61 seconds'
  WHERE id = invite_id;
  SELECT s.staged_token_hash, s.staged_send_count, s.reused
  INTO returned_hash, send_count, reused
  FROM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_id,
    second_hash, 'synthetic-cooldown-second-ciphertext') AS s;
  IF returned_hash <> first_hash OR send_count <> 2 OR NOT reused THEN
    RAISE EXCEPTION 'A retry after cooldown must reuse the staged token and increment its attempt count';
  END IF;
  RAISE NOTICE 'PASS resend retries enforce the 60-second per-invitation cooldown';
END $$;

DO $$
DECLARE
  invite_id uuid := '00000000-0000-4000-8000-000000009202';
  token_hash text;
  returned_hash text;
  returned_count integer;
  reused boolean;
  prior_status text;
  attempt integer;
BEGIN
  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, status, expires_at, recipient_key_hmac)
  VALUES (invite_id, '00000000-0000-4000-8000-000000009001', 'batch-rollover@example.com',
    'Synthetic Batch Rollover Reader', encode(sha256(convert_to('limits-batch-original', 'UTF8')), 'hex'),
    'declined', now() - interval '1 day', encode(sha256(convert_to('synthetic-hmac:limits-batch-rollover', 'UTF8')), 'hex'));
  INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id, status)
  VALUES (invite_id, '00000000-0000-4000-8000-000000009101', 'declined');
  FOR attempt IN 1..3 LOOP
    token_hash := encode(sha256(convert_to('limits-batch-token-' || attempt::text, 'UTF8')), 'hex');
    IF attempt > 1 THEN
      UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '25 hours'
      WHERE invitation_id = invite_id;
      UPDATE public.reader_invitations SET last_stage_at = clock_timestamp() - interval '61 seconds'
      WHERE id = invite_id;
    END IF;
    SELECT s.staged_token_hash, s.staged_send_count, s.reused
    INTO returned_hash, returned_count, reused
    FROM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_id,
      token_hash, 'synthetic-batch-ciphertext') AS s;
    IF attempt = 1 AND (reused OR returned_count <> 1) THEN
      RAISE EXCEPTION 'The first batch attempt must create a staged token';
    ELSIF attempt > 1 AND (NOT reused OR returned_count <> attempt) THEN
      RAISE EXCEPTION 'The first three attempts must stay in one staged-token batch';
    END IF;
  END LOOP;
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '25 hours'
  WHERE invitation_id = invite_id;
  UPDATE public.reader_invitations SET last_stage_at = clock_timestamp() - interval '61 seconds'
  WHERE id = invite_id;
  token_hash := encode(sha256(convert_to('limits-batch-rollover-token', 'UTF8')), 'hex');
  SELECT s.staged_token_hash, s.staged_send_count, s.reused
  INTO returned_hash, returned_count, reused
  FROM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_id,
    token_hash, 'synthetic-batch-rollover-ciphertext') AS s;
  SELECT staged_previous_status INTO prior_status FROM public.reader_invitations WHERE id = invite_id;
  IF reused OR returned_hash <> token_hash OR returned_count <> 1 OR prior_status <> 'declined'
     OR (SELECT count(*) FROM public.reader_invitation_send_events
         WHERE invitation_id = invite_id AND kind = 'new_batch'
           AND created_at >= clock_timestamp() - interval '24 hours') <> 1 THEN
    RAISE EXCEPTION 'An exhausted batch must roll over to a new token after cooldown and preserve its original status';
  END IF;
  RAISE NOTICE 'PASS a batch starts a new token after three sends and cooldown';
END $$;

DO $$
DECLARE
  invite_id uuid := '00000000-0000-4000-8000-000000009203';
  staged_hash text := encode(sha256(convert_to('limits-release-stage', 'UTF8')), 'hex');
  released boolean;
  denied boolean;
  failure_message text;
BEGIN
  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, expires_at, recipient_key_hmac)
  VALUES (invite_id, '00000000-0000-4000-8000-000000009001', 'release@example.com',
    'Synthetic Release Reader', encode(sha256(convert_to('limits-release-original', 'UTF8')), 'hex'), now() + interval '7 days',
    encode(sha256(convert_to('synthetic-hmac:limits-release', 'UTF8')), 'hex'));
  INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  VALUES (invite_id, '00000000-0000-4000-8000-000000009101');
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_id,
    staged_hash, 'synthetic-release-ciphertext');
  UPDATE public.reader_invitation_send_events SET created_at = clock_timestamp() - interval '2 hours'
  WHERE invitation_id = invite_id;
  UPDATE public.reader_invitations SET last_stage_at = clock_timestamp() - interval '61 seconds'
  WHERE id = invite_id;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_id,
    encode(sha256(convert_to('limits-release-retry-input', 'UTF8')), 'hex'), 'synthetic-release-retry-ciphertext');
  released := public.release_reader_invitation_send('00000000-0000-4000-8000-000000009001', invite_id, staged_hash);
  IF NOT released
     OR (SELECT staged_send_count FROM public.reader_invitations WHERE id = invite_id) <> 1
     OR EXISTS (SELECT 1 FROM public.reader_invitation_send_events WHERE invitation_id = invite_id AND kind = 'retry') THEN
    RAISE EXCEPTION 'Releasing a definitely unsent reused attempt must refund its retry event';
  END IF;
  denied := false;
  BEGIN
    PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_id,
      encode(sha256(convert_to('limits-release-cooldown-input', 'UTF8')), 'hex'), 'synthetic-release-cooldown-ciphertext');
  EXCEPTION WHEN SQLSTATE 'RL429' THEN
    denied := true;
    GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;
  END;
  IF NOT denied OR failure_message <> 'reader invitation rate limit: cooldown' THEN
    RAISE EXCEPTION 'Releasing a retry must leave the invitation cooldown unchanged';
  END IF;
  RAISE NOTICE 'PASS release refunds one recent retry event and preserves cooldown';
END $$;

DO $$
DECLARE
  invite_id uuid := '00000000-0000-4000-8000-000000009204';
  staged_hash text := encode(sha256(convert_to('limits-discard-stage', 'UTF8')), 'hex');
BEGIN
  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, expires_at, recipient_key_hmac)
  VALUES (invite_id, '00000000-0000-4000-8000-000000009001', 'discard-refund@example.com',
    'Synthetic Discard Refund Reader', encode(sha256(convert_to('limits-discard-original', 'UTF8')), 'hex'), now() + interval '7 days',
    encode(sha256(convert_to('synthetic-hmac:limits-discard', 'UTF8')), 'hex'));
  INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id)
  VALUES (invite_id, '00000000-0000-4000-8000-000000009101');
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_id,
    staged_hash, 'synthetic-discard-ciphertext');
  PERFORM public.discard_staged_reader_invitation_resend('00000000-0000-4000-8000-000000009001', invite_id, staged_hash);
  IF EXISTS (SELECT 1 FROM public.reader_invitation_send_events WHERE invitation_id = invite_id AND kind = 'new_batch')
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = invite_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Discarding a never-reused batch must refund its new_batch event';
  END IF;
  RAISE NOTICE 'PASS discard refunds a recent new_batch event';
END $$;

DO $$
DECLARE
  closed_id uuid := '00000000-0000-4000-8000-000000009301';
BEGIN
  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, expires_at)
  VALUES (closed_id, '00000000-0000-4000-8000-000000009001', 'closed-trigger@example.com',
    'Synthetic Closed Trigger Reader', encode(sha256(convert_to('limits-closed-trigger', 'UTF8')), 'hex'), now() + interval '7 days');
  UPDATE public.reader_invitations SET status = 'declined' WHERE id = closed_id;
  IF (SELECT closed_at FROM public.reader_invitations WHERE id = closed_id) IS NULL THEN
    RAISE EXCEPTION 'Changing to a closed status must set closed_at';
  END IF;
  UPDATE public.reader_invitations SET status = 'pending' WHERE id = closed_id;
  IF (SELECT closed_at FROM public.reader_invitations WHERE id = closed_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Changing back to pending must clear closed_at';
  END IF;
  IF EXISTS (SELECT 1 FROM public.reader_invitation_send_events e WHERE to_jsonb(e)::text LIKE '%@%') THEN
    RAISE EXCEPTION 'The send-event ledger must store only pseudonymous keyed-HMAC recipient keys';
  END IF;
  RAISE NOTICE 'PASS closed_at transitions and pseudonymous keyed-HMAC send-event ledger';
END $$;

DO $$
DECLARE
  deleted_count integer;
  old_accepted uuid := '00000000-0000-4000-8000-000000009401';
BEGIN
  INSERT INTO public.reader_invitations (id, created_by, email, display_name, token_hash, status, expires_at,
    accepted_by, accepted_at, closed_at)
  VALUES
    (old_accepted, '00000000-0000-4000-8000-000000009001', 'purge-accepted@example.com', 'Synthetic Purge Accepted',
      encode(sha256(convert_to('purge-accepted', 'UTF8')), 'hex'), 'accepted', now() - interval '31 days',
      '00000000-0000-4000-8000-000000009005', now() - interval '31 days', now() - interval '31 days'),
    ('00000000-0000-4000-8000-000000009402', '00000000-0000-4000-8000-000000009001', 'purge-declined@example.com', 'Synthetic Purge Declined',
      encode(sha256(convert_to('purge-declined', 'UTF8')), 'hex'), 'declined', now() - interval '31 days', null, null, now() - interval '31 days'),
    ('00000000-0000-4000-8000-000000009403', '00000000-0000-4000-8000-000000009001', 'purge-cancelled@example.com', 'Synthetic Purge Cancelled',
      encode(sha256(convert_to('purge-cancelled', 'UTF8')), 'hex'), 'cancelled', now() - interval '31 days', null, null, now() - interval '31 days'),
    ('00000000-0000-4000-8000-000000009404', '00000000-0000-4000-8000-000000009001', 'purge-expired@example.com', 'Synthetic Purge Expired',
      encode(sha256(convert_to('purge-expired', 'UTF8')), 'hex'), 'expired', now() - interval '31 days', null, null, now() - interval '31 days'),
    ('00000000-0000-4000-8000-000000009405', '00000000-0000-4000-8000-000000009001', 'purge-keep-closed@example.com', 'Synthetic Keep Closed',
      encode(sha256(convert_to('purge-keep-closed', 'UTF8')), 'hex'), 'cancelled', now() - interval '29 days', null, null, now() - interval '29 days'),
    ('00000000-0000-4000-8000-000000009406', '00000000-0000-4000-8000-000000009001', 'purge-old-pending@example.com', 'Synthetic Purge Old Pending',
      encode(sha256(convert_to('purge-old-pending', 'UTF8')), 'hex'), 'pending', now() - interval '31 days', null, null, null),
    ('00000000-0000-4000-8000-000000009407', '00000000-0000-4000-8000-000000009001', 'purge-live-stage@example.com', 'Synthetic Keep Live Stage',
      encode(sha256(convert_to('purge-live-stage', 'UTF8')), 'hex'), 'pending', now() - interval '31 days', null, null, null),
    ('00000000-0000-4000-8000-000000009408', '00000000-0000-4000-8000-000000009001', 'purge-live-pending@example.com', 'Synthetic Keep Live Pending',
      encode(sha256(convert_to('purge-live-pending', 'UTF8')), 'hex'), 'pending', now() + interval '1 day', null, null, null);
  UPDATE public.reader_invitations
  SET staged_token_hash = encode(sha256(convert_to('purge-live-stage-token', 'UTF8')), 'hex'),
    staged_token_ciphertext = 'synthetic-purge-live-ciphertext', staged_expires_at = now() + interval '1 day',
    staged_created_at = now(), staged_previous_status = 'expired', staged_send_count = 1
  WHERE id = '00000000-0000-4000-8000-000000009407';
  INSERT INTO public.reader_invitation_bookshelves (invitation_id, bookshelf_id, status, reader_id)
  VALUES
    (old_accepted, '00000000-0000-4000-8000-000000009101', 'active', '00000000-0000-4000-8000-000000009005'),
    ('00000000-0000-4000-8000-000000009402', '00000000-0000-4000-8000-000000009101', 'declined', null),
    ('00000000-0000-4000-8000-000000009403', '00000000-0000-4000-8000-000000009101', 'cancelled', null),
    ('00000000-0000-4000-8000-000000009404', '00000000-0000-4000-8000-000000009101', 'pending', null),
    ('00000000-0000-4000-8000-000000009405', '00000000-0000-4000-8000-000000009101', 'cancelled', null),
    ('00000000-0000-4000-8000-000000009406', '00000000-0000-4000-8000-000000009101', 'pending', null),
    ('00000000-0000-4000-8000-000000009407', '00000000-0000-4000-8000-000000009101', 'pending', null),
    ('00000000-0000-4000-8000-000000009408', '00000000-0000-4000-8000-000000009101', 'pending', null);
  INSERT INTO public.reader_invitation_send_events (invitation_id, created_by, recipient_key_hmac, kind, created_at)
  VALUES (old_accepted, '00000000-0000-4000-8000-000000009001',
    encode(sha256(convert_to('synthetic-hmac:purge-old-event', 'UTF8')), 'hex'), 'create', now() - interval '49 hours');

  deleted_count := public.purge_closed_reader_invitations();
  IF deleted_count <> 5
     OR EXISTS (SELECT 1 FROM public.reader_invitations WHERE id IN (
       old_accepted, '00000000-0000-4000-8000-000000009402', '00000000-0000-4000-8000-000000009403',
       '00000000-0000-4000-8000-000000009404', '00000000-0000-4000-8000-000000009406'))
     OR NOT EXISTS (SELECT 1 FROM public.reader_invitations WHERE id = '00000000-0000-4000-8000-000000009405')
     OR NOT EXISTS (SELECT 1 FROM public.reader_invitations WHERE id = '00000000-0000-4000-8000-000000009407')
     OR NOT EXISTS (SELECT 1 FROM public.reader_invitations WHERE id = '00000000-0000-4000-8000-000000009408')
     OR EXISTS (SELECT 1 FROM public.reader_invitation_send_events
       WHERE recipient_key_hmac = encode(sha256(convert_to('synthetic-hmac:purge-old-event', 'UTF8')), 'hex'))
     OR NOT EXISTS (SELECT 1 FROM public.bookshelf_members
       WHERE bookshelf_id = '00000000-0000-4000-8000-000000009101'
         AND user_id = '00000000-0000-4000-8000-000000009005'
         AND role = 'reader' AND status = 'active') THEN
    RAISE EXCEPTION 'Purge must remove old closed invitations and events while retaining live rows and accepted Reader access';
  END IF;
  RAISE NOTICE 'PASS 30-day invitation and 48-hour event purge preserves accepted Reader access';
END $$;

RESET ROLE;
DO $$
BEGIN
  IF has_table_privilege('anon', 'public.reader_invitation_send_events', 'SELECT')
     OR has_table_privilege('anon', 'public.reader_invitation_send_events', 'INSERT')
     OR has_table_privilege('anon', 'public.reader_invitation_send_events', 'UPDATE')
     OR has_table_privilege('anon', 'public.reader_invitation_send_events', 'DELETE')
     OR has_table_privilege('authenticated', 'public.reader_invitation_send_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.reader_invitation_send_events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.reader_invitation_send_events', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.reader_invitation_send_events', 'DELETE')
     OR has_function_privilege('anon', 'public.release_reader_invitation_send(uuid, uuid, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.release_reader_invitation_send(uuid, uuid, text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.purge_closed_reader_invitations(interval)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.purge_closed_reader_invitations(interval)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.set_reader_invitation_closed_at()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.set_reader_invitation_closed_at()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Client roles must not access the event ledger or execute new invitation functions';
  END IF;
END $$;

SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $$
DECLARE denied boolean;
BEGIN
  denied := false;
  BEGIN PERFORM 1 FROM public.reader_invitation_send_events LIMIT 1; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'anon read the send-event ledger'; END IF;
  denied := false;
  BEGIN
    INSERT INTO public.reader_invitation_send_events (created_by, recipient_key_hmac, kind)
    VALUES ('00000000-0000-4000-8000-000000009001', repeat('a', 64), 'create');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'anon wrote the send-event ledger'; END IF;
  denied := false;
  BEGIN UPDATE public.reader_invitation_send_events SET kind = 'retry'; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'anon updated the send-event ledger'; END IF;
  denied := false;
  BEGIN DELETE FROM public.reader_invitation_send_events; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'anon deleted the send-event ledger'; END IF;
  denied := false;
  BEGIN PERFORM public.release_reader_invitation_send(null, null, null); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'anon executed release_reader_invitation_send'; END IF;
  denied := false;
  BEGIN PERFORM public.purge_closed_reader_invitations(); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'anon executed purge_closed_reader_invitations'; END IF;
  RAISE NOTICE 'PASS anon cannot read or write the ledger or execute new functions';
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000009005","role":"authenticated"}';
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000009005';
DO $$
DECLARE denied boolean;
BEGIN
  denied := false;
  BEGIN PERFORM 1 FROM public.reader_invitation_send_events LIMIT 1; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated read the send-event ledger'; END IF;
  denied := false;
  BEGIN
    INSERT INTO public.reader_invitation_send_events (created_by, recipient_key_hmac, kind)
    VALUES ('00000000-0000-4000-8000-000000009005', repeat('b', 64), 'create');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated wrote the send-event ledger'; END IF;
  denied := false;
  BEGIN UPDATE public.reader_invitation_send_events SET kind = 'retry'; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated updated the send-event ledger'; END IF;
  denied := false;
  BEGIN DELETE FROM public.reader_invitation_send_events; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated deleted the send-event ledger'; END IF;
  denied := false;
  BEGIN PERFORM public.release_reader_invitation_send(null, null, null); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated executed release_reader_invitation_send'; END IF;
  denied := false;
  BEGIN PERFORM public.purge_closed_reader_invitations(); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated executed purge_closed_reader_invitations'; END IF;
  RAISE NOTICE 'PASS authenticated cannot read or write the ledger or execute new functions';
END $$;

ROLLBACK;
