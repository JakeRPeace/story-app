type Environment = Partial<Record<
  'MUX_UPLOAD_ALLOWED_ORIGIN' | 'SUPABASE_URL' | 'SUPABASE_PUBLISHABLE_KEY' | 'SUPABASE_ANON_KEY' |
  'SUPABASE_SERVICE_ROLE_KEY' | 'MUX_SIGNING_KEY_ID' | 'MUX_SIGNING_PRIVATE_KEY', string
>>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAYBACK_TTL_SECONDS = 45 * 60;

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

function derLength(length: number): Uint8Array {
  if (length < 128) return new Uint8Array([length]);
  const bytes: number[] = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining >>>= 8;
  }
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function derElement(tag: number, value: Uint8Array): Uint8Array {
  return concatBytes(new Uint8Array([tag]), derLength(value.length), value);
}

function decodePrivateKey(configuredValue: string): Uint8Array {
  let decodedText = configuredValue.trim();
  if (!decodedText.includes('-----BEGIN')) {
    decodedText = new TextDecoder().decode(Uint8Array.from(atob(decodedText), (char) => char.charCodeAt(0)));
  }
  const match = decodedText.match(/-----BEGIN (PRIVATE KEY|RSA PRIVATE KEY)-----([\s\S]*?)-----END \1-----/);
  if (!match) throw new Error('Signing key is unavailable');
  const keyBytes = Uint8Array.from(atob(match[2].replace(/\s/g, '')), (char) => char.charCodeAt(0));
  if (match[1] === 'PRIVATE KEY') return keyBytes;

  // WebCrypto imports PKCS#8. Mux signing-key PEMs are also exposed as PKCS#1
  // RSA PRIVATE KEY blocks, so wrap that block in a PKCS#8 PrivateKeyInfo.
  const algorithm = new Uint8Array([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ]);
  const version = new Uint8Array([0x02, 0x01, 0x00]);
  return derElement(0x30, concatBytes(version, algorithm, derElement(0x04, keyBytes)));
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function signPlaybackToken(playbackId: string, keyId: string, privateKey: string, now: number): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = Math.floor(now / 1000) + PLAYBACK_TTL_SECONDS;
  const header = base64Url(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const payload = base64Url(new TextEncoder().encode(JSON.stringify({
    sub: playbackId,
    aud: 'v',
    exp: expiresAt,
    kid: keyId,
  })));
  const signingInput = header + '.' + payload;
  const key = await crypto.subtle.importKey(
    'pkcs8', arrayBuffer(decodePrivateKey(privateKey)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'],
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(signingInput),
  ));
  return { token: signingInput + '.' + base64Url(signature), expiresAt: expiresAt * 1000 };
}

/** Issues signed HLS URLs only after the caller can read the Story under RLS. */
export function createMuxPlaybackTokenHandler(
  env: Environment,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('origin');
    const allowedOrigin = env.MUX_UPLOAD_ALLOWED_ORIGIN || 'https://story.peaces.lol';
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      ...(origin === allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
    if (origin && origin !== allowedOrigin) return reply(403, { error: 'Story unavailable' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Story unavailable' });
    const supabaseUrl = env.SUPABASE_URL;
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
    const signingKeyId = env.MUX_SIGNING_KEY_ID;
    const signingPrivateKey = env.MUX_SIGNING_PRIVATE_KEY;
    if (!supabaseUrl || !publicKey || !serviceKey || !signingKeyId || !signingPrivateKey) {
      return reply(501, { error: 'Playback is unavailable' });
    }
    const authorization = request.headers.get('authorization') ?? '';
    if (!authorization.startsWith('Bearer ')) return reply(401, { error: 'Sign-in required' });
    let body: unknown;
    try { body = await request.json(); } catch { return reply(400, { error: 'Story unavailable' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 ||
      !uuid.test(String((body as { storyId?: unknown }).storyId ?? ''))) return reply(400, { error: 'Story unavailable' });
    const storyId = (body as { storyId: string }).storyId;
    const authHeaders = { apikey: publicKey, Authorization: authorization };
    const serviceHeaders = { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey };
    try {
      const userResponse = await fetcher(new URL('/auth/v1/user', supabaseUrl), { headers: authHeaders });
      if (!userResponse.ok) return reply(401, { error: 'Sign-in required' });
      const user = await userResponse.json();
      if (!uuid.test(user?.id ?? '')) return reply(401, { error: 'Sign-in required' });

      const storyUrl = new URL('/rest/v1/stories', supabaseUrl);
      storyUrl.search = new URLSearchParams({ select: 'id,media_provider', id: `eq.${storyId}`, limit: '1' }).toString();
      const storyResponse = await fetcher(storyUrl, { headers: authHeaders });
      if (!storyResponse.ok) return reply(404, { error: 'Story unavailable' });
      const stories = await storyResponse.json();
      if (!Array.isArray(stories) || stories.length !== 1 || stories[0]?.id !== storyId ||
        stories[0]?.media_provider !== 'mux') return reply(404, { error: 'Story unavailable' });

      const recordingUrl = new URL('/rest/v1/recordings', supabaseUrl);
      recordingUrl.search = new URLSearchParams({
        select: 'mux_playback_id', story_id: `eq.${storyId}`, limit: '1',
      }).toString();
      const recordingResponse = await fetcher(recordingUrl, { headers: serviceHeaders });
      if (!recordingResponse.ok) return reply(502, { error: 'Playback is unavailable' });
      const recordings = await recordingResponse.json();
      if (!Array.isArray(recordings)) return reply(502, { error: 'Playback is unavailable' });

      // The authorization above ran once; every asset below belongs to this Story.
      const issuedAt = now();
      if (recordings.length === 0) {
        // No single-asset row: a multi-segment Story (migration 0020). Segments are returned
        // in play order; each gets its own token with the same TTL and claims.
        const segmentsUrl = new URL('/rest/v1/story_mux_segments', supabaseUrl);
        segmentsUrl.search = new URLSearchParams({
          select: 'segment_index,mux_playback_id', story_id: `eq.${storyId}`, status: 'eq.ready',
          order: 'segment_index.asc',
        }).toString();
        const segmentsResponse = await fetcher(segmentsUrl, { headers: serviceHeaders });
        if (!segmentsResponse.ok) return reply(502, { error: 'Playback is unavailable' });
        const segments = await segmentsResponse.json();
        if (!Array.isArray(segments) || segments.length < 1 || segments.length > 20 ||
          segments.some((segment, index) => segment?.segment_index !== index ||
            typeof segment.mux_playback_id !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/.test(segment.mux_playback_id))) {
          return reply(404, { error: 'Story unavailable' });
        }
        const sources: string[] = [];
        let expiresAt = 0;
        for (const segment of segments as Array<{ mux_playback_id: string }>) {
          const signed = await signPlaybackToken(segment.mux_playback_id, signingKeyId, signingPrivateKey, issuedAt);
          sources.push(`https://stream.mux.com/${segment.mux_playback_id}.m3u8?token=${signed.token}`);
          expiresAt = signed.expiresAt;
        }
        // A one-segment Story keeps the single `source` field.
        return reply(200, sources.length === 1 ? { source: sources[0], expiresAt } : { sources, expiresAt });
      }
      const playbackId = recordings.length === 1 ? recordings[0]?.mux_playback_id : undefined;
      if (typeof playbackId !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/.test(playbackId)) {
        return reply(404, { error: 'Story unavailable' });
      }

      const signed = await signPlaybackToken(playbackId, signingKeyId, signingPrivateKey, issuedAt);
      const source = `https://stream.mux.com/${playbackId}.m3u8?token=${signed.token}`;
      return reply(200, { source, expiresAt: signed.expiresAt });
    } catch {
      return reply(502, { error: 'Playback is unavailable' });
    }
  };
}
