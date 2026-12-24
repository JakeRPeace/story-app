import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

type PreviewEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
};

const tokenPattern = /^[0-9a-f]{64}$/;

/** Public, read-only check for a fragment token. No invitation or child details are returned. */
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
      if (error || !row || (row.delivery_mode !== 'link' && row.delivery_mode !== 'email')) return reply(200, { valid: false });
      return reply(200, { valid: true });
    } catch {
      return reply(200, { valid: false });
    }
  };
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
