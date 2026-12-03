type Environment = Partial<Record<
  'MUX_UPLOAD_ALLOWED_ORIGIN' | 'SUPABASE_URL' | 'SUPABASE_PUBLISHABLE_KEY' | 'SUPABASE_ANON_KEY', string
>>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createMuxUploadStatusHandler(env: Environment, fetcher: typeof fetch = fetch) {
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
    if (origin && origin !== allowedOrigin) return reply(403, { error: 'Upload unavailable' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Upload unavailable' });
    const supabaseUrl = env.SUPABASE_URL;
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
    if (!supabaseUrl || !publicKey) return reply(501, { error: 'Upload status is unavailable' });
    const authorization = request.headers.get('authorization') ?? '';
    if (!authorization.startsWith('Bearer ')) return reply(401, { error: 'Sign-in required' });
    let body: unknown;
    try { body = await request.json(); } catch { return reply(400, { error: 'Upload unavailable' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || !uuid.test(String((body as { storyId?: unknown }).storyId ?? ''))) {
      return reply(400, { error: 'Upload unavailable' });
    }
    const storyId = (body as { storyId: string }).storyId;
    const authHeaders = { apikey: publicKey, Authorization: authorization };
    try {
      const userResponse = await fetcher(new URL('/auth/v1/user', supabaseUrl), { headers: authHeaders });
      if (!userResponse.ok) return reply(401, { error: 'Sign-in required' });
      const user = await userResponse.json();
      if (!uuid.test(user?.id ?? '')) return reply(401, { error: 'Sign-in required' });
      const reservationUrl = new URL('/rest/v1/story_uploads', supabaseUrl);
      reservationUrl.search = new URLSearchParams({
        select: 'id,reader_id,mux_status',
        id: `eq.${storyId}`,
        reader_id: `eq.${user.id}`,
      }).toString();
      const reservationResponse = await fetcher(reservationUrl, { headers: authHeaders });
      if (!reservationResponse.ok) return reply(502, { error: 'Upload status is unavailable' });
      const reservations = await reservationResponse.json();
      if (!Array.isArray(reservations) || reservations.length !== 1 ||
        reservations[0]?.id !== storyId || reservations[0]?.reader_id !== user.id ||
        !['waiting', 'processing', 'ready', 'errored'].includes(reservations[0]?.mux_status)) {
        return reply(404, { error: 'Upload unavailable' });
      }
      // For a multi-segment upload (migration 0020) mux_status is the aggregate kept by the
      // finalize/fail functions: 'ready' only once the Story is published (all segments
      // ready), 'errored' as soon as any segment fails or the duration sum is over the cap,
      // 'processing' while some but not all segments are ready, otherwise 'waiting'.
      const status = reservations[0].mux_status as 'waiting' | 'processing' | 'ready' | 'errored';
      if (status !== 'ready') return reply(200, { status });

      const linksUrl = new URL('/rest/v1/story_bookshelves', supabaseUrl);
      linksUrl.search = new URLSearchParams({
        select: 'bookshelf_id', story_id: `eq.${storyId}`, removed_at: 'is.null',
      }).toString();
      const linksResponse = await fetcher(linksUrl, { headers: authHeaders });
      if (!linksResponse.ok) return reply(502, { error: 'Upload status is unavailable' });
      const links = await linksResponse.json();
      if (!Array.isArray(links)) return reply(502, { error: 'Upload status is unavailable' });
      const linkedBookshelfIds = [...new Set(links.map((row) => row?.bookshelf_id)
        .filter((id): id is string => typeof id === 'string' && uuid.test(id)))];
      // Do not tell the caller to discard the only local copy if the Story is
      // inaccessible because its last link was removed during processing.
      if (!linkedBookshelfIds.length) return reply(409, { error: 'Upload unavailable' });
      return reply(200, { status, storyId, linkedBookshelfIds });
    } catch {
      return reply(502, { error: 'Upload status is unavailable' });
    }
  };
}
