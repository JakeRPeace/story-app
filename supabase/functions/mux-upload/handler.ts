type Environment = Partial<Record<
  'MUX_UPLOAD_ALLOWED_ORIGIN' | 'MUX_UPLOAD_ENABLED' | 'MUX_TOKEN_ID' |
  'MUX_TOKEN_SECRET' | 'MUX_SIGNING_KEY_ID' | 'MUX_SIGNING_PRIVATE_KEY' |
  'SUPABASE_URL' | 'SUPABASE_PUBLISHABLE_KEY' | 'SUPABASE_ANON_KEY', string
>>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Server stub: never log requests, upstream responses, URLs, or credentials. */
export function createMuxUploadHandler(env: Environment, fetcher: typeof fetch = fetch) {
  return async (request: Request): Promise<Response> => {
    const allowedOrigin = env.MUX_UPLOAD_ALLOWED_ORIGIN || 'https://story.peaces.lol';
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
    if (origin && origin !== allowedOrigin) return reply(403, { error: 'Origin unavailable' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Method unavailable' });

    const tokenId = env.MUX_TOKEN_ID;
    const tokenSecret = env.MUX_TOKEN_SECRET;
    const signingKeyId = env.MUX_SIGNING_KEY_ID;
    const signingPrivateKey = env.MUX_SIGNING_PRIVATE_KEY;
    if (env.MUX_UPLOAD_ENABLED !== 'on' || !tokenId || !tokenSecret || !signingKeyId || !signingPrivateKey) {
      return reply(501, { error: 'Mux upload is not configured' });
    }
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) return reply(401, { error: 'Sign-in required' });
    const supabaseUrl = env.SUPABASE_URL;
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
    if (!supabaseUrl || !publicKey) return reply(501, { error: 'Upload authorization is not configured' });

    let body;
    try { body = await request.json(); }
    catch { return reply(400, { error: 'Upload identifiers required' }); }
    try {
      if (!uuid.test(body?.bookshelfId) || !uuid.test(body?.storyId) ||
        Object.keys(body).some((key) => key !== 'bookshelfId' && key !== 'storyId')) {
        return reply(400, { error: 'Upload identifiers required' });
      }
      const authHeaders = { apikey: publicKey, Authorization: authorization };
      const userResponse = await fetcher(`${supabaseUrl}/auth/v1/user`, { headers: authHeaders });
      if (!userResponse.ok) return reply(401, { error: 'Sign-in required' });
      const user = await userResponse.json();
      if (!uuid.test(user?.id)) return reply(401, { error: 'Sign-in required' });
      // Use the caller's JWT and public key: the reservation RLS checks current
      // Reader membership/ownership, including removal after a previous upload.
      const reservationUrl = new URL(`${supabaseUrl}/rest/v1/story_uploads`);
      reservationUrl.search = new URLSearchParams({
        select: 'id,reader_id', id: `eq.${body.storyId}`, bookshelf_id: `eq.${body.bookshelfId}`,
      }).toString();
      const access = await fetcher(reservationUrl, { headers: authHeaders });
      if (!access.ok) return reply(403, { error: 'Upload unavailable' });
      const reservations = await access.json();
      if (!Array.isArray(reservations) || reservations.length !== 1 ||
        reservations[0].id !== body.storyId || reservations[0].reader_id !== user.id) {
        return reply(403, { error: 'Upload unavailable' });
      }

      const response = await fetcher('https://api.mux.com/video/v1/uploads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Basic ${btoa(`${tokenId}:${tokenSecret}`)}` },
        body: JSON.stringify({
          timeout: 604800,
          cors_origin: allowedOrigin,
          new_asset_settings: { playback_policies: ['signed'], video_quality: 'basic', passthrough: body.storyId },
        }),
      });
      if (!response.ok) return reply(502, { error: 'Mux upload is unavailable' });
      const result = await response.json();
      if (typeof result.data?.id !== 'string' || typeof result.data?.url !== 'string' ||
        new URL(result.data.url).protocol !== 'https:') {
        return reply(502, { error: 'Mux upload is unavailable' });
      }
      // This is an expiring upload URL, never a public playback URL. Signing
      // keys are deliberately not returned; playback-token issuance is deferred.
      return reply(201, { uploadId: result.data.id, url: result.data.url });
    } catch {
      return reply(502, { error: 'Mux upload is unavailable' });
    }
  };
}
