import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';
import type { ReaderInvitationEnv } from './env.ts';
import { sendInvitationEmail } from './email-sender.ts';
import { computeRecipientKeyHmac, isValidRecipientHmacKey } from './recipient-key.ts';

type InvitationRow = {
  id: string;
  created_by: string;
  email: string;
  display_name: string | null;
  status: string;
  expires_at: string;
  token_hash: string;
  staged_token_hash?: string | null;
  staged_token_ciphertext?: string | null;
  staged_expires_at?: string | null;
  staged_previous_status?: string | null;
  staged_created_at?: string | null;
  staged_send_count?: number | null;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emailPattern = /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9._+-]{1,64}$/;
const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const DEFAULT_STAGED_SENDS_PER_BATCH = 3;

type RecipientAllowlistEntry = { kind: 'email'; value: string } | { kind: 'domain'; value: string };

function normalizeEmailAddress(value: string): string | null {
  // Reject raw non-ASCII before NFKC so lookalikes cannot fold into an allowed address.
  if (/[^\x00-\x7f]/.test(value) || /[\u200b-\u200d\u2060\ufeff\p{Cf}]/u.test(value)) return null;
  const normalized = value.normalize('NFKC').trim().toLowerCase();
  if (/[\s\p{Cf}]/u.test(normalized)) return null;
  return normalized;
}

function isEmailAddress(value: string): boolean {
  const normalized = normalizeEmailAddress(value);
  if (!normalized) return false;
  const atIndex = normalized.indexOf('@');
  return atIndex > 0 && atIndex === normalized.lastIndexOf('@') &&
    emailPattern.test(normalized.slice(0, atIndex)) && domainPattern.test(normalized.slice(atIndex + 1));
}

export function parseRecipientAllowlist(value?: string): RecipientAllowlistEntry[] {
  if (!value) return [];
  const entries: RecipientAllowlistEntry[] = [];
  let skipped = 0;
  for (const rawEntry of value.split(',')) {
    if (!rawEntry.trim()) continue;
    const entry = normalizeEmailAddress(rawEntry);
    if (!entry) {
      skipped += 1;
      continue;
    }
    if (entry.startsWith('*@')) {
      const domain = entry.slice(2);
      if (domainPattern.test(domain)) entries.push({ kind: 'domain', value: domain });
      else skipped += 1;
    } else if (!entry.includes('*') && isEmailAddress(entry)) {
      entries.push({ kind: 'email', value: entry });
    } else {
      skipped += 1;
    }
  }
  if (skipped > 0) console.warn(`Skipped ${skipped} malformed reader invitation allowlist entr${skipped === 1 ? 'y' : 'ies'}`);
  return entries;
}

export function isRecipientAllowed(email: string, allowlist?: string): boolean {
  const normalizedEmail = normalizeEmailAddress(email);
  if (!normalizedEmail || !isEmailAddress(normalizedEmail)) return false;
  const domain = normalizedEmail.slice(normalizedEmail.lastIndexOf('@') + 1);
  return parseRecipientAllowlist(allowlist).some((entry) =>
    entry.kind === 'email' ? entry.value === normalizedEmail : entry.value === domain
  );
}

function invitationCurrentLinkIsValid(invitation: Pick<InvitationRow, 'status' | 'expires_at'>, now = Date.now()): boolean {
  return invitation.status === 'pending' && new Date(invitation.expires_at).getTime() > now;
}

function invitationLinkStatusCopy(
  invitation: Pick<InvitationRow, 'status' | 'expires_at' | 'staged_token_hash' | 'staged_expires_at'>,
  now = Date.now(),
): string {
  if (invitation.staged_token_hash && invitation.staged_expires_at &&
    new Date(invitation.staged_expires_at).getTime() > now) {
    return 'The link from the earlier resend still works.';
  }
  if (invitation.status === 'declined') return 'The earlier invite was declined, so its link can’t be used.';
  return invitationCurrentLinkIsValid(invitation, now)
    ? 'The earlier invite link still works.'
    : 'The earlier invite link has expired.';
}

function resendRateLimitCopy(
  invitation: Pick<InvitationRow, 'status' | 'expires_at' | 'staged_token_hash' | 'staged_expires_at'>,
  message = '',
): string {
  const prefix = message.includes('cooldown')
    ? 'Please wait a minute before resending this invitation.'
    : /recipient|hourly|daily/i.test(message)
    ? 'Too many invitations sent recently.'
    : 'Too many resends for this invitation. Try again later.';
  return `${prefix} ${invitationLinkStatusCopy(invitation)}`;
}

export function parseAllowedOrigins(value?: string): string[] {
  if (value === undefined || !value.trim()) return ['https://story.peaces.lol'];
  const origins = new Set<string>();
  for (const rawEntry of value.split(',')) {
    const entry = rawEntry.trim();
    if (!entry || entry.includes('*')) continue;
    try {
      const parsed = new URL(entry);
      const isAllowedScheme = parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));
      if (isAllowedScheme && parsed.pathname === '/' && !parsed.search && !parsed.hash &&
        !parsed.username && !parsed.password) {
        origins.add(parsed.origin);
      }
    } catch {
      // Skip malformed origins; an all-invalid allowlist fails closed.
    }
  }
  return [...origins];
}

/** Authenticated invitation API. Email, token, and service credentials stay server-side. */
export function createReaderInvitationsHandler(
  env: ReaderInvitationEnv,
  fetcher: typeof fetch = fetch,
) {
  return async (request: Request): Promise<Response> => {
    const allowedOrigins = parseAllowedOrigins(env.READER_INVITATION_ALLOWED_ORIGIN);
    const origin = request.headers.get('origin');
    const matchedOrigin = origin && allowedOrigins.includes(origin) ? origin : null;
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      ...(matchedOrigin ? { 'Access-Control-Allow-Origin': matchedOrigin } : {}),
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
    if (origin && !matchedOrigin) return reply(403, { error: 'Invitation unavailable' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Invitation unavailable' });

    const url = env.SUPABASE_URL;
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !publicKey || !serviceKey) return reply(501, { error: 'Reader invitations are not configured yet' });
    try {
      const parsedUrl = new URL(url);
      const projectRef = parsedUrl.hostname.split('.')[0];
      const allowedProjectRefs = (env.READER_INVITATION_ALLOWED_PROJECT_REFS ?? '')
        .split(',').map((ref) => ref.trim()).filter(Boolean);
      const cleanBaseUrl = parsedUrl.pathname === '/' && !parsedUrl.search && !parsedUrl.hash &&
        !parsedUrl.username && !parsedUrl.password;
      const hostedProjectAllowed = parsedUrl.protocol === 'https:' && cleanBaseUrl && !parsedUrl.port &&
        parsedUrl.hostname === `${projectRef}.supabase.co` && allowedProjectRefs.includes(projectRef);
      const localStackUrls = new Set([
        'http://kong:8000',
        'http://127.0.0.1:54321',
        'http://localhost:54321',
      ]);
      const localProjectAllowed = allowedProjectRefs.includes('local') && cleanBaseUrl &&
        localStackUrls.has(parsedUrl.origin) && parsedUrl.protocol === 'http:';
      if (!hostedProjectAllowed && !localProjectAllowed) return reply(403, { error: 'Invitation unavailable' });
    } catch {
      return reply(501, { error: 'Reader invitations are not configured yet' });
    }

    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) return reply(401, { error: 'Sign in to manage Reader access' });
    const callerClient = createClient(url, publicKey, {
      global: { fetch: fetcher, headers: { Authorization: authorization } },
    });
    const { data: authData, error: authError } = await callerClient.auth.getUser();
    const user = authData.user;
    if (authError || !user?.id || !uuidPattern.test(user.id)) return reply(401, { error: 'Sign in to manage Reader access' });

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return reply(400, { error: 'Invitation details are incomplete' });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.action !== 'string' ||
      Object.keys(body).some((key) => !['action', 'email', 'displayName', 'bookshelfIds', 'bookshelfId', 'invitationId', 'readerId', 'token'].includes(key))) {
      return reply(400, { error: 'Invitation details are incomplete' });
    }

    try {
      switch (body.action) {
        case 'list': {
          if (typeof body.bookshelfId !== 'string' || !uuidPattern.test(body.bookshelfId)) {
            return reply(400, { error: 'Bookshelf unavailable' });
          }
          const { data, error } = await callerClient.rpc('list_bookshelf_readers', {
            target_bookshelf_id: body.bookshelfId,
          });
          if (error || !Array.isArray(data)) return reply(403, { error: 'Readers unavailable' });
          return reply(200, { readers: data });
        }
        case 'send': {
          const rawEmail = typeof body.email === 'string' ? body.email : '';
          const email = normalizeEmailAddress(rawEmail) ?? '';
          const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
          const bookshelfIds = body.bookshelfIds;
          if (!email || !isEmailAddress(email) || email.length > 320 || displayName.length > 80 ||
            !Array.isArray(bookshelfIds) || bookshelfIds.length < 1 || bookshelfIds.length > 20 ||
            bookshelfIds.some((id) => typeof id !== 'string' || !uuidPattern.test(id)) ||
            new Set(bookshelfIds).size !== bookshelfIds.length) {
            return reply(400, { error: 'Enter a valid email and choose at least one Bookshelf' });
          }
          if (!isRecipientAllowed(rawEmail, env.READER_INVITATION_RECIPIENT_ALLOWLIST)) {
            return reply(403, {
              code: 'RECIPIENT_NOT_ALLOWED',
              error: 'Invitations can’t be sent to this email address yet. No invitation was created.',
            });
          }
          if (user.email && email === user.email.trim().toLowerCase()) {
            return reply(409, { error: 'You can’t invite yourself. Enter the email of the person you’d like to invite.' });
          }
          const recipientHmacKey = env.READER_INVITATION_RECIPIENT_HMAC_KEY;
          if (!isValidRecipientHmacKey(recipientHmacKey)) {
            return reply(500, { error: 'Reader invitation recipient protection is not configured correctly.' });
          }
          if (!env.READER_INVITATION_REDIRECT_URL || !env.READER_INVITATION_RESEND_API_KEY || !env.READER_INVITATION_EMAIL_FROM) {
            return reply(501, { error: 'Reader invitation email is not configured yet. No invitation was sent.' });
          }
          let recipientKeyHmac: string;
          try {
            recipientKeyHmac = await computeRecipientKeyHmac(email, recipientHmacKey!);
          } catch {
            return reply(500, { error: 'Reader invitation recipient protection is not configured correctly.' });
          }
          if (!await ownsBookshelves(callerClient, user.id, bookshelfIds as string[])) {
            return reply(403, { error: 'You can invite Readers only to Bookshelves you own' });
          }
          const token = newInvitationToken();
          const tokenHash = await hashToken(token);
          const link = createInvitationLink(env, token);
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const { data: invitationRows, error } = await service.rpc('create_reader_invitation', {
            caller_id: user.id,
            target_email: email,
            target_display_name: displayName || null,
            target_bookshelf_ids: bookshelfIds,
            target_token_hash: tokenHash,
            target_recipient_key_hmac: recipientKeyHmac,
          });
          const invitation = Array.isArray(invitationRows) ? invitationRows[0] : invitationRows;
          if (error || !invitation?.invitation_id) {
            if (error?.code === 'RL429') {
              return reply(429, {
                code: 'RATE_LIMITED',
                error: 'Too many invitations sent recently. Try again later. No invitation was created.',
              });
            }
            const detail = error?.message ?? '';
            if (detail.includes('already has Reader access')) return reply(409, { error: 'This email already has Reader access to one of the selected Bookshelves.' });
            if (detail.includes('pending invitation already exists')) return reply(409, { error: 'An invitation is already waiting for this email. Resend it, or cancel it to send a corrected one.' });
            return reply(409, { error: 'This invitation could not be created. Check the email and try again.' });
          }
          const delivery = await sendInvitationEmail({
            to: email,
            subject: 'You’re invited to add Stories',
            html: invitationEmailHtml(link),
            text: invitationEmailText(link),
            idempotencyKey: `reader-invitation/${invitation.invitation_id}/send`,
          }, {
            apiKey: env.READER_INVITATION_RESEND_API_KEY,
            from: env.READER_INVITATION_EMAIL_FROM,
          }, fetcher);
          if (delivery !== 'sent') {
            if (delivery === 'not_sent') {
              await service.rpc('cancel_reader_invitation', {
                caller_id: user.id,
                target_invitation_id: invitation.invitation_id,
              });
              return reply(502, { error: 'The email provider rejected the invitation. No email was sent; try again later.' });
            }
            const { data: latest, error: latestError } = await service.from('reader_invitations')
              .select('status,expires_at,token_hash')
              .eq('id', invitation.invitation_id).eq('created_by', user.id).maybeSingle();
            if (!latestError && (latest?.status === 'cancelled' || latest?.status === 'declined')) {
              return reply(409, { error: `We couldn’t confirm whether the email was delivered, but this invitation was ${latest.status}. Its link is no longer valid.` });
            }
            if (!latestError && latest?.status === 'pending' && latest.token_hash === tokenHash &&
              new Date(latest.expires_at).getTime() > Date.now()) {
              return reply(502, { error: 'We couldn’t confirm whether the email was delivered. Its invitation link is still valid; retry from Readers if needed.' });
            }
            return reply(502, { error: 'We couldn’t confirm whether the email was delivered or whether its link is still valid. Check Readers before retrying.' });
          }
          const { data: latest, error: latestError } = await service.from('reader_invitations')
            .select('status,accepted_by,expires_at,token_hash,staged_token_hash,staged_expires_at,staged_previous_status')
            .eq('id', invitation.invitation_id).eq('created_by', user.id).maybeSingle();
          if (!latestError && latest?.status === 'accepted' && latest.accepted_by) {
            return reply(200, { ok: true, invitationId: invitation.invitation_id, expiresAt: latest.expires_at });
          }
          if (!latestError && (latest?.status === 'cancelled' || latest?.status === 'declined')) {
            return reply(409, { error: `The email was sent, but this invitation was ${latest.status} before delivery finished. Its link was invalidated.` });
          }
          const currentLinkValid = !latestError && latest?.status === 'pending' && latest.token_hash === tokenHash &&
            new Date(latest.expires_at).getTime() > Date.now() &&
            (!latest.staged_token_hash || latest.staged_previous_status === 'pending');
          if (currentLinkValid) {
            return reply(200, { ok: true, invitationId: invitation.invitation_id, expiresAt: latest.expires_at });
          }
          return reply(502, { error: 'The email was sent, but the invitation link is no longer valid or could not be confirmed. Check Readers before retrying.' });
        }
        case 'resend': {
          if (!env.READER_INVITATION_REDIRECT_URL || !env.READER_INVITATION_RESEND_API_KEY || !env.READER_INVITATION_EMAIL_FROM) {
            return reply(501, { error: 'Reader invitation email is not configured yet. No invitation was sent.' });
          }
          if (!env.READER_INVITATION_TOKEN_ENCRYPTION_KEY) {
            return reply(501, { error: 'Secure invitation retry is not configured yet. No invitation was sent.' });
          }
          if (!isValidRecipientHmacKey(env.READER_INVITATION_RECIPIENT_HMAC_KEY)) {
            return reply(500, { error: 'Reader invitation recipient protection is not configured correctly.' });
          }
          if (typeof body.invitationId !== 'string' || !uuidPattern.test(body.invitationId)) {
            return reply(400, { error: 'Invitation unavailable' });
          }
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const { data: invitationRows, error: readError } = await service.from('reader_invitations')
            .select('id,created_by,email,display_name,status,expires_at,token_hash,staged_token_hash,staged_token_ciphertext,staged_expires_at,staged_previous_status,staged_created_at,staged_send_count')
            .eq('id', body.invitationId).eq('created_by', user.id).maybeSingle();
          const invitation = invitationRows as InvitationRow | null;
          if (readError || !invitation || !['pending', 'expired', 'declined'].includes(invitation.status)) {
            return reply(404, { error: 'Invitation unavailable' });
          }
          if (!isRecipientAllowed(invitation.email, env.READER_INVITATION_RECIPIENT_ALLOWLIST)) {
            return reply(403, {
              code: 'RECIPIENT_NOT_ALLOWED',
              error: 'Invitations can’t be sent to this email address right now. No email was sent; the earlier invite link is unchanged.',
            });
          }
          const hasCurrentStage = !!invitation.staged_token_hash && !!invitation.staged_token_ciphertext &&
            !!invitation.staged_expires_at && new Date(invitation.staged_expires_at).getTime() > Date.now() &&
            (invitation.staged_send_count ?? 1) < DEFAULT_STAGED_SENDS_PER_BATCH;
          let token = hasCurrentStage
            ? await decryptToken(invitation.staged_token_ciphertext!, env.READER_INVITATION_TOKEN_ENCRYPTION_KEY, invitation.id)
            : newInvitationToken();
          let tokenHash = hasCurrentStage ? invitation.staged_token_hash! : await hashToken(token);
          let ciphertext = hasCurrentStage
            ? invitation.staged_token_ciphertext!
            : await encryptToken(token, env.READER_INVITATION_TOKEN_ENCRYPTION_KEY, invitation.id);
          let link = createInvitationLink(env, token);
          const { data: stageRows, error: stageError } = await service.rpc('stage_reader_invitation_resend', {
            caller_id: user.id,
            target_invitation_id: invitation.id,
            target_token_hash: tokenHash,
            target_token_ciphertext: ciphertext,
          });
          const staged = Array.isArray(stageRows) ? stageRows[0] : stageRows;
          if (stageError?.code === '22023' && stageError.message === 'Invitation cannot be resent') {
            return reply(409, { error: invitation.status === 'pending'
              ? 'This invitation can’t be resent. Cancel it and send a new invitation.'
              : 'This invitation can’t be resent. Invite them again from Invite a Reader.' });
          }
          if (stageError?.code === 'RL429') {
            return reply(429, {
              code: 'RATE_LIMITED',
              error: resendRateLimitCopy(invitation, stageError.message),
            });
          }
          if (stageError || !staged?.staged_token_hash || !staged?.staged_token_ciphertext) {
            const { data: latest, error: latestError } = await service.from('reader_invitations')
              .select('status,accepted_by,expires_at,token_hash,staged_token_hash,staged_expires_at,staged_previous_status')
              .eq('id', invitation.id).eq('created_by', user.id).maybeSingle();
            if (!latestError && latest?.status === 'accepted' && latest.accepted_by) {
              return reply(409, { error: 'This invitation has already been accepted. No email was sent by this resend.' });
            }
            if (!latestError && (latest?.status === 'cancelled' || latest?.status === 'declined')) {
              return reply(409, { error: `This invitation was ${latest.status} before the resend started. No email was sent.` });
            }
            const currentLinkValid = !latestError && latest?.status === 'pending' && latest.token_hash === tokenHash &&
              new Date(latest.expires_at).getTime() > Date.now() &&
              (!latest.staged_token_hash || latest.staged_previous_status === 'pending');
            if (currentLinkValid) {
              return reply(409, { error: 'A resend is already being prepared. The current invitation link is still valid; try again shortly. No email was sent by this attempt.' });
            }
            return reply(409, { error: 'The invitation changed before this resend could be prepared. Check Readers before retrying. No email was sent by this attempt.' });
          }
          const reusedStage = staged.reused === true;
          if (staged.staged_token_hash !== tokenHash) {
            tokenHash = staged.staged_token_hash;
            ciphertext = staged.staged_token_ciphertext;
            token = await decryptToken(ciphertext, env.READER_INVITATION_TOKEN_ENCRYPTION_KEY, invitation.id);
            link = createInvitationLink(env, token);
          }
          const stagedCreatedAt = staged.staged_created_at;
          const stagedEpoch = typeof stagedCreatedAt === 'string' ? Date.parse(stagedCreatedAt) : NaN;
          if (!Number.isFinite(stagedEpoch)) {
            return reply(502, { error: 'The resend could not be prepared safely. ' + invitationLinkStatusCopy(invitation) });
          }
          // Resend reuses this batch key across retries; a new batch gets a new created-at epoch.
          let providerStatus: number | null = null;
          const delivery = await sendInvitationEmail({
            to: invitation.email,
            subject: 'You’re invited to add Stories',
            html: invitationEmailHtml(link),
            text: invitationEmailText(link),
            idempotencyKey: 'reader-invitation/' + invitation.id + '/' + stagedEpoch,
          }, {
            apiKey: env.READER_INVITATION_RESEND_API_KEY,
            from: env.READER_INVITATION_EMAIL_FROM,
          }, fetcher, (status) => { providerStatus = status; });
          if (delivery === 'uncertain' && providerStatus === 409) {
            return reply(502, { error: 'Couldn’t resend the email, and we couldn’t confirm which invite link works. Check Readers before retrying.' });
          }
          if (delivery !== 'sent') {
            let discardSucceeded = false;
            if (delivery === 'not_sent') {
              if (reusedStage) {
                try {
                  await service.rpc('release_reader_invitation_send', {
                    caller_id: user.id,
                    target_invitation_id: invitation.id,
                    target_token_hash: tokenHash,
                  });
                } catch {
                  // Ignore a failed refund; the provider rejection still controls the response.
                }
              } else {
                try {
                  const { error: discardError } = await service.rpc('discard_staged_reader_invitation_resend', {
                    caller_id: user.id,
                    target_invitation_id: invitation.id,
                    target_token_hash: tokenHash,
                  });
                  discardSucceeded = !discardError;
                } catch {
                  discardSucceeded = false;
                }
              }
            }
            let latest: {
              status?: string;
              expires_at?: string;
              token_hash?: string;
              staged_token_hash?: string | null;
              staged_expires_at?: string | null;
              staged_previous_status?: string | null;
            } | null = null;
            let latestError = true;
            try {
              const result = await service.from('reader_invitations')
                .select('status,expires_at,token_hash,staged_token_hash,staged_expires_at,staged_previous_status')
                .eq('id', invitation.id).eq('created_by', user.id).maybeSingle();
              latest = result.data;
              latestError = !!result.error;
            } catch {
              latestError = true;
            }
            const restoredDeclined = discardSucceeded && invitation.status === 'declined' && latest?.status === 'declined';
            if (!latestError && latest && (latest.status === 'cancelled' || latest.status === 'declined') && !restoredDeclined) {
              return reply(409, { error: `The invitation was ${latest.status} while the email was being processed. Its link is no longer valid.` });
            }
            const now = Date.now();
            const stagedLinkValid = !latestError && latest?.status === 'pending' && latest.staged_token_hash === tokenHash &&
              !!latest.staged_expires_at && new Date(latest.staged_expires_at).getTime() > now;
            const originalLinkValid = !latestError && latest?.status === 'pending' && latest.token_hash === invitation.token_hash &&
              new Date(latest.expires_at ?? '').getTime() > now &&
              (!latest.staged_token_hash || latest.staged_previous_status === 'pending');
            if (originalLinkValid) {
              let message = 'Couldn’t resend the email. The earlier invite link still works.';
              if (delivery === 'uncertain' && discardSucceeded) {
                message += ' If this email does arrive, its link won’t work.';
              } else if (!reusedStage && !discardSucceeded && stagedLinkValid) {
                message += ' If this email does arrive, its link will also work.';
              }
              return reply(502, { error: message });
            }
            if (reusedStage && stagedLinkValid) {
              return reply(502, { error: 'Couldn’t resend the email. The invite link from the earlier resend still works.' });
            }
            if (stagedLinkValid) {
              return reply(502, { error: 'Couldn’t resend the email. The link from this resend still works; try again from Readers to resend it.' });
            }
            const earlierExpired = invitation.status === 'expired' || latest?.status === 'expired' ||
              new Date(invitation.expires_at).getTime() <= now ||
              (!!latest?.expires_at && new Date(latest.expires_at).getTime() <= now);
            if (!latestError && latest && (earlierExpired || restoredDeclined)) {
              const reason = restoredDeclined
                ? 'The earlier invite was declined'
                : 'The earlier invite had expired';
              return reply(502, { error: `Couldn’t resend the email. ${reason}, so its link can’t be used. Try again later.` });
            }
            return reply(502, { error: 'Couldn’t resend the email, and we couldn’t confirm which invite link works. Check Readers before retrying.' });
          }
          const finalizeResend = async () => {
            try {
              return await service.rpc('finalize_reader_invitation_resend', {
                caller_id: user.id,
                target_invitation_id: invitation.id,
                target_token_hash: tokenHash,
              });
            } catch {
              return { data: null, error: true };
            }
          };
          let finalized = await finalizeResend();
          if (finalized.error || !finalized.data) finalized = await finalizeResend();
          if (finalized.error || !finalized.data) {
            let latest: {
              status?: string;
              accepted_by?: string | null;
              expires_at?: string;
              token_hash?: string;
              staged_token_hash?: string | null;
              staged_expires_at?: string | null;
              staged_previous_status?: string | null;
            } | null = null;
            let latestError = true;
            try {
              const result = await service.from('reader_invitations')
                .select('status,accepted_by,expires_at,token_hash,staged_token_hash,staged_expires_at,staged_previous_status')
                .eq('id', invitation.id).eq('created_by', user.id).maybeSingle();
              latest = result.data;
              latestError = !!result.error;
            } catch {
              latestError = true;
            }
            if (!latestError && latest?.status === 'accepted' && latest.accepted_by) {
              return reply(200, { ok: true, expiresAt: latest.expires_at });
            }
            if (!latestError && latest && (latest.status === 'cancelled' || latest.status === 'declined')) {
              return reply(409, { error: `The email was sent, but this invitation was ${latest.status} before the resend finished. Its link was invalidated.` });
            }
            const now = Date.now();
            const finalizedLinkValid = latest?.status === 'pending' && latest.token_hash === tokenHash &&
              new Date(latest.expires_at ?? '').getTime() > now;
            const stagedLinkValid = latest?.status === 'pending' && latest.staged_token_hash === tokenHash &&
              !!latest.staged_expires_at && new Date(latest.staged_expires_at ?? '').getTime() > now;
            if (finalizedLinkValid && latest) return reply(200, { ok: true, expiresAt: latest.expires_at });
            if (stagedLinkValid) {
              const earlierLinkValid = !!latest && invitation.status === 'pending' && latest.status === 'pending' &&
                latest.token_hash === invitation.token_hash &&
                new Date(invitation.expires_at).getTime() > now &&
                new Date(latest.expires_at ?? '').getTime() > now &&
                (!latest.staged_token_hash || latest.staged_previous_status === 'pending');
              const earlierLinkClause = earlierLinkValid ? ' The earlier invite link also still works.' : '';
              return reply(502, { error: `The email was sent and its link works, but we couldn’t finish updating the invite.${earlierLinkClause} Resending from Readers reuses the same link and finishes the update.` });
            }
            return reply(502, { error: 'The email was sent, but we couldn’t confirm whether its link works. Check Readers before retrying.' });
          }
          return reply(200, { ok: true, expiresAt: finalized.data });
        }
        case 'cancel': {
          if (typeof body.invitationId !== 'string' || !uuidPattern.test(body.invitationId)) {
            return reply(400, { error: 'Invitation unavailable' });
          }
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const { data, error } = await service.rpc('cancel_reader_invitation', {
            caller_id: user.id,
            target_invitation_id: body.invitationId,
          });
          return error || data === false
            ? reply(404, { error: 'Invitation unavailable' })
            : reply(200, { ok: true });
        }
        case 'remove': {
          if (typeof body.bookshelfId !== 'string' || !uuidPattern.test(body.bookshelfId) ||
            typeof body.readerId !== 'string' || !uuidPattern.test(body.readerId)) {
            return reply(400, { error: 'Reader unavailable' });
          }
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const { data, error } = await service.rpc('remove_bookshelf_reader', {
            caller_id: user.id,
            target_bookshelf_id: body.bookshelfId,
            target_reader_id: body.readerId,
          });
          return error || data === false
            ? reply(404, { error: 'Reader unavailable' })
            : reply(200, { ok: true });
        }
        case 'create_link': {
          if (typeof body.bookshelfId !== 'string' || !uuidPattern.test(body.bookshelfId)) {
            return reply(400, { error: 'Bookshelf unavailable' });
          }
          const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
          if (displayName.length > 80) return reply(400, { error: 'Invitation details are incomplete' });
          if (!env.READER_INVITATION_REDIRECT_URL) {
            return reply(501, { error: 'Reader invitation links are not configured yet. No invitation was created.' });
          }
          const recipientHmacKey = env.READER_INVITATION_RECIPIENT_HMAC_KEY;
          if (!isValidRecipientHmacKey(recipientHmacKey)) {
            return reply(500, { error: 'Reader invitation recipient protection is not configured correctly.' });
          }
          if (!await ownsBookshelves(callerClient, user.id, [body.bookshelfId])) {
            return reply(403, { error: 'You can invite Readers only to Bookshelves you own' });
          }
          const token = newInvitationToken();
          const tokenHash = await hashToken(token);
          let recipientKeyHmac: string;
          try {
            recipientKeyHmac = await computeRecipientKeyHmac(`link.${body.bookshelfId.toLowerCase()}@invite.familystory.invalid`, recipientHmacKey!);
          } catch {
            return reply(500, { error: 'Reader invitation recipient protection is not configured correctly.' });
          }
          const link = createInvitationLink(env, token);
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const { data: invitationRows, error } = await service.rpc('create_reader_link_invitation', {
            caller_id: user.id,
            target_bookshelf_id: body.bookshelfId,
            target_display_name: displayName || null,
            target_token_hash: tokenHash,
            target_recipient_key_hmac: recipientKeyHmac,
          });
          const invitation = Array.isArray(invitationRows) ? invitationRows[0] : invitationRows;
          if (error || !invitation?.invitation_id) {
            if (error?.code === 'RL429') {
              return reply(429, {
                code: 'RATE_LIMITED',
                error: 'Too many invitations sent recently. Try again later. No invitation was created.',
              });
            }
            return reply(409, { error: 'This invite link could not be created. Try again.' });
          }
          return reply(200, {
            ok: true,
            invitationId: invitation.invitation_id,
            inviteUrl: link,
            expiresAt: invitation.expires_at,
          });
        }
        case 'accept': {
          const token = typeof body.token === 'string' ? body.token : '';
          if (!/^[0-9a-f]{64}$/.test(token)) return reply(403, { code: 'INVITATION_UNAVAILABLE', error: 'This invitation expired or is no longer available.' });
          if (!user.email || !user.email_confirmed_at) return reply(403, { code: 'EMAIL_MISMATCH', error: 'Sign in with the invited, confirmed email address.' });
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const tokenHash = await hashToken(token);
          const { data: invite, error: inviteError } = await service.from('reader_invitations')
            .select('id,email,delivery_mode,status,expires_at,token_hash,staged_token_hash,staged_expires_at,staged_previous_status,accepted_by')
            .or(`token_hash.eq.${tokenHash},staged_token_hash.eq.${tokenHash}`).maybeSingle();
          const currentTokenValid = invite?.token_hash === tokenHash && new Date(invite.expires_at).getTime() > Date.now() &&
            (!invite.staged_token_hash || invite.staged_previous_status === 'pending');
          const stagedTokenValid = invite?.staged_token_hash === tokenHash && !!invite.staged_expires_at && new Date(invite.staged_expires_at).getTime() > Date.now();
          const callerAlreadyAccepted = invite?.status === 'accepted' && invite.accepted_by === user.id;
          if (inviteError || !invite || !(currentTokenValid || stagedTokenValid) ||
            !(invite.status === 'pending' || callerAlreadyAccepted)) {
            return reply(403, { code: 'INVITATION_UNAVAILABLE', error: 'This invitation expired or is no longer available.' });
          }
          if (invite.delivery_mode !== 'link' && invite.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
            return reply(403, { code: 'EMAIL_MISMATCH', error: 'Sign in with the invited email address.' });
          }
          const { data, error } = await service.rpc('accept_reader_invitation', {
            target_token_hash: tokenHash,
            caller_id: user.id,
            caller_email: user.email,
          });
          if (error || data === -1) return reply(403, { code: 'INVITATION_UNAVAILABLE', error: 'This invitation expired or is no longer available.' });
          if (callerAlreadyAccepted || data === 0) return reply(200, { ok: true });
          try {
            const links = await service.from('reader_invitation_bookshelves').select('bookshelf_id').eq('invitation_id', invite.id).eq('status', 'active').eq('reader_id', user.id);
            if (links.error) throw links.error;
            const ids = (links.data ?? []).map((row) => row.bookshelf_id);
            if (ids.length !== 1) return reply(200, { ok: true });
            const bookshelfId = ids[0];
            const members = await service.from('bookshelf_members').select('bookshelf_id').eq('user_id', user.id).eq('status', 'active').eq('role', 'reader').in('bookshelf_id', ids);
            if (members.error) throw members.error;
            if (!(members.data ?? []).some((row) => row.bookshelf_id === bookshelfId)) return reply(200, { ok: true });
            const child = await service.from('children').select('name').eq('bookshelf_id', bookshelfId).maybeSingle();
            if (child.error) throw child.error;
            let name = child.data?.name;
            if (!child.data) {
              const shelf = await service.from('bookshelves').select('child_name').eq('id', bookshelfId).maybeSingle();
              if (shelf.error) throw shelf.error;
              name = shelf.data?.child_name;
            }
            const childName = typeof name === 'string' ? name.trim() : '';
            return reply(200, { ok: true, bookshelfId, ...(childName ? { childName } : {}) });
          } catch {
            return reply(200, { ok: true });
          }
        }
        case 'decline': {
          const token = typeof body.token === 'string' ? body.token : '';
          if (!/^[0-9a-f]{64}$/.test(token) || !user.email || !user.email_confirmed_at) {
            return reply(403, { code: 'EMAIL_MISMATCH', error: 'Sign in with the invited, confirmed email address.' });
          }
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const { data, error } = await service.rpc('decline_reader_invitation', {
            target_token_hash: await hashToken(token),
            caller_id: user.id,
            caller_email: user.email,
          });
          return error || data === false
            ? reply(403, { code: 'INVITATION_UNAVAILABLE', error: 'This invitation expired or is no longer available.' })
            : reply(200, { ok: true });
        }
        default:
          return reply(400, { error: 'Invitation action unavailable' });
      }
    } catch {
      return reply(502, { error: 'Reader invitations are temporarily unavailable. No access change was confirmed.' });
    }
  };
}

async function ownsBookshelves(client: SupabaseClient, callerId: string, shelfIds: string[]): Promise<boolean> {
  const { data, error } = await client.from('bookshelves').select('id').eq('owner_id', callerId).in('id', shelfIds);
  return !error && Array.isArray(data) && data.length === shelfIds.length;
}

function newInvitationToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function encryptToken(token: string, secret: string, invitationId: string): Promise<string> {
  const key = await importEncryptionKey(secret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const cipher = await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(invitationId),
  }, key, new TextEncoder().encode(token));
  return `${toHex(iv)}.${toHex(new Uint8Array(cipher))}`;
}

async function decryptToken(value: string, secret: string, invitationId: string): Promise<string> {
  const [ivHex, cipherHex, extra] = value.split('.');
  if (!ivHex || !cipherHex || extra || !/^[0-9a-f]{24}$/.test(ivHex) || !/^[0-9a-f]+$/.test(cipherHex)) {
    throw new Error('Staged invitation token is unavailable');
  }
  const key = await importEncryptionKey(secret);
  const clear = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: fromHex(ivHex), additionalData: new TextEncoder().encode(invitationId),
  }, key, fromHex(cipherHex));
  const token = new TextDecoder().decode(clear);
  if (!/^[0-9a-f]{64}$/.test(token)) throw new Error('Staged invitation token is unavailable');
  return token;
}

async function importEncryptionKey(secret: string): Promise<CryptoKey> {
  let raw: Uint8Array<ArrayBuffer>;
  if (/^[0-9a-f]{64}$/i.test(secret)) {
    raw = fromHex(secret);
  } else {
    let binary: string;
    try {
      binary = atob(secret);
    } catch {
      throw new Error('Invitation encryption key must encode 32 bytes');
    }
    if (binary.length !== 32) throw new Error('Invitation encryption key must encode 32 bytes');
    raw = new Uint8Array(new ArrayBuffer(32));
    for (let index = 0; index < binary.length; index += 1) raw[index] = binary.charCodeAt(index);
  }
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value: string): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(new ArrayBuffer(value.length / 2));
  for (let index = 0; index < output.length; index += 1) output[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  return output;
}

function createInvitationLink(env: ReaderInvitationEnv, invitationToken: string): string {
  const redirect = env.READER_INVITATION_REDIRECT_URL;
  if (!redirect) throw new Error('Invitation redirect is not configured');
  let callback: URL;
  try {
    callback = new URL(redirect);
    const allowedOrigins = parseAllowedOrigins(env.READER_INVITATION_ALLOWED_ORIGIN);
    if (allowedOrigins.length === 0) throw new Error();
    const originAllowed = allowedOrigins.includes(callback.origin) || callback.origin === 'https://story.peaces.lol';
    if (callback.pathname !== '/auth/callback' || callback.protocol !== 'https:' ||
      callback.username || callback.password || callback.port || !originAllowed) throw new Error();
  } catch {
    throw new Error('Invitation redirect is not configured');
  }
  callback.searchParams.delete('invitation');
  callback.searchParams.delete('token');
  callback.hash = `token=${encodeURIComponent(invitationToken)}`;
  return callback.toString();
}

// The greeting is always a plain "Hello": no display name or email address goes to the email provider.
function invitationEmailHtml(link: string): string {
  const escapedLink = escapeHtml(link);
  return `<p>Hello,</p><p>You’ve been invited to add your own Stories to a family Bookshelf. Sign in with this email address to accept. This invitation expires in seven days.</p><p><a href="${escapedLink}">Accept invitation</a></p><p>If you weren’t expecting this email, you can ignore it.</p>`;
}

function invitationEmailText(link: string): string {
  return `Hello,\n\nYou’ve been invited to add your own Stories to a family Bookshelf. Sign in with this email address to accept. This invitation expires in seven days.\n\nAccept invitation: ${link}\n\nIf you weren’t expecting this email, you can ignore it.`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] ?? character);
}
