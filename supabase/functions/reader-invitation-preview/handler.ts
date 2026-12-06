import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

type PreviewEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
};

const tokenPattern = /^[0-9a-f]{64}$/;
const photoPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$/;

/** Public, read-only check for a fragment token. Child details are returned only for a live link. */
export function createReaderInvitationPreviewHandler(env: PreviewEnv, fetcher: typeof fetch = fetch) {
  return async (request: Request): Promise<Response> => {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { valid: false });
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(200, { valid: false });

    let token = '';
    try {
      const raw = await request.text();
      if (raw.length > 2000) return reply(200, { valid: false });
      const body = JSON.parse(raw) as { token?: unknown };
      token = typeof body.token === 'string' ? body.token : '';
    } catch {
      return reply(200, { valid: false });
    }
    if (!tokenPattern.test(token)) return reply(200, { valid: false });

    try {
      const service = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { global: { fetch: fetcher } });
      const tokenHash = await hashToken(token);
      const { data, error } = await service.rpc('preview_reader_invitation', { target_token_hash: tokenHash });
      const row = Array.isArray(data) ? data[0] : undefined;
      if (error || !row || row.delivery_mode !== 'link') return reply(200, { valid: false });
      const childPhotoUrl = await signPhoto(env, fetcher, row.child_photo_path);
      return reply(200, {
        valid: true,
        inviterName: typeof row.inviter_display_name === 'string' ? row.inviter_display_name : 'A family member',
        ...(typeof row.child_name === 'string' && row.child_name ? { childName: row.child_name } : {}),
        ...(typeof row.child_avatar_key === 'string' && row.child_avatar_key ? { childAvatarKey: row.child_avatar_key } : {}),
        ...(childPhotoUrl ? { childPhotoUrl } : {}),
      });
    } catch {
      return reply(200, { valid: false });
    }
  };
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function signPhoto(env: PreviewEnv, fetcher: typeof fetch, path: unknown): Promise<string | undefined> {
  if (typeof path !== 'string' || !photoPattern.test(path) || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return undefined;
  const response = await fetcher(new URL(`/storage/v1/object/sign/child-photos/${path}`, env.SUPABASE_URL), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ expiresIn: 300 }),
  });
  if (!response.ok) return undefined;
  const body = await response.json() as { signedURL?: unknown };
  if (typeof body.signedURL !== 'string' || !body.signedURL) return undefined;
  return body.signedURL.startsWith('http') ? body.signedURL : new URL(body.signedURL, env.SUPABASE_URL).toString();
}
