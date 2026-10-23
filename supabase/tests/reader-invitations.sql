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
  ('00000000-0000-4000-8000-000000000715', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'expired-resend@example.com', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Synthetic Expired Resend Reader"}', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bookshelves (id, owner_id, child_name)
VALUES
  ('00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-000000000701', 'Synthetic Child A'),
  ('00000000-0000-4000-8000-000000000711', '00000000-0000-4000-8000-000000000701', 'Synthetic Child B'),
  ('00000000-0000-4000-8000-000000000712', '00000000-0000-4000-8000-000000000701', 'Synthetic Child C'),
  ('00000000-0000-4000-8000-000000000720', '00000000-0000-4000-8000-000000000703', 'Synthetic Other Family Child'),
  ('00000000-0000-4000-8000-000000000721', '00000000-0000-4000-8000-000000000705', 'Synthetic Removed Parent Child');

INSERT INTO public.bookshelf_members (bookshelf_id, user_id, role, status)
VALUES
  ('00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-000000000701', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000711', '00000000-0000-4000-8000-000000000701', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000712', '00000000-0000-4000-8000-000000000701', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000720', '00000000-0000-4000-8000-000000000703', 'parent', 'active'),
  ('00000000-0000-4000-8000-000000000721', '00000000-0000-4000-8000-000000000705', 'parent', 'removed'),
  ('00000000-0000-4000-8000-000000000710', '00000000-0000-4000-8000-000000000706', 'reader', 'active'),
  ('00000000-0000-4000-8000-000000000720', '00000000-0000-4000-8000-000000000704', 'reader', 'active');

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
    encode(sha256(convert_to('synthetic-create-accept-token', 'UTF8')), 'hex'));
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
BEGIN
  PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'expired-reader@example.com', 'Synthetic Expired Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-expired-token', 'UTF8')), 'hex'));
END $$;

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
    encode(sha256(convert_to('synthetic-wrong-email-token', 'UTF8')), 'hex'));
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
    encode(sha256(convert_to('synthetic-cancelled-token', 'UTF8')), 'hex')) AS cr;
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

DO $$
DECLARE v_invitation_id uuid; denied boolean;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'decline-reader@example.com', 'Synthetic Declining Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-decline-token', 'UTF8')), 'hex')) AS cr;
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
    encode(sha256(convert_to('synthetic-wrong-decline-token', 'UTF8')), 'hex')) AS cr;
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

DO $$
DECLARE v_invitation_id uuid; denied boolean;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'cancel-test-reader@example.com', 'Synthetic Cancel Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-cancel-token', 'UTF8')), 'hex')) AS cr;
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

DO $$
DECLARE v_invitation_id uuid; denied boolean;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'resend-reader@example.com', 'Synthetic Resend Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-resend-old-token', 'UTF8')), 'hex')) AS cr;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    encode(sha256(convert_to('synthetic-resend-new-token', 'UTF8')), 'hex'), 'synthetic-test-ciphertext');
  PERFORM public.finalize_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    encode(sha256(convert_to('synthetic-resend-new-token', 'UTF8')), 'hex'));
  IF (SELECT token_hash FROM public.reader_invitations WHERE id = v_invitation_id)
       <> encode(sha256(convert_to('synthetic-resend-new-token', 'UTF8')), 'hex')
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = v_invitation_id) IS NOT NULL THEN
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
    encode(sha256(convert_to('synthetic-discard-old-token', 'UTF8')), 'hex')) AS cr;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    encode(sha256(convert_to('synthetic-discard-new-token', 'UTF8')), 'hex'), 'synthetic-discard-ciphertext');
  PERFORM public.discard_staged_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    encode(sha256(convert_to('synthetic-discard-new-token', 'UTF8')), 'hex'));
  IF (SELECT token_hash FROM public.reader_invitations WHERE id = v_invitation_id)
       <> encode(sha256(convert_to('synthetic-discard-old-token', 'UTF8')), 'hex')
     OR (SELECT staged_token_hash FROM public.reader_invitations WHERE id = v_invitation_id) IS NOT NULL
     OR (SELECT status FROM public.reader_invitations WHERE id = v_invitation_id) <> 'pending' THEN
    RAISE EXCEPTION 'Discarding a staged resend must preserve the original pending token';
  END IF;
  PERFORM public.accept_reader_invitation(
    encode(sha256(convert_to('synthetic-discard-old-token', 'UTF8')), 'hex'),
    '00000000-0000-4000-8000-00000000070e', 'discard-reader@example.com');
  RAISE NOTICE 'PASS resend rotates token after finalize and discard preserves the old token';
END $$;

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
    v_original_hash) AS cr;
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
    v_original_hash) AS cr;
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
    v_second_original_hash) AS cr;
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
    encode(sha256(convert_to('synthetic-reused-stage-original', 'UTF8')), 'hex')) AS cr;
  PERFORM public.stage_reader_invitation_resend('00000000-0000-4000-8000-000000000701', v_invitation_id,
    v_first_hash, 'synthetic-reused-stage-first-ciphertext');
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

DO $$
DECLARE v_invitation_id uuid;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'expired-resend@example.com', 'Synthetic Expired Resend Reader', ARRAY['00000000-0000-4000-8000-000000000712'::uuid],
    encode(sha256(convert_to('synthetic-expired-resend-original', 'UTF8')), 'hex')) AS cr;
END $$;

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
    encode(sha256(convert_to('synthetic-noncreator-stage-token', 'UTF8')), 'hex')) AS cr;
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

DO $$
DECLARE v_invitation_id uuid; denied boolean;
BEGIN
  SELECT cr.invitation_id INTO v_invitation_id
  FROM public.create_reader_invitation('00000000-0000-4000-8000-000000000701',
    'remove-reader@example.com', 'Synthetic Removed Reader', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-remove-token', 'UTF8')), 'hex')) AS cr;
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
    'public.create_reader_invitation(uuid, text, text, uuid[], text)',
    'public.stage_reader_invitation_resend(uuid, uuid, text, text)',
    'public.finalize_reader_invitation_resend(uuid, uuid, text)',
    'public.discard_staged_reader_invitation_resend(uuid, uuid, text)',
    'public.cancel_reader_invitation(uuid, uuid)',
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
    encode(sha256(convert_to('synthetic-anon-rpc-token', 'UTF8')), 'hex'));
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'anon executed create_reader_invitation'; END IF;
  RAISE NOTICE 'PASS anon create invitation RPC call is denied';
END $$;

RESET ROLE;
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
    encode(sha256(convert_to('synthetic-authenticated-rpc-token', 'UTF8')), 'hex'));
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'authenticated executed create_reader_invitation'; END IF;
  RAISE NOTICE 'PASS authenticated create invitation RPC call is denied';
END $$;

RESET ROLE;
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
    encode(sha256(convert_to('synthetic-reader-create-token', 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A Reader must not create an invitation'; END IF;
  IF EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'reader-cannot-invite@example.com') THEN
    RAISE EXCEPTION 'Rejected Reader invitation creation must leave invitation state unchanged';
  END IF;

  denied := false;
  BEGIN PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000703',
    'other-family-invite@example.com', 'Synthetic Other Family Target', ARRAY['00000000-0000-4000-8000-000000000710'::uuid],
    encode(sha256(convert_to('synthetic-other-family-create-token', 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A Parent from another family must not create an invitation'; END IF;
  IF EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'other-family-invite@example.com') THEN
    RAISE EXCEPTION 'Rejected other-family invitation creation must leave invitation state unchanged';
  END IF;

  denied := false;
  BEGIN PERFORM public.create_reader_invitation('00000000-0000-4000-8000-000000000705',
    'removed-parent-invite@example.com', 'Synthetic Removed Parent Target', ARRAY['00000000-0000-4000-8000-000000000721'::uuid],
    encode(sha256(convert_to('synthetic-removed-parent-create-token', 'UTF8')), 'hex'));
  EXCEPTION WHEN SQLSTATE '42501' THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'A Parent with removed Bookshelf membership must not create an invitation'; END IF;
  IF EXISTS (SELECT 1 FROM public.reader_invitations WHERE email = 'removed-parent-invite@example.com') THEN
    RAISE EXCEPTION 'Rejected removed-Parent invitation creation must leave invitation state unchanged';
  END IF;
  RAISE NOTICE 'PASS only active Parents can create invitations';
END $$;

RESET ROLE;
ROLLBACK;
