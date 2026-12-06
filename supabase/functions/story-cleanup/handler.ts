type Environment = Partial<Record<
  'SUPABASE_URL' | 'SUPABASE_ANON_KEY' | 'SUPABASE_SERVICE_ROLE_KEY' |
  'SUPABASE_PUBLISHABLE_KEY' | 'MUX_TOKEN_ID' | 'MUX_TOKEN_SECRET' | 'STORY_CLEANUP_CRON_SECRET' |
  'STORY_CLEANUP_ALLOWED_ORIGIN' | 'MUX_UPLOAD_ALLOWED_ORIGIN', string
>>;

type Deletion = {
  id: string;
  story_id: string;
  bookshelf_id: string | null;
  media_bookshelf_ids: string[] | null;
  status: 'pending' | 'bytes_deleted' | 'done' | 'failed' | 'abandoned';
  reason: string;
  media_paths: string[] | null;
  mux_asset_id: string | null;
  mux_upload_id: string | null;
  mux_search_page: number | null;
  requested_at: string;
  claimed_at: string | null;
  lease_until: string | null;
};
type FailureCode = 'storage_5xx' | 'storage_4xx' | 'storage_network' | 'media_shelf_unresolved' |
  'mux_5xx' | 'mux_4xx' | 'mux_network' | 'mux_not_configured' | 'mux_search_continuing' |
  'database_5xx' | 'database_network' | 'database_invalid';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORAGE_PAGE_SIZE = 100;
const STORAGE_DELETE_BATCH_SIZE = 100;
const MUX_PAGE_SIZE = 100;
const MAX_MUX_ASSET_PAGES = 10;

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

function storagePath(prefix: string, name: string): string {
  return name.startsWith(prefix) ? name : prefix + name;
}

/** Only identifiers and short status codes may be logged here. */
export function createStoryCleanupHandler(
  env: Environment,
  fetcher: typeof fetch = fetch,
  logger: (message: string) => void = (message) => console.error(message),
) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('origin');
    const allowedOrigin = env.STORY_CLEANUP_ALLOWED_ORIGIN || env.MUX_UPLOAD_ALLOWED_ORIGIN || 'https://story.peaces.lol';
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
    const anonKey = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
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
      Authorization: 'Bearer ' + serviceKey,
      'Content-Type': 'application/json',
    };
    const restUrl = (path: string) => new URL('/rest/v1/' + path, baseUrl);

    const rpc = async (name: string, args: object): Promise<unknown> => {
      let response: Response;
      try {
        response = await fetcher(restUrl('rpc/' + name), {
          method: 'POST', headers: serviceHeaders, body: JSON.stringify(args),
        });
      } catch { throw new CleanupFailure('database_network'); }
      if (!response.ok) throw new CleanupFailure(response.status >= 500 ? 'database_5xx' : 'database_invalid');
      if (response.status === 204) return null;
      try { return await response.json(); }
      catch { return null; }
    };
    const readDeletion = async (id: string): Promise<Deletion> => {
      const url = restUrl('story_deletions');
      url.search = new URLSearchParams({
        select: 'id,story_id,bookshelf_id,media_bookshelf_ids,status,reason,media_paths,mux_asset_id,mux_upload_id,mux_search_page,requested_at,claimed_at,lease_until',
        id: 'eq.' + id,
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
    const readLiveUpload = async (storyId: string): Promise<{
      bookshelf_id: string | null;
      mux_upload_id: string | null;
      mux_asset_id: string | null;
      /** Null for a single-asset reservation (and for rows from before migration 0020). */
      mux_segment_count: number | null;
    } | null> => {
      const url = restUrl('story_uploads');
      url.search = new URLSearchParams({
        select: 'bookshelf_id,mux_upload_id,mux_asset_id,mux_segment_count', id: 'eq.' + storyId, limit: '1',
      }).toString();
      let response: Response;
      try { response = await fetcher(url, { headers: serviceHeaders }); }
      catch { throw new CleanupFailure('database_network'); }
      if (!response.ok) throw new CleanupFailure(response.status >= 500 ? 'database_5xx' : 'database_invalid');
      let rows: unknown;
      try { rows = await response.json(); }
      catch { throw new CleanupFailure('database_invalid'); }
      if (!Array.isArray(rows) || rows.length > 1) throw new CleanupFailure('database_invalid');
      if (rows.length === 0) return null;
      const row = rows[0];
      if (!row || typeof row !== 'object') throw new CleanupFailure('database_invalid');
      const bookshelfId = (row as { bookshelf_id?: unknown }).bookshelf_id;
      const uploadId = (row as { mux_upload_id?: unknown }).mux_upload_id;
      const assetId = (row as { mux_asset_id?: unknown }).mux_asset_id;
      const segmentCount = (row as { mux_segment_count?: unknown }).mux_segment_count ?? null;
      if (!(bookshelfId === null || typeof bookshelfId === 'string') ||
        !(uploadId === null || typeof uploadId === 'string') || !(assetId === null || typeof assetId === 'string') ||
        !(segmentCount === null || (Number.isInteger(segmentCount) && (segmentCount as number) >= 1 && (segmentCount as number) <= 20))) {
        throw new CleanupFailure('database_invalid');
      }
      return {
        bookshelf_id: typeof bookshelfId === 'string' && uuid.test(bookshelfId) ? bookshelfId : null,
        mux_upload_id: uploadId,
        mux_asset_id: assetId,
        mux_segment_count: segmentCount as number | null,
      };
    };
    /** Every Mux upload and asset recorded for a multi-segment reservation (migration 0020). */
    const readSegments = async (storyId: string): Promise<Array<{ mux_upload_id: string; mux_asset_id: string | null }>> => {
      const url = restUrl('story_mux_segments');
      url.search = new URLSearchParams({
        select: 'mux_upload_id,mux_asset_id', story_id: 'eq.' + storyId, order: 'segment_index.asc', limit: '20',
      }).toString();
      let response: Response;
      try { response = await fetcher(url, { headers: serviceHeaders }); }
      catch { throw new CleanupFailure('database_network'); }
      if (!response.ok) throw new CleanupFailure(response.status >= 500 ? 'database_5xx' : 'database_invalid');
      let rows: unknown;
      try { rows = await response.json(); }
      catch { throw new CleanupFailure('database_invalid'); }
      if (!Array.isArray(rows) || rows.length > 20) throw new CleanupFailure('database_invalid');
      return rows.map((row) => {
        const uploadId = (row as { mux_upload_id?: unknown } | null)?.mux_upload_id;
        const assetId = (row as { mux_asset_id?: unknown } | null)?.mux_asset_id ?? null;
        if (typeof uploadId !== 'string' || uploadId.length === 0 ||
          !(assetId === null || (typeof assetId === 'string' && assetId.length > 0))) {
          throw new CleanupFailure('database_invalid');
        }
        return { mux_upload_id: uploadId, mux_asset_id: assetId };
      });
    };
    const markFailed = async (id: string, code: FailureCode): Promise<boolean> => {
      let abandoned = false;
      try { abandoned = (await rpc('mark_story_deletion_failed', { target_deletion_id: id, code })) === true; }
      catch { /* The lease expires and the next sweep can reclaim the hidden queue row. */ }
      logger('[story-cleanup] deletion=' + id + ' code=' + code);
      if (abandoned) logger('[story-cleanup] abandoned deletion=' + id);
      return abandoned;
    };
    const abandonExhausted = async (): Promise<number> => {
      const rows = await rpc('abandon_exhausted_story_deletions', {});
      if (!Array.isArray(rows) || rows.some((id) => typeof id !== 'string' || !uuid.test(id))) {
        throw new CleanupFailure('database_invalid');
      }
      for (const id of rows) logger('[story-cleanup] abandoned deletion=' + id);
      return rows.length;
    };

    const listStoragePaths = async (prefix: string): Promise<string[]> => {
      const paths = new Set<string>();
      for (let offset = 0; ; offset += STORAGE_PAGE_SIZE) {
        let response: Response;
        try {
          response = await fetcher(new URL('/storage/v1/object/list/story-media', baseUrl), {
            method: 'POST',
            headers: serviceHeaders,
            body: JSON.stringify({
              prefix,
              limit: STORAGE_PAGE_SIZE,
              offset,
              sortBy: { column: 'name', order: 'asc' },
            }),
          });
        } catch { throw new CleanupFailure('storage_network'); }
        if (!response.ok) throw new CleanupFailure(response.status >= 500 ? 'storage_5xx' : 'storage_4xx');
        let rows: unknown;
        try { rows = await response.json(); }
        catch { throw new CleanupFailure('storage_4xx'); }
        if (!Array.isArray(rows)) throw new CleanupFailure('storage_4xx');
        for (const row of rows) {
          if (!row || typeof row !== 'object' || typeof (row as { name?: unknown }).name !== 'string') {
            throw new CleanupFailure('storage_4xx');
          }
          if ((row as { id?: unknown }).id === null && (row as { metadata?: unknown }).metadata == null) continue;
          const path = storagePath(prefix, (row as { name: string }).name);
          if (path.startsWith(prefix)) paths.add(path);
        }
        if (rows.length < STORAGE_PAGE_SIZE) break;
      }
      return [...paths];
    };
    const deleteStoragePaths = async (paths: string[]): Promise<void> => {
      for (let index = 0; index < paths.length; index += STORAGE_DELETE_BATCH_SIZE) {
        let response: Response;
        try {
          response = await fetcher(new URL('/storage/v1/object/story-media', baseUrl), {
            method: 'DELETE',
            headers: serviceHeaders,
            body: JSON.stringify({ prefixes: paths.slice(index, index + STORAGE_DELETE_BATCH_SIZE) }),
          });
        } catch { throw new CleanupFailure('storage_network'); }
        if (!response.ok && response.status !== 404) {
          throw new CleanupFailure(response.status >= 500 ? 'storage_5xx' : 'storage_4xx');
        }
      }
    };

    const childPhotoPath = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$/;
    const deleteChildPhotoPaths = async (paths: string[]): Promise<void> => {
      const unique = [...new Set(paths.filter((path) => childPhotoPath.test(path)))];
      for (let index = 0; index < unique.length; index += STORAGE_DELETE_BATCH_SIZE) {
        let response: Response;
        try {
          response = await fetcher(new URL('/storage/v1/object/child-photos', baseUrl), {
            method: 'DELETE',
            headers: serviceHeaders,
            body: JSON.stringify({ prefixes: unique.slice(index, index + STORAGE_DELETE_BATCH_SIZE) }),
          });
        } catch { throw new CleanupFailure('storage_network'); }
        if (!response.ok && response.status !== 404) {
          throw new CleanupFailure(response.status >= 500 ? 'storage_5xx' : 'storage_4xx');
        }
      }
    };
    const listChildPhotoPrefix = async (prefix: string): Promise<string[]> => {
      const paths: string[] = [];
      for (let offset = 0; ; offset += STORAGE_PAGE_SIZE) {
        let response: Response;
        try {
          response = await fetcher(new URL('/storage/v1/object/list/child-photos', baseUrl), {
            method: 'POST',
            headers: serviceHeaders,
            body: JSON.stringify({
              prefix,
              limit: STORAGE_PAGE_SIZE,
              offset,
              sortBy: { column: 'name', order: 'asc' },
            }),
          });
        } catch { throw new CleanupFailure('storage_network'); }
        if (!response.ok) throw new CleanupFailure(response.status >= 500 ? 'storage_5xx' : 'storage_4xx');
        let rows: unknown;
        try { rows = await response.json(); }
        catch { throw new CleanupFailure('storage_4xx'); }
        if (!Array.isArray(rows)) throw new CleanupFailure('storage_4xx');
        for (const row of rows) {
          const name = (row as { name?: unknown } | null)?.name;
          if (typeof name !== 'string') continue;
          const path = name.startsWith(prefix) ? name : prefix + name;
          if (childPhotoPath.test(path)) paths.push(path);
        }
        if (rows.length < STORAGE_PAGE_SIZE) break;
      }
      return paths;
    };
    const sweepChildPhotos = async (): Promise<void> => {
      const claimed = await rpc('claim_child_photo_deletions', { batch: 25 });
      if (Array.isArray(claimed)) {
        for (const row of claimed) {
          const id = (row as { id?: unknown } | null)?.id;
          if (typeof id !== 'string' || !uuid.test(id)) continue;
          try {
            const bookshelfId = (row as { bookshelf_id?: unknown }).bookshelf_id;
            const childId = (row as { child_id?: unknown }).child_id;
            const photoPath = (row as { photo_path?: unknown }).photo_path;
            const reason = (row as { reason?: unknown }).reason;
            const paths = typeof photoPath === 'string' && childPhotoPath.test(photoPath) ? [photoPath] : [];
            if (reason === 'child_deleted' && typeof bookshelfId === 'string' && typeof childId === 'string' &&
              uuid.test(bookshelfId) && uuid.test(childId)) {
              paths.push(...await listChildPhotoPrefix(bookshelfId + '/' + childId + '/'));
            }
            await deleteChildPhotoPaths(paths);
            await rpc('mark_child_photo_deletion_done', { target_deletion_id: id });
          } catch (error) {
            const code = error instanceof CleanupFailure ? error.code : 'storage_network';
            await rpc('mark_child_photo_deletion_failed', { target_deletion_id: id, code });
            logger('[story-cleanup] child_photo deletion=' + id + ' code=' + code);
          }
        }
      }
      await rpc('purge_child_photo_deletions', { older_than: '720 hours' });
    };

    const processDeletion = async (deletion: Deletion): Promise<{ completed: boolean; abandoned: boolean }> => {
      if (deletion.status === 'done') return { completed: true, abandoned: false };
      if (deletion.status === 'abandoned') return { completed: false, abandoned: true };
      try {
        if ((deletion.reason === 'story_deleted' || deletion.reason === 'last_link_removed') &&
            Date.parse(deletion.requested_at) + 30 * 24 * 60 * 60 * 1000 > Date.now()) {
          await rpc('requeue_story_deletion', { target_deletion_id: deletion.id });
          logger('[story-cleanup] deferred deletion=' + deletion.id);
          return { completed: false, abandoned: false };
        }
        if (deletion.status !== 'bytes_deleted') {
          // The tombstone's bookshelf_id is the link that was removed, not
          // necessarily the shelf that owns the uploaded media.
          const liveUpload = await readLiveUpload(deletion.story_id);
          const muxSearchPage = deletion.mux_search_page ?? null;
          if (muxSearchPage !== null && (!Number.isSafeInteger(muxSearchPage) || muxSearchPage === 0)) {
            throw new CleanupFailure('database_invalid');
          }
          // A multi-segment reservation keeps one upload and asset per segment; all of them
          // are listed here so a Story deletion or an expired upload removes every asset.
          const segments = liveUpload && liveUpload.mux_segment_count !== null
            ? await readSegments(deletion.story_id) : [];
          const hasMuxIds = [
            deletion.mux_asset_id,
            deletion.mux_upload_id,
            liveUpload?.mux_asset_id,
            liveUpload?.mux_upload_id,
            ...segments.flatMap((segment) => [segment.mux_asset_id, segment.mux_upload_id]),
          ].some((id) => typeof id === 'string' && id.length > 0);
          const muxConfigured = typeof env.MUX_TOKEN_ID === 'string' && env.MUX_TOKEN_ID.length > 0 &&
            typeof env.MUX_TOKEN_SECRET === 'string' && env.MUX_TOKEN_SECRET.length > 0;
          const snapshotPaths = Array.isArray(deletion.media_paths) ? deletion.media_paths : [];
          const mediaShelfIds = new Set<string>();
          if (Array.isArray(deletion.media_bookshelf_ids)) {
            for (const bookshelfId of deletion.media_bookshelf_ids) {
              if (typeof bookshelfId === 'string' && uuid.test(bookshelfId)) mediaShelfIds.add(bookshelfId);
            }
          } else if (deletion.media_bookshelf_ids !== null && deletion.media_bookshelf_ids !== undefined) {
            throw new CleanupFailure('database_invalid');
          }
          for (const path of snapshotPaths) {
            if (typeof path !== 'string' || path.length === 0) continue;
            const bookshelfId = path.split('/', 1)[0];
            if (uuid.test(bookshelfId)) mediaShelfIds.add(bookshelfId);
          }
          if (liveUpload?.bookshelf_id) mediaShelfIds.add(liveUpload.bookshelf_id);
          const hasSnapshotPaths = snapshotPaths.some((path) => typeof path === 'string' && path.length > 0);
          if (mediaShelfIds.size === 0 && (hasSnapshotPaths || liveUpload !== null)) {
            throw new CleanupFailure('media_shelf_unresolved');
          }
          const prefixes = [...mediaShelfIds].sort().map((bookshelfId) => bookshelfId + '/' + deletion.story_id + '/');
          const listedPaths: string[] = [];
          // A row is not complete unless every known media shelf listed
          // successfully. Any provider failure exits before bytes_deleted.
          for (const prefix of prefixes) listedPaths.push(...await listStoragePaths(prefix));
          const candidatePaths = [...new Set([...snapshotPaths, ...listedPaths].filter((path): path is string =>
            typeof path === 'string' && path.length > 0 && prefixes.some((prefix) => path.startsWith(prefix))))];
          const sharedResult = await rpc('shared_story_media_paths', {
            target_story_id: deletion.story_id,
            candidate_paths: candidatePaths,
          });
          if (!Array.isArray(sharedResult) || sharedResult.some((path) => typeof path !== 'string')) {
            throw new CleanupFailure('database_invalid');
          }
          const shared = new Set(sharedResult as string[]);
          await deleteStoragePaths(candidatePaths.filter((path) => !shared.has(path)));

          // Storage bytes are ours even when the Mux credentials needed to
          // finish a known Mux deletion are unavailable.
          if (!muxConfigured && (hasMuxIds || muxSearchPage !== null)) {
            throw new CleanupFailure('mux_not_configured');
          }

          if (muxConfigured) {
            const tokenId = env.MUX_TOKEN_ID!;
            const tokenSecret = env.MUX_TOKEN_SECRET!;
            const muxHeaders = {
              Authorization: 'Basic ' + btoa(tokenId + ':' + tokenSecret),
              'Content-Type': 'application/json',
            };
            const muxRequest = async (url: string, method: 'GET' | 'DELETE' | 'PUT') => {
              let response: Response;
              try { response = await fetcher(url, { method, headers: muxHeaders }); }
              catch { throw new CleanupFailure('mux_network'); }
              if (!response.ok && response.status !== 404 &&
                !(method === 'PUT' && (response.status === 400 || response.status === 409))) {
                throw new CleanupFailure(response.status >= 500 ? 'mux_5xx' : 'mux_4xx');
              }
              return response;
            };

            const resolvedAssetIds = new Set<string>();
            if (typeof deletion.mux_asset_id === 'string' && deletion.mux_asset_id.length > 0) {
              resolvedAssetIds.add(deletion.mux_asset_id);
            }
            if (liveUpload?.mux_asset_id) resolvedAssetIds.add(liveUpload.mux_asset_id);
            for (const segment of segments) {
              if (segment.mux_asset_id) resolvedAssetIds.add(segment.mux_asset_id);
            }

            const uploadIds = new Set<string>();
            if (liveUpload?.mux_upload_id) uploadIds.add(liveUpload.mux_upload_id);
            if (deletion.mux_upload_id) uploadIds.add(deletion.mux_upload_id);
            for (const segment of segments) uploadIds.add(segment.mux_upload_id);
            for (const uploadId of uploadIds) {
              const uploadUrl = 'https://api.mux.com/video/v1/uploads/' + encodeURIComponent(uploadId);
              const readUpload = async (): Promise<{ assetId: string | null; status: string | null } | null> => {
                const uploadResponse = await muxRequest(uploadUrl, 'GET');
                if (uploadResponse.status === 404) return null;
                let uploadBody: unknown;
                try { uploadBody = await uploadResponse.json(); }
                catch { throw new CleanupFailure('mux_4xx'); }
                const data = uploadBody && typeof uploadBody === 'object'
                  ? (uploadBody as { data?: unknown }).data : undefined;
                if (!data || typeof data !== 'object') throw new CleanupFailure('mux_4xx');
                const assetId = (data as { asset_id?: unknown }).asset_id;
                const status = (data as { status?: unknown }).status;
                if (assetId != null && (typeof assetId !== 'string' || assetId.length === 0)) {
                  throw new CleanupFailure('mux_4xx');
                }
                if (status != null && typeof status !== 'string') throw new CleanupFailure('mux_4xx');
                return {
                  assetId: typeof assetId === 'string' ? assetId : null,
                  status: typeof status === 'string' ? status : null,
                };
              };
              const upload = await readUpload();
              if (!upload) continue;
              if (upload.assetId) resolvedAssetIds.add(upload.assetId);
              if (upload.status === 'waiting') {
                await muxRequest(uploadUrl + '/cancel', 'PUT');
                // Asset creation can win the cancellation race. Re-read the
                // upload and remove any asset that appeared during the PUT.
                const cancelledUpload = await readUpload();
                if (cancelledUpload?.assetId) resolvedAssetIds.add(cancelledUpload.assetId);
              }
            }

            // Passthrough is needed for legacy or incomplete rows whose Mux assets
            // were never recorded on the tombstone or live upload.
            for (const assetId of resolvedAssetIds) {
              await muxRequest('https://api.mux.com/video/v1/assets/' + encodeURIComponent(assetId), 'DELETE');
            }

            const persistSearchPage = async (nextPage: number): Promise<never> => {
              await rpc('set_story_deletion_mux_search_page', {
                target_deletion_id: deletion.id,
                target_page: nextPage,
              });
              logger('[story-cleanup] mux_search_continuing deletion=' + deletion.id +
                ' story=' + deletion.story_id + ' page=' + nextPage);
              throw new CleanupFailure('mux_search_continuing');
            };

            // Positive pages are the first pass; negative pages are a
            // verification pass from page 1. Deleting matches can shift the
            // newest-first page boundaries, so verification must restart
            // whenever it finds and removes another match.
            let verifying = muxSearchPage !== null && muxSearchPage < 0;
            let page = muxSearchPage === null ? 1 : Math.abs(muxSearchPage);
            let remainingPages = MAX_MUX_ASSET_PAGES;
            let verificationComplete = false;
            while (remainingPages > 0) {
              let passComplete = false;
              let foundInVerification = false;
              const fallbackAssetIds = new Set<string>();
              while (remainingPages > 0) {
                const assetsUrl = new URL('https://api.mux.com/video/v1/assets');
                assetsUrl.search = new URLSearchParams({
                  limit: String(MUX_PAGE_SIZE),
                  page: String(page),
                }).toString();
                const assetsResponse = await muxRequest(assetsUrl.toString(), 'GET');
                remainingPages -= 1;
                if (assetsResponse.status === 404) {
                  passComplete = true;
                  break;
                }
                let assetsBody: unknown;
                try { assetsBody = await assetsResponse.json(); }
                catch { throw new CleanupFailure('mux_4xx'); }
                if (!assetsBody || typeof assetsBody !== 'object' ||
                  !Array.isArray((assetsBody as { data?: unknown }).data)) throw new CleanupFailure('mux_4xx');
                const data = (assetsBody as { data: unknown[] }).data;
                for (const value of data) {
                  if (!value || typeof value !== 'object') throw new CleanupFailure('mux_4xx');
                  const asset = value as { id?: unknown; passthrough?: unknown };
                  // Passthrough is the bare Story id, or `<storyId>:<segmentIndex>` for a segment.
                  if (asset.passthrough === deletion.story_id ||
                    (typeof asset.passthrough === 'string' && asset.passthrough.startsWith(deletion.story_id + ':'))) {
                    if (typeof asset.id !== 'string' || asset.id.length === 0) throw new CleanupFailure('mux_4xx');
                    if (!resolvedAssetIds.has(asset.id)) fallbackAssetIds.add(asset.id);
                  }
                }
                page += 1;
                if (verifying && fallbackAssetIds.size > 0) {
                  foundInVerification = true;
                  break;
                }
                if (data.length < MUX_PAGE_SIZE) {
                  passComplete = true;
                  break;
                }
              }

              for (const assetId of fallbackAssetIds) {
                await muxRequest('https://api.mux.com/video/v1/assets/' + encodeURIComponent(assetId), 'DELETE');
              }

              if (verifying && foundInVerification) {
                // The removals may have shifted pages already checked in this
                // pass. Restart verification from the top on the next attempt.
                await persistSearchPage(-1);
              }
              if (!verifying && passComplete) {
                verifying = true;
                page = 1;
                continue;
              }
              if (passComplete && verifying) {
                verificationComplete = true;
                break;
              }
              if (remainingPages === 0) {
                const nextPage = verifying ? -page : page;
                await persistSearchPage(nextPage);
              }
            }

            // Exhausting the per-attempt budget while switching from the first
            // pass to verification still leaves verification at page 1.
            if (!verificationComplete && remainingPages === 0) {
              const nextPage = verifying ? -page : page;
              await persistSearchPage(nextPage);
            }
          }
          await rpc('mark_story_deletion_bytes_deleted', { target_deletion_id: deletion.id });
        }
        await rpc('finish_story_deletion', { target_deletion_id: deletion.id });
        return { completed: true, abandoned: false };
      } catch (error) {
        const code = error instanceof CleanupFailure ? error.code : 'database_network';
        const abandoned = await markFailed(deletion.id, code);
        return { completed: false, abandoned };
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
        if (!response.ok) return reply(response.status === 401 || response.status === 403 ? 403 : 502, {
          error: response.status === 401 || response.status === 403 ? 'Story unavailable' : 'Could not delete this Story',
        });
        deletionId = await response.json();
      } catch { return reply(502, { error: 'Could not delete this Story' }); }
      if (typeof deletionId !== 'string' || !uuid.test(deletionId)) return reply(502, { error: 'Could not delete this Story' });
      try {
        const deletion = await readDeletion(deletionId);
        const requestedAt = Date.parse(deletion.requested_at);
        if (!Number.isFinite(requestedAt)) throw new CleanupFailure('database_invalid');
        const purgeAfter = new Date(requestedAt + 30 * 24 * 60 * 60 * 1000).toISOString();
        const activeLease = deletion.lease_until && Date.parse(deletion.lease_until) > Date.now();
        return reply(200, { status: activeLease ? 'in_progress' : 'scheduled', purgeAfter });
      } catch { return reply(502, { error: 'Could not schedule this Story' }); }
    }

    if (input.action === 'sweep' && Object.keys(input).length === 1) {
      const configuredCronSecret = env.STORY_CLEANUP_CRON_SECRET;
      if (typeof configuredCronSecret !== 'string' || configuredCronSecret.length === 0) {
        return reply(503, { error: 'Sweep is not configured' });
      }
      const cronSecret = request.headers.get('x-story-cleanup-cron-secret') ?? '';
      if (!constantTimeEqual(cronSecret, configuredCronSecret)) {
        return reply(401, { error: 'Sweep authorization required' });
      }
      try {
        await rpc('enqueue_expired_story_uploads', {});
        let abandoned = await abandonExhausted();
        const claimed = await rpc('claim_story_deletions', { batch: 25 });
        if (!Array.isArray(claimed)) throw new CleanupFailure('database_invalid');
        let deleted = 0;
        let pending = 0;
        for (const row of claimed) {
          if (!row || typeof row !== 'object' || !uuid.test(String((row as { id?: unknown }).id ?? ''))) continue;
          const result = await processDeletion(row as Deletion);
          if (result.completed) deleted += 1;
          else if (result.abandoned) abandoned += 1;
          else pending += 1;
        }
        abandoned += await abandonExhausted();
        const purgedResult = await rpc('purge_story_deletions', { older_than: '720 hours' });
        if (typeof purgedResult !== 'number' && typeof purgedResult !== 'string') {
          throw new CleanupFailure('database_invalid');
        }
        const purged = Number(purgedResult);
        if (!Number.isSafeInteger(purged) || purged < 0) throw new CleanupFailure('database_invalid');
        try {
          await sweepChildPhotos();
        } catch (error) {
          const code = error instanceof CleanupFailure ? error.code : 'database_network';
          logger('[story-cleanup] child_photo code=' + code);
        }
        return reply(200, { status: 'swept', deleted, pending, abandoned, purged });
      } catch (error) {
        const code = error instanceof CleanupFailure ? error.code : 'database_network';
        logger('[story-cleanup] code=' + code);
        return reply(502, { error: 'Cleanup is temporarily unavailable' });
      }
    }
    return reply(400, { error: 'Cleanup action required' });
  };
}
