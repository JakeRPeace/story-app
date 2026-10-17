type Environment = Partial<Record<
  'SUPABASE_URL' | 'SUPABASE_ANON_KEY' | 'SUPABASE_SERVICE_ROLE_KEY' |
  'MUX_TOKEN_ID' | 'MUX_TOKEN_SECRET' | 'STORY_CLEANUP_CRON_SECRET', string
>>;

type Deletion = {
  id: string;
  story_id: string;
  status: 'pending' | 'bytes_deleted' | 'done' | 'failed';
  media_paths: string[] | null;
  mux_asset_id: string | null;
  mux_upload_id: string | null;
};

type FailureCode = 'storage_5xx' | 'storage_4xx' | 'storage_network' | 'mux_5xx' |
  'mux_4xx' | 'mux_network' | 'database_5xx' | 'database_network' | 'database_invalid';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class CleanupFailure extends Error {
  constructor(readonly code: FailureCode) { super(code); }
}

function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let difference = a.length ^ b.length;
  for (let index = 0, length = Math.max(a.length, b.length); index < length; index += 1) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return difference === 0;
}

/** Only identifiers and short status codes may be logged here. */
export function createStoryCleanupHandler(
  env: Environment,
  fetcher: typeof fetch = fetch,
  logger: (message: string) => void = (message) => console.error(message),
) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('origin');
    const allowedOrigin = 'https://story.peaces.lol';
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      ...(origin === allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-story-cleanup-cron-secret',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
    if (origin && origin !== allowedOrigin) return reply(403, { error: 'Request unavailable' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Request unavailable' });

    const supabaseUrl = env.SUPABASE_URL;
    const anonKey = env.SUPABASE_ANON_KEY;
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) return reply(501, { error: 'Cleanup is not configured' });
    let baseUrl: URL;
    try {
      baseUrl = new URL(supabaseUrl);
      if (!['https:', 'http:'].includes(baseUrl.protocol)) throw new Error();
    } catch {
      return reply(501, { error: 'Cleanup is not configured' });
    }

    let body: unknown;
    try { body = await request.json(); }
    catch { return reply(400, { error: 'Cleanup action required' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { error: 'Cleanup action required' });
    const input = body as Record<string, unknown>;
    const authorization = request.headers.get('authorization') ?? '';

    const serviceHeaders = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    };
    const restUrl = (path: string) => new URL(`/rest/v1/${path}`, baseUrl);
    const rpc = async (name: string, args: object): Promise<unknown> => {
      let response: Response;
      try {
        response = await fetcher(restUrl(`rpc/${name}`), { method: 'POST', headers: serviceHeaders, body: JSON.stringify(args) });
      } catch { throw new CleanupFailure('database_network'); }
      if (!response.ok) throw new CleanupFailure(response.status >= 500 ? 'database_5xx' : 'database_invalid');
      if (response.status === 204) return null;
      try { return await response.json(); }
      catch { return null; }
    };
    const readDeletion = async (id: string): Promise<Deletion> => {
      const url = restUrl('story_deletions');
      url.search = new URLSearchParams({
        select: 'id,story_id,status,media_paths,mux_asset_id,mux_upload_id', id: `eq.${id}`,
      }).toString();
      let response: Response;
      try { response = await fetcher(url, { headers: serviceHeaders }); }
      catch { throw new CleanupFailure('database_network'); }
      if (!response.ok) throw new CleanupFailure(response.status >= 500 ? 'database_5xx' : 'database_invalid');
      let rows: unknown;
      try { rows = await response.json(); }
      catch { throw new CleanupFailure('database_invalid'); }
      if (!Array.isArray(rows) || rows.length !== 1 || !rows[0] || typeof rows[0] !== 'object') {
        throw new CleanupFailure('database_invalid');
      }
      return rows[0] as Deletion;
    };
    const markFailed = async (id: string, code: FailureCode) => {
      try { await rpc('mark_story_deletion_failed', { target_deletion_id: id, code }); }
      catch { /* Queue state stays hidden; the next sweep can retry if the database recovers. */ }
      logger(`[story-cleanup] deletion=${id} code=${code}`);
    };

    const processDeletion = async (deletion: Deletion): Promise<boolean> => {
      if (deletion.status === 'done') return true;
      try {
        if (deletion.status !== 'bytes_deleted') {
          const paths = Array.isArray(deletion.media_paths) ? deletion.media_paths : [];
          if (paths.length > 0) {
            let storageResponse: Response;
            try {
              storageResponse = await fetcher(new URL('/storage/v1/object/story-media', baseUrl), {
                method: 'DELETE', headers: serviceHeaders, body: JSON.stringify({ prefixes: paths }),
              });
            } catch { throw new CleanupFailure('storage_network'); }
            if (!storageResponse.ok && storageResponse.status !== 404) {
              throw new CleanupFailure(storageResponse.status >= 500 ? 'storage_5xx' : 'storage_4xx');
            }
          }

          const tokenId = env.MUX_TOKEN_ID;
          const tokenSecret = env.MUX_TOKEN_SECRET;
          const muxIds = [deletion.mux_asset_id, deletion.mux_upload_id].filter((id): id is string => Boolean(id));
          if (muxIds.length > 0 && (!tokenId || !tokenSecret)) throw new CleanupFailure('mux_4xx');
          const muxHeaders = tokenId && tokenSecret
            ? { Authorization: `Basic ${btoa(`${tokenId}:${tokenSecret}`)}`, 'Content-Type': 'application/json' }
            : undefined;
          const deleteMux = async (url: string, method: 'DELETE' | 'PUT', completedUpload = false) => {
            let response: Response;
            try { response = await fetcher(url, { method, headers: muxHeaders }); }
            catch { throw new CleanupFailure('mux_network'); }
            if (!response.ok && response.status !== 404 && !(completedUpload && response.status === 400)) {
              throw new CleanupFailure(response.status >= 500 ? 'mux_5xx' : 'mux_4xx');
            }
          };
          if (deletion.mux_asset_id) {
            await deleteMux(`https://api.mux.com/video/v1/assets/${encodeURIComponent(deletion.mux_asset_id)}`, 'DELETE');
          }
          if (deletion.mux_upload_id) {
            await deleteMux(
              `https://api.mux.com/video/v1/uploads/${encodeURIComponent(deletion.mux_upload_id)}/cancel`,
              'PUT', Boolean(deletion.mux_asset_id),
            );
          }
          await rpc('mark_story_deletion_bytes_deleted', { target_deletion_id: deletion.id });
        }
        await rpc('finish_story_deletion', { target_deletion_id: deletion.id });
        return true;
      } catch (error) {
        const code = error instanceof CleanupFailure ? error.code : 'database_network';
        await markFailed(deletion.id, code);
        return false;
      }
    };

    if (input.action === 'delete' && Object.keys(input).every((key) => key === 'action' || key === 'storyId')) {
      if (typeof input.storyId !== 'string' || !uuid.test(input.storyId)) return reply(400, { error: 'Story unavailable' });
      if (!anonKey || !authorization.startsWith('Bearer ')) return reply(401, { error: 'Sign-in required' });
      let userResponse: Response;
      try {
        userResponse = await fetcher(new URL('/auth/v1/user', baseUrl), {
          headers: { apikey: anonKey, Authorization: authorization },
        });
      } catch { return reply(401, { error: 'Sign-in required' }); }
      if (!userResponse.ok) return reply(401, { error: 'Sign-in required' });
      let user: unknown;
      try { user = await userResponse.json(); } catch { return reply(401, { error: 'Sign-in required' }); }
      if (!user || typeof user !== 'object' || !uuid.test(String((user as { id?: unknown }).id ?? ''))) {
        return reply(401, { error: 'Sign-in required' });
      }

      let deletionId: unknown;
      try {
        const response = await fetcher(restUrl('rpc/request_story_deletion'), {
          method: 'POST',
          headers: { apikey: anonKey, Authorization: authorization, 'Content-Type': 'application/json' },
          body: JSON.stringify({ target_story_id: input.storyId }),
        });
        if (!response.ok) return reply(response.status === 401 || response.status === 403 ? 403 : 502, { error: response.status === 401 || response.status === 403 ? 'Story unavailable' : 'Could not delete this Story' });
        deletionId = await response.json();
      } catch { return reply(502, { error: 'Could not delete this Story' }); }
      if (typeof deletionId !== 'string' || !uuid.test(deletionId)) return reply(502, { error: 'Could not delete this Story' });
      try {
        const deletion = await readDeletion(deletionId);
        const completed = await processDeletion(deletion);
        return reply(200, { status: completed ? 'deleted' : 'pending' });
      } catch (error) {
        const code = error instanceof CleanupFailure ? error.code : 'database_network';
        await markFailed(deletionId, code);
        return reply(200, { status: 'pending' });
      }
    }

    if (input.action === 'sweep' && Object.keys(input).length === 1) {
      const bearer = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
      const cronSecret = request.headers.get('x-story-cleanup-cron-secret') ?? '';
      const cronAllowed = Boolean(env.STORY_CLEANUP_CRON_SECRET) &&
        constantTimeEqual(cronSecret, env.STORY_CLEANUP_CRON_SECRET!);
      const serviceAllowed = Boolean(serviceKey) && constantTimeEqual(bearer, serviceKey);
      if (!cronAllowed && !serviceAllowed) return reply(401, { error: 'Sweep authorization required' });
      try {
        await rpc('enqueue_expired_story_uploads', {});
        const claimed = await rpc('claim_story_deletions', { batch: 25 });
        if (!Array.isArray(claimed)) throw new CleanupFailure('database_invalid');
        let deleted = 0;
        let pending = 0;
        for (const row of claimed) {
          if (!row || typeof row !== 'object' || !uuid.test(String((row as { id?: unknown }).id ?? ''))) continue;
          const completed = await processDeletion(row as Deletion);
          if (completed) deleted += 1;
          else pending += 1;
        }
        return reply(200, { status: 'swept', deleted, pending });
      } catch (error) {
        const code = error instanceof CleanupFailure ? error.code : 'database_network';
        logger(`[story-cleanup] code=${code}`);
        return reply(502, { error: 'Cleanup is temporarily unavailable' });
      }
    }

    return reply(400, { error: 'Cleanup action required' });
  };
}
