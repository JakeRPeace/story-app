import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';

type Environment = Partial<Record<
  'SUPABASE_URL' | 'SUPABASE_PUBLISHABLE_KEY' | 'SUPABASE_ANON_KEY' |
  'SUPABASE_SERVICE_ROLE_KEY' | 'READER_INVITATION_REDIRECT_URL' |
  'READER_INVITATION_ALLOWED_ORIGIN' | 'READER_INVITATION_RESEND_API_KEY' |
  'READER_INVITATION_EMAIL_FROM' | 'READER_INVITATION_TOKEN_ENCRYPTION_KEY', string
>>;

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
};

const allowedProjectRefs = ['rpnvfmdaceodbcvysdra'];
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Authenticated invitation API. Email, token, and service credentials stay server-side. */
export function createReaderInvitationsHandler(
  env: Environment,
  fetcher: typeof fetch = fetch,
  projectRefs: readonly string[] = allowedProjectRefs,
) {
  return async (request: Request): Promise<Response> => {
    const allowedOrigin = env.READER_INVITATION_ALLOWED_ORIGIN || 'https://story.peaces.lol';
    const origin = request.headers.get('origin');
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      ...(origin === allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
    if (origin && origin !== allowedOrigin) return reply(403, { error: 'Invitation unavailable' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Invitation unavailable' });

    const url = env.SUPABASE_URL;
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !publicKey || !serviceKey) return reply(501, { error: 'Reader invitations are not configured yet' });
    try {
      const parsedUrl = new URL(url);
      const projectRef = parsedUrl.hostname.split('.')[0];
      if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== `${projectRef}.supabase.co` ||
        !projectRefs.includes(projectRef)) return reply(403, { error: 'Invitation unavailable' });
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
          if (!env.READER_INVITATION_REDIRECT_URL || !env.READER_INVITATION_RESEND_API_KEY || !env.READER_INVITATION_EMAIL_FROM) {
            return reply(501, { error: 'Reader invitation email is not configured yet. No invitation was sent.' });
          }
          const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
          const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
          const bookshelfIds = body.bookshelfIds;
          if (!emailPattern.test(email) || email.length > 320 || displayName.length > 80 ||
            !Array.isArray(bookshelfIds) || bookshelfIds.length < 1 || bookshelfIds.length > 20 ||
            bookshelfIds.some((id) => typeof id !== 'string' || !uuidPattern.test(id)) ||
            new Set(bookshelfIds).size !== bookshelfIds.length) {
            return reply(400, { error: 'Enter a valid email and choose at least one Bookshelf' });
          }
          if (user.email && email === user.email.trim().toLowerCase()) {
            return reply(409, { error: 'You already have Parent access to your own account' });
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
          });
          const invitation = Array.isArray(invitationRows) ? invitationRows[0] : invitationRows;
          if (error || !invitation?.invitation_id) {
            const detail = error?.message ?? '';
            if (detail.includes('already has Reader access')) return reply(409, { error: 'This email already has Reader access to one of the selected Bookshelves.' });
            if (detail.includes('pending invitation already exists')) return reply(409, { error: 'An invitation is already waiting for this email. Resend the existing invitation or wait until it expires before adding another Bookshelf.' });
            return reply(409, { error: 'This invitation could not be created. Check the email and try again.' });
          }
          const delivery = await sendInvitationEmail(env, fetcher, email, link, displayName || email);
          if (delivery !== 'sent') {
            if (delivery === 'rejected') {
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
          if (typeof body.invitationId !== 'string' || !uuidPattern.test(body.invitationId)) {
            return reply(400, { error: 'Invitation unavailable' });
          }
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const { data: invitationRows, error: readError } = await service.from('reader_invitations')
            .select('id,created_by,email,display_name,status,expires_at,token_hash,staged_token_hash,staged_token_ciphertext,staged_expires_at,staged_previous_status')
            .eq('id', body.invitationId).eq('created_by', user.id).maybeSingle();
          const invitation = invitationRows as InvitationRow | null;
          if (readError || !invitation || !['pending', 'expired', 'declined'].includes(invitation.status)) {
            return reply(404, { error: 'Invitation unavailable' });
          }
          const hasCurrentStage = !!invitation.staged_token_hash && !!invitation.staged_token_ciphertext &&
            !!invitation.staged_expires_at && new Date(invitation.staged_expires_at).getTime() > Date.now();
          let token = hasCurrentStage
            ? await decryptToken(invitation.staged_token_ciphertext!, env.READER_INVITATION_TOKEN_ENCRYPTION_KEY)
            : newInvitationToken();
          let tokenHash = hasCurrentStage ? invitation.staged_token_hash! : await hashToken(token);
          let ciphertext = hasCurrentStage
            ? invitation.staged_token_ciphertext!
            : await encryptToken(token, env.READER_INVITATION_TOKEN_ENCRYPTION_KEY);
          let link = createInvitationLink(env, token);
          const { data: stageRows, error: stageError } = await service.rpc('stage_reader_invitation_resend', {
            caller_id: user.id,
            target_invitation_id: invitation.id,
            target_token_hash: tokenHash,
            target_token_ciphertext: ciphertext,
          });
          const staged = Array.isArray(stageRows) ? stageRows[0] : stageRows;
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
            token = await decryptToken(ciphertext, env.READER_INVITATION_TOKEN_ENCRYPTION_KEY);
            link = createInvitationLink(env, token);
          }
          const delivery = await sendInvitationEmail(env, fetcher, invitation.email, link, invitation.display_name || invitation.email);
          if (delivery !== 'sent') {
            let discardSucceeded = false;
            if (!reusedStage) {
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
              let message = 'Couldn\'t resend the email. The earlier invite link still works.';
              if (delivery === 'uncertain' && discardSucceeded) {
                message += ' If this email does arrive, its link won\'t work.';
              } else if (!reusedStage && !discardSucceeded && stagedLinkValid) {
                message += ' If this email does arrive, its link will also work.';
              }
              return reply(502, { error: message });
            }
            if (reusedStage && stagedLinkValid) {
              return reply(502, { error: 'Couldn\'t resend the email. The invite link from the earlier resend still works.' });
            }
            if (stagedLinkValid) {
              return reply(502, { error: 'Couldn\'t resend the email. The link from this resend still works; try again from Readers to resend it.' });
            }
            const earlierExpired = invitation.status === 'expired' || latest?.status === 'expired' ||
              new Date(invitation.expires_at).getTime() <= now ||
              (!!latest?.expires_at && new Date(latest.expires_at).getTime() <= now);
            if (!latestError && latest && (earlierExpired || restoredDeclined)) {
              const reason = restoredDeclined
                ? 'The earlier invite was declined'
                : 'The earlier invite had expired';
              return reply(502, { error: `Couldn't resend the email. ${reason}, so its link can't be used. Try again later.` });
            }
            return reply(502, { error: 'Couldn\'t resend the email, and we couldn\'t confirm which invite link works. Check Readers before retrying.' });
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
              return reply(502, { error: `The email was sent and its link works, but we couldn\'t finish updating the invite.${earlierLinkClause} Resending from Readers reuses the same link and finishes the update.` });
            }
            return reply(502, { error: 'The email was sent, but we couldn\'t confirm whether its link works. Check Readers before retrying.' });
          }
          return reply(200, { ok: true, expiresAt: finalized.data });
        }
        case 'cancel': {
          if (typeof body.invitationId !== 'string' || !uuidPattern.test(body.invitationId)) {
            return reply(400, { error: 'Invitation unavailable' });
          }
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const { error } = await service.rpc('cancel_reader_invitation', {
            caller_id: user.id,
            target_invitation_id: body.invitationId,
          });
          return error ? reply(404, { error: 'Invitation unavailable' }) : reply(200, { ok: true });
        }
        case 'remove': {
          if (typeof body.bookshelfId !== 'string' || !uuidPattern.test(body.bookshelfId) ||
            typeof body.readerId !== 'string' || !uuidPattern.test(body.readerId)) {
            return reply(400, { error: 'Reader unavailable' });
          }
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const { error } = await service.rpc('remove_bookshelf_reader', {
            caller_id: user.id,
            target_bookshelf_id: body.bookshelfId,
            target_reader_id: body.readerId,
          });
          return error ? reply(404, { error: 'Reader unavailable' }) : reply(200, { ok: true });
        }
        case 'accept': {
          const token = typeof body.token === 'string' ? body.token : '';
          if (!/^[0-9a-f]{64}$/.test(token)) return reply(403, { code: 'INVITATION_UNAVAILABLE', error: 'This invitation expired or is no longer available.' });
          if (!user.email || !user.email_confirmed_at) return reply(403, { code: 'EMAIL_MISMATCH', error: 'Sign in with the invited, confirmed email address.' });
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const tokenHash = await hashToken(token);
          const { data: invite, error: inviteError } = await service.from('reader_invitations')
            .select('email,status,expires_at,token_hash,staged_token_hash,staged_expires_at,staged_previous_status,accepted_by')
            .or(`token_hash.eq.${tokenHash},staged_token_hash.eq.${tokenHash}`).maybeSingle();
          const currentTokenValid = invite?.token_hash === tokenHash && new Date(invite.expires_at).getTime() > Date.now() &&
            (!invite.staged_token_hash || invite.staged_previous_status === 'pending');
          const stagedTokenValid = invite?.staged_token_hash === tokenHash && !!invite.staged_expires_at && new Date(invite.staged_expires_at).getTime() > Date.now();
          const callerAlreadyAccepted = invite?.status === 'accepted' && invite.accepted_by === user.id;
          if (inviteError || !invite || !(currentTokenValid || stagedTokenValid) ||
            !(invite.status === 'pending' || callerAlreadyAccepted)) {
            return reply(403, { code: 'INVITATION_UNAVAILABLE', error: 'This invitation expired or is no longer available.' });
          }
          if (invite.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
            return reply(403, { code: 'EMAIL_MISMATCH', error: 'Sign in with the invited email address.' });
          }
          const { error } = await service.rpc('accept_reader_invitation', {
            target_token_hash: tokenHash,
            caller_id: user.id,
            caller_email: user.email,
          });
          return error ? reply(403, { code: 'INVITATION_UNAVAILABLE', error: 'This invitation expired or is no longer available.' }) : reply(200, { ok: true });
        }
        case 'decline': {
          const token = typeof body.token === 'string' ? body.token : '';
          if (!/^[0-9a-f]{64}$/.test(token) || !user.email || !user.email_confirmed_at) {
            return reply(403, { code: 'EMAIL_MISMATCH', error: 'Sign in with the invited, confirmed email address.' });
          }
          const service = createClient(url, serviceKey, { global: { fetch: fetcher } });
          const { error } = await service.rpc('decline_reader_invitation', {
            target_token_hash: await hashToken(token),
            caller_id: user.id,
            caller_email: user.email,
          });
          return error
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

async function encryptToken(token: string, secret: string): Promise<string> {
  const key = await importEncryptionKey(secret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token));
  return `${toHex(iv)}.${toHex(new Uint8Array(cipher))}`;
}

async function decryptToken(value: string, secret: string): Promise<string> {
  const [ivHex, cipherHex, extra] = value.split('.');
  if (!ivHex || !cipherHex || extra || !/^[0-9a-f]{24}$/.test(ivHex) || !/^[0-9a-f]+$/.test(cipherHex)) {
    throw new Error('Staged invitation token is unavailable');
  }
  const key = await importEncryptionKey(secret);
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromHex(ivHex) }, key, fromHex(cipherHex));
  const token = new TextDecoder().decode(clear);
  if (!/^[0-9a-f]{64}$/.test(token)) throw new Error('Staged invitation token is unavailable');
  return token;
}

async function importEncryptionKey(secret: string): Promise<CryptoKey> {
  if (!/^[0-9a-f]{64}$/i.test(secret)) throw new Error('Invitation encryption key must be 32-byte hex');
  return crypto.subtle.importKey('raw', fromHex(secret), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value: string): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(new ArrayBuffer(value.length / 2));
  for (let index = 0; index < output.length; index += 1) output[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  return output;
}

function createInvitationLink(env: Environment, invitationToken: string): string {
  const redirect = env.READER_INVITATION_REDIRECT_URL;
  if (!redirect) throw new Error('Invitation redirect is not configured');
  let callback: URL;
  try {
    callback = new URL(redirect);
    const configuredOrigin = new URL(env.READER_INVITATION_ALLOWED_ORIGIN || 'https://story.peaces.lol').origin;
    if (callback.pathname !== '/auth/callback' || callback.protocol !== 'https:' || callback.origin !== configuredOrigin) throw new Error();
  } catch {
    throw new Error('Invitation redirect is not configured');
  }
  callback.searchParams.set('invitation', invitationToken);
  return callback.toString();
}

async function sendInvitationEmail(
  env: Environment,
  fetcher: typeof fetch,
  email: string,
  link: string,
  greeting: string,
): Promise<'sent' | 'rejected' | 'uncertain'> {
  const apiKey = env.READER_INVITATION_RESEND_API_KEY;
  const sender = env.READER_INVITATION_EMAIL_FROM;
  if (!apiKey || !sender) return 'rejected';
  const escapedGreeting = escapeHtml(greeting);
  const escapedLink = escapeHtml(link);
  try {
    const response = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: sender,
        to: [email],
        subject: 'You’re invited to read a Story',
        html: `<p>Hello ${escapedGreeting},</p><p>You’ve been invited to add your own Stories to a family Bookshelf. Sign in with this email address to accept. This invitation expires in seven days.</p><p><a href="${escapedLink}">Accept invitation</a></p><p>If you weren’t expecting this email, you can ignore it.</p>`,
        text: `Hello ${greeting},\n\nYou’ve been invited to add your own Stories to a family Bookshelf. Sign in with this email address to accept. This invitation expires in seven days.\n\nAccept invitation: ${link}\n\nIf you weren’t expecting this email, you can ignore it.`,
      }),
    });
    if (response.ok) return 'sent';
    return response.status === 408 || response.status === 429 || response.status >= 500
      ? 'uncertain'
      : 'rejected';
  } catch {
    return 'uncertain';
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] ?? character);
}
