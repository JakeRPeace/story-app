type Environment = Partial<Record<
  'MUX_UPLOAD_ALLOWED_ORIGIN' | 'MUX_UPLOAD_ALLOWED_PROJECT_REFS' | 'MUX_UPLOAD_ENABLED' | 'MUX_TEST_MODE' | 'MUX_TOKEN_ID' |
  'MUX_TOKEN_SECRET' | 'SUPABASE_SERVICE_ROLE_KEY' | 'SUPABASE_URL' |
  'SUPABASE_PUBLISHABLE_KEY' | 'SUPABASE_ANON_KEY', string
>>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const defaultProjectRefs = ['rpnvfmdaceodbcvysdra'];
type Reservation = {
  id: string;
  reader_id: string;
  mux_upload_id: string | null;
  mux_asset_id: string | null;
  mux_status: 'waiting' | 'processing' | 'ready' | 'errored';
};
type ServerReservation = {
  id: string;
  reader_id: string;
  bookshelf_id: string;
  expires_at: string;
};
type MuxUpload = { id: string; url?: string; asset_id?: string | null; status?: string };
type Segment = {
  story_id: string;
  segment_index: number;
  mux_upload_id: string;
  mux_asset_id: string | null;
  status: 'waiting' | 'ready' | 'errored';
};

/** Server stub: never log requests, upstream responses, URLs, or credentials. */
export function createMuxUploadHandler(
  env: Environment,
  fetcher: typeof fetch = fetch,
  logger: (message: string) => void = (message) => console.error(message),
  // Tests may pass a placeholder ref to override the env-derived allowlist.
  projectRefsOverride?: readonly string[],
) {
  // Unset keeps the default project; an explicitly empty value fails closed.
  const projectRefs = projectRefsOverride ?? (env.MUX_UPLOAD_ALLOWED_PROJECT_REFS === undefined
    ? defaultProjectRefs
    : env.MUX_UPLOAD_ALLOWED_PROJECT_REFS.split(',').map((ref) => ref.trim()).filter(Boolean));
  // Mux test assets are watermarked, capped at 10s and deleted after 24h.
  const muxTestMode = env.MUX_TEST_MODE !== 'off';
  return async (request: Request): Promise<Response> => {
    const allowedOrigin = env.MUX_UPLOAD_ALLOWED_ORIGIN || 'https://story.peaces.lol';
    const origin = request.headers.get('origin');
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      ...(allowedOrigin !== '*' && origin === allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
    // A wildcard would be sent to Mux as cors_origin and is not a configured origin.
    if (allowedOrigin === '*') return reply(501, { error: 'Mux upload origin is not configured' });
    if (origin && origin !== allowedOrigin) return reply(403, { error: 'Origin unavailable' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Method unavailable' });

    const tokenId = env.MUX_TOKEN_ID;
    const tokenSecret = env.MUX_TOKEN_SECRET;
    if (env.MUX_UPLOAD_ENABLED !== 'on' || !tokenId || !tokenSecret) {
      return reply(501, { error: 'Mux upload is not configured' });
    }
    const supabaseUrl = env.SUPABASE_URL;
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !publicKey || !serviceKey) return reply(501, { error: 'Upload authorization is not configured' });
    try {
      const projectUrl = new URL(supabaseUrl);
      const projectRef = projectUrl.hostname.split('.')[0];
      if (projectUrl.protocol !== 'https:' || projectUrl.hostname !== `${projectRef}.supabase.co` ||
        !projectRefs.includes(projectRef)) {
        return reply(403, { error: 'Mux upload is unavailable for this project' });
      }
    } catch {
      return reply(501, { error: 'Upload authorization is not configured' });
    }
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) return reply(401, { error: 'Sign-in required' });

    let body: Record<string, unknown>;
    try { body = await request.json(); }
    catch { return reply(400, { error: 'Upload identifiers required' }); }
    try {
      if (!body || typeof body !== 'object' || Array.isArray(body) ||
        !uuid.test(String(body.bookshelfId ?? '')) || !uuid.test(String(body.storyId ?? '')) ||
        Object.keys(body).some((key) => !['bookshelfId', 'storyId', 'bookshelfIds', 'storyTitle', 'storyNote', 'storyType', 'bookTitle', 'author', 'prompt', 'segmentCount', 'segmentIndex'].includes(key))) {
        return reply(400, { error: 'Upload identifiers required' });
      }
      const bookshelfId = body.bookshelfId as string;
      const storyId = body.storyId as string;
      const rawBookshelfIds = body.bookshelfIds ?? [bookshelfId];
      if (!Array.isArray(rawBookshelfIds) || rawBookshelfIds.length < 1 || rawBookshelfIds.length > 20 ||
        rawBookshelfIds.some((id) => typeof id !== 'string' || !uuid.test(id))) {
        return reply(400, { error: 'Upload identifiers required' });
      }
      const bookshelfIds = [...new Set(rawBookshelfIds as string[])];
      if (!bookshelfIds.includes(bookshelfId)) return reply(400, { error: 'Upload identifiers required' });
      const storyTitle = body.storyTitle == null ? null :
        typeof body.storyTitle === 'string' ? body.storyTitle.trim() || null : undefined;
      if (storyTitle === undefined || (storyTitle !== null && storyTitle.length > 60)) {
        return reply(400, { error: 'Upload identifiers required' });
      }
      // Optional Book/Personal selection (migration 0019) and synced listener note
      // (migration 0027). Cover URLs and unknown `note` keys are rejected; storyNote
      // is never sent to Mux metadata/passthrough or logged.
      const selectionText = (value: unknown): string | null | undefined =>
        value == null ? null : typeof value === 'string' && value.length <= 1000 ? value : undefined;
      const storyNote = body.storyNote == null ? null :
        typeof body.storyNote === 'string' && body.storyNote.length <= 1000 ? body.storyNote.trim() || null : undefined;
      const storyType = body.storyType == null ? null :
        body.storyType === 'book-reading' || body.storyType === 'personal' ? body.storyType : undefined;
      const bookTitle = selectionText(body.bookTitle);
      const author = selectionText(body.author);
      const prompt = selectionText(body.prompt);
      if (storyNote === undefined || storyType === undefined || bookTitle === undefined || author === undefined || prompt === undefined) {
        return reply(400, { error: 'Upload identifiers required' });
      }
      // Optional multi-segment fields (migration 0020): both or neither. Without them the
      // request, the Mux upload and its passthrough keep the single-asset shape.
      let segmentCount: number | undefined;
      let segmentIndex = 0;
      if (body.segmentCount !== undefined || body.segmentIndex !== undefined) {
        if (typeof body.segmentCount !== 'number' || !Number.isInteger(body.segmentCount) ||
          body.segmentCount < 1 || body.segmentCount > 20 ||
          typeof body.segmentIndex !== 'number' || !Number.isInteger(body.segmentIndex) ||
          body.segmentIndex < 0 || body.segmentIndex >= body.segmentCount) {
          return reply(400, { error: 'Upload identifiers required' });
        }
        segmentCount = body.segmentCount;
        segmentIndex = body.segmentIndex;
      }
      const hasSelection = ['storyType', 'bookTitle', 'author', 'prompt'].some((key) => body[key] != null);
      const authHeaders = { apikey: publicKey, Authorization: authorization };
      const userResponse = await fetcher(`${supabaseUrl}/auth/v1/user`, { headers: authHeaders });
      if (!userResponse.ok) return reply(401, { error: 'Sign-in required' });
      const user = await userResponse.json();
      if (!uuid.test(user?.id)) return reply(401, { error: 'Sign-in required' });
      const prepareResponse = await fetcher(`${supabaseUrl}/rest/v1/rpc/prepare_mux_story_upload`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_upload_id: storyId,
          target_bookshelf_ids: bookshelfIds,
          target_story_title: storyTitle,
          // Sent only when the client chose a selection, so a request without one keeps the
          // original argument shape. Requires migration 0019 once a selection is present.
          ...(hasSelection ? {
            target_story_type: storyType,
            target_book_title: bookTitle,
            target_author: author,
            target_prompt: prompt,
          } : {}),
          ...(segmentCount === undefined ? {} : { target_segment_count: segmentCount }),
          ...(storyNote ? { target_story_note: storyNote } : {}),
        }),
      });
      if (!prepareResponse.ok) return reply(403, { error: 'Upload unavailable' });
      // Use the caller's JWT and public key: the reservation RLS checks current
      // Reader membership/ownership, including removal after a previous upload.
      const reservationUrl = new URL(`${supabaseUrl}/rest/v1/story_uploads`);
      reservationUrl.search = new URLSearchParams({
        select: 'id,reader_id,mux_upload_id,mux_asset_id,mux_status',
        id: `eq.${storyId}`, bookshelf_id: `eq.${bookshelfId}`, reader_id: `eq.${user.id}`,
      }).toString();
      const readReservation = async (response: Response): Promise<Reservation | null> => {
        if (!response.ok) return null;
        const rows = await response.json();
        if (!Array.isArray(rows) || rows.length !== 1) return null;
        const row = rows[0];
        if (row?.id !== storyId || row?.reader_id !== user.id ||
          !(row.mux_upload_id === null || (typeof row.mux_upload_id === 'string' && row.mux_upload_id.length > 0)) ||
          !(row.mux_asset_id === null || (typeof row.mux_asset_id === 'string' && row.mux_asset_id.length > 0)) ||
          !['waiting', 'processing', 'ready', 'errored'].includes(row.mux_status)) return null;
        return row;
      };
      let reservation = await readReservation(await fetcher(reservationUrl, { headers: authHeaders }));
      if (!reservation) return reply(403, { error: 'Upload unavailable' });

      const serviceHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
      const serverReservationUrl = new URL(`${supabaseUrl}/rest/v1/story_uploads`);
      serverReservationUrl.search = new URLSearchParams({
        select: 'id,reader_id,bookshelf_id,expires_at',
        id: `eq.${storyId}`, bookshelf_id: `eq.${bookshelfId}`, reader_id: `eq.${user.id}`,
      }).toString();
      const publishedStoryUrl = new URL(`${supabaseUrl}/rest/v1/stories`);
      publishedStoryUrl.search = new URLSearchParams({ select: 'id', id: `eq.${storyId}`, limit: '1' }).toString();
      const checkReservationAvailability = async (): Promise<Response | null> => {
        const [reservationResponse, publishedResponse] = await Promise.all([
          fetcher(serverReservationUrl, { headers: serviceHeaders }),
          fetcher(publishedStoryUrl, { headers: serviceHeaders }),
        ]);
        if (!reservationResponse.ok || !publishedResponse.ok) throw new Error('Upload reservation is unavailable');
        const rows: ServerReservation[] = await reservationResponse.json();
        const publishedRows = await publishedResponse.json();
        if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.id !== storyId ||
          rows[0]?.reader_id !== user.id || rows[0]?.bookshelf_id !== bookshelfId ||
          typeof rows[0]?.expires_at !== 'string' || !Array.isArray(publishedRows)) {
          return reply(409, { error: 'Upload reservation is unavailable' });
        }
        if (publishedRows.some((story) => story?.id === storyId)) {
          return reply(409, { error: 'Story has already been published' });
        }
        const expiresAt = Date.parse(rows[0].expires_at);
        if (!Number.isFinite(expiresAt)) throw new Error('Upload reservation is unavailable');
        if (expiresAt <= Date.now()) return reply(410, { error: 'Upload reservation has expired' });
        return null;
      };
      const unavailable = await checkReservationAvailability();
      if (unavailable) return unavailable;

      const muxUpload = async (
        uploadId?: string,
        idempotencyKey = `story-upload-${storyId}`,
        passthrough = storyId,
      ): Promise<MuxUpload> => {
        const response = await fetcher(`https://api.mux.com/video/v1/uploads${uploadId ? `/${encodeURIComponent(uploadId)}` : ''}`, {
          method: uploadId ? 'GET' : 'POST',
          headers: {
            'Content-Type': 'application/json', Authorization: `Basic ${btoa(`${tokenId}:${tokenSecret}`)}`,
            ...(!uploadId ? { 'Idempotency-Key': idempotencyKey } : {}),
          },
          ...(!uploadId ? { body: JSON.stringify({
            timeout: 3600,
            test: muxTestMode,
            cors_origin: allowedOrigin,
            new_asset_settings: { playback_policies: ['signed'], video_quality: 'basic', passthrough },
          }) } : {}),
        });
        if (!response.ok) throw new Error('Mux upload is unavailable');
        const upload = (await response.json())?.data;
        if (typeof upload?.id !== 'string' || !upload.id || (uploadId && upload.id !== uploadId) ||
          (upload.asset_id != null && (typeof upload.asset_id !== 'string' || !upload.asset_id))) {
          throw new Error('Mux upload is unavailable');
        }
        return upload;
      };
      const cancelOrphanUpload = async (uploadId: string) => {
        try {
          const response = await fetcher(
            'https://api.mux.com/video/v1/uploads/' + encodeURIComponent(uploadId) + '/cancel',
            {
              method: 'PUT',
              headers: { Authorization: 'Basic ' + btoa(tokenId + ':' + tokenSecret) },
            },
          );
          if (!response.ok && response.status !== 404 && response.status !== 400 && response.status !== 409) {
            logger('[mux-upload] cancel_failed story=' + storyId + ' upload=' + uploadId);
          }
        } catch {
          logger('[mux-upload] cancel_failed story=' + storyId + ' upload=' + uploadId);
        }
      };
      const recheckOrCancel = async (uploadId: string): Promise<Response | null> => {
        try {
          const unavailable = await checkReservationAvailability();
          if (unavailable) await cancelOrphanUpload(uploadId);
          return unavailable;
        } catch {
          await cancelOrphanUpload(uploadId);
          throw new Error('Upload reservation is unavailable');
        }
      };
      const writeHeaders = {
        ...serviceHeaders,
        'Content-Type': 'application/json', Prefer: 'return=representation',
      };
      if (segmentCount !== undefined) {
        // One Mux direct upload per segment, bound in story_mux_segments (service-only).
        // Creation is idempotent per story and index, and the passthrough lets the webhook
        // recover both. The reservation's own single-asset binding is not used.
        const segmentsUrl = new URL(`${supabaseUrl}/rest/v1/story_mux_segments`);
        const segmentFilter = { story_id: `eq.${storyId}`, segment_index: `eq.${segmentIndex}` };
        const segmentLookupUrl = new URL(segmentsUrl);
        segmentLookupUrl.search = new URLSearchParams({
          select: 'story_id,segment_index,mux_upload_id,mux_asset_id,status', ...segmentFilter,
        }).toString();
        const parseSegments = async (response: Response): Promise<Segment[]> => {
          if (!response.ok) throw new Error('Mux upload is unavailable');
          const rows = await response.json();
          if (!Array.isArray(rows) || rows.length > 1) throw new Error('Mux upload is unavailable');
          for (const row of rows) {
            if (row?.story_id !== storyId || row?.segment_index !== segmentIndex ||
              typeof row.mux_upload_id !== 'string' || !row.mux_upload_id ||
              !(row.mux_asset_id === null || (typeof row.mux_asset_id === 'string' && row.mux_asset_id.length > 0)) ||
              !['waiting', 'ready', 'errored'].includes(row.status)) {
              throw new Error('Mux upload is unavailable');
            }
          }
          return rows;
        };
        const readSegment = async (): Promise<Segment | null> =>
          (await parseSegments(await fetcher(segmentLookupUrl, { headers: serviceHeaders })))[0] ?? null;
        const segmentPassthrough = `${storyId}:${segmentIndex}`;
        const segmentKey = `story-upload-${storyId}-seg-${segmentIndex}`;
        let segment = await readSegment();
        let segmentUpload: MuxUpload;
        if (!segment) {
          segmentUpload = await muxUpload(undefined, segmentKey, segmentPassthrough);
          const unavailableBeforeBinding = await recheckOrCancel(segmentUpload.id);
          if (unavailableBeforeBinding) return unavailableBeforeBinding;
          const insertUrl = new URL(segmentsUrl);
          insertUrl.search = new URLSearchParams({ on_conflict: 'story_id,segment_index' }).toString();
          const inserted = await fetcher(insertUrl, {
            method: 'POST',
            headers: { ...writeHeaders, Prefer: 'resolution=ignore-duplicates,return=representation' },
            body: JSON.stringify({
              story_id: storyId, segment_index: segmentIndex, mux_upload_id: segmentUpload.id,
              ...(segmentUpload.asset_id ? { mux_asset_id: segmentUpload.asset_id } : {}),
            }),
          });
          if (!inserted.ok) {
            await cancelOrphanUpload(segmentUpload.id);
            return reply(502, { error: 'Mux upload is unavailable' });
          }
          const insertedRows = await parseSegments(inserted);
          if (insertedRows[0]?.mux_upload_id === segmentUpload.id) {
            segment = insertedRows[0];
          } else {
            // A concurrent request bound this segment first: use its canonical upload.
            segment = await readSegment();
            if (!segment) {
              await cancelOrphanUpload(segmentUpload.id);
              return reply(502, { error: 'Mux upload is unavailable' });
            }
            if (segment.mux_upload_id !== segmentUpload.id) await cancelOrphanUpload(segmentUpload.id);
            segmentUpload = await muxUpload(segment.mux_upload_id);
          }
        } else {
          const oldUploadId = segment.mux_upload_id;
          segmentUpload = await muxUpload(oldUploadId);
          if (segment.status !== 'ready' &&
            (segment.status === 'errored' || ['timed_out', 'errored', 'cancelled'].includes(segmentUpload.status ?? ''))) {
            // One deterministic replacement per failed upload, like the single-asset path.
            const replacement = await muxUpload(undefined, `${segmentKey}-retry-${oldUploadId}`, segmentPassthrough);
            const unavailableBeforeRebinding = await recheckOrCancel(replacement.id);
            if (unavailableBeforeRebinding) return unavailableBeforeRebinding;
            const rebindUrl = new URL(segmentsUrl);
            rebindUrl.search = new URLSearchParams({ ...segmentFilter, mux_upload_id: `eq.${oldUploadId}` }).toString();
            const saved = await fetcher(rebindUrl, {
              method: 'PATCH', headers: writeHeaders,
              body: JSON.stringify({
                mux_upload_id: replacement.id, mux_asset_id: replacement.asset_id ?? null,
                mux_playback_id: null, status: 'waiting', duration_seconds: null,
                updated_at: new Date().toISOString(),
              }),
            });
            if (!saved.ok && saved.status !== 409) {
              await cancelOrphanUpload(replacement.id);
              return reply(502, { error: 'Mux upload is unavailable' });
            }
            const rebound = saved.ok ? (await parseSegments(saved))[0] : undefined;
            if (rebound?.mux_upload_id === replacement.id) {
              segment = rebound;
              segmentUpload = replacement;
            } else {
              segment = await readSegment();
              if (!segment || segment.mux_upload_id === oldUploadId) {
                await cancelOrphanUpload(replacement.id);
                return reply(502, { error: 'Mux upload is unavailable' });
              }
              if (segment.mux_upload_id !== replacement.id) await cancelOrphanUpload(replacement.id);
              segmentUpload = await muxUpload(segment.mux_upload_id);
            }
            // A failed segment errored the whole upload; it can publish again now that
            // the segment is replaced (finalize re-derives the real state).
            const reopenUrl = new URL(reservationUrl);
            reopenUrl.searchParams.set('mux_status', 'eq.errored');
            const reopened = await fetcher(reopenUrl, {
              method: 'PATCH', headers: writeHeaders, body: JSON.stringify({ mux_status: 'waiting' }),
            });
            if (!reopened.ok) return reply(502, { error: 'Mux upload is unavailable' });
          }
        }
        if (segmentUpload.asset_id && segmentUpload.asset_id !== segment.mux_asset_id) {
          const unavailableBeforeBinding = await checkReservationAvailability();
          if (unavailableBeforeBinding) return unavailableBeforeBinding;
          const assetUrl = new URL(segmentsUrl);
          assetUrl.search = new URLSearchParams({ ...segmentFilter, mux_upload_id: `eq.${segmentUpload.id}` }).toString();
          const saved = await fetcher(assetUrl, {
            method: 'PATCH', headers: writeHeaders,
            body: JSON.stringify({ mux_asset_id: segmentUpload.asset_id, updated_at: new Date().toISOString() }),
          });
          const bound = saved.ok ? (await parseSegments(saved))[0] : undefined;
          if (bound?.mux_upload_id !== segmentUpload.id || bound.mux_asset_id !== segmentUpload.asset_id) {
            return reply(502, { error: 'Mux upload is unavailable' });
          }
          segment = bound;
        }
        const segmentAssetId = segmentUpload.asset_id ?? segment.mux_asset_id;
        // Once Mux has an asset for the segment its bytes were received: never offer the
        // upload URL again, so a retry re-sends only the segments that are still missing.
        if (segmentAssetId) return reply(200, { uploadId: segmentUpload.id, assetId: segmentAssetId });
        if (typeof segmentUpload.url === 'string') {
          if (new URL(segmentUpload.url).protocol !== 'https:') return reply(502, { error: 'Mux upload is unavailable' });
          return reply(201, { uploadId: segmentUpload.id, url: segmentUpload.url });
        }
        return reply(502, { error: 'Mux upload is unavailable' });
      }
      let upload: MuxUpload;
      if (reservation.mux_upload_id) {
        const oldUploadId = reservation.mux_upload_id;
        upload = await muxUpload(oldUploadId);
        if (reservation.mux_status === 'errored' ||
          ['timed_out', 'errored', 'cancelled'].includes(upload.status ?? '')) {
          // Reuse an idempotency key for concurrent retries of this stale binding,
          // while keeping it distinct from the original upload's create request.
          const replacement = await muxUpload(undefined, `story-upload-${storyId}-retry-${oldUploadId}`);
          const unavailableBeforeRebinding = await recheckOrCancel(replacement.id);
          if (unavailableBeforeRebinding) return unavailableBeforeRebinding;
          const rebindUrl = new URL(reservationUrl);
          rebindUrl.searchParams.set('mux_upload_id', `eq.${oldUploadId}`);
          const saved = await fetcher(rebindUrl, {
            method: 'PATCH', headers: writeHeaders,
            body: JSON.stringify({
              mux_upload_id: replacement.id,
              mux_asset_id: replacement.asset_id ?? null,
              mux_status: replacement.asset_id ? 'processing' : 'waiting',
            }),
          });
          if (!saved.ok && saved.status !== 409) return reply(502, { error: 'Mux upload is unavailable' });
          const rebound = saved.ok ? await readReservation(saved) : null;
          if (rebound?.mux_upload_id === replacement.id) {
            reservation = rebound;
            upload = replacement;
          } else {
            // Another request may have rebound the same stale id first. Return
            // that canonical upload instead of replacing its winner.
            reservation = await readReservation(await fetcher(reservationUrl, { headers: authHeaders }));
            if (!reservation?.mux_upload_id || reservation.mux_upload_id === oldUploadId) {
              await cancelOrphanUpload(replacement.id);
              return reply(502, { error: 'Mux upload is unavailable' });
            }
            if (reservation.mux_upload_id !== replacement.id) await cancelOrphanUpload(replacement.id);
            upload = await muxUpload(reservation.mux_upload_id);
          }
        }
      } else {
        // Mux deduplicates concurrent/lost requests using the reservation id.
        // Only the server can bind it, and the conditional write cannot replace
        // another request's binding. No upload URLs or credentials are stored.
        upload = await muxUpload();
        const unavailableBeforeBinding = await recheckOrCancel(upload.id);
        if (unavailableBeforeBinding) return unavailableBeforeBinding;
        const claimUrl = new URL(reservationUrl);
        claimUrl.searchParams.set('mux_upload_id', 'is.null');
        const saved = await fetcher(claimUrl, {
          method: 'PATCH', headers: writeHeaders,
          body: JSON.stringify({
            mux_upload_id: upload.id,
            mux_status: upload.asset_id ? 'processing' : 'waiting',
            ...(upload.asset_id ? { mux_asset_id: upload.asset_id } : {}),
          }),
        });
        if (!saved.ok && saved.status !== 409) return reply(502, { error: 'Mux upload is unavailable' });
        const claimed = saved.ok ? await readReservation(saved) : null;
        if (claimed) {
          if (claimed.mux_upload_id !== upload.id) return reply(502, { error: 'Mux upload is unavailable' });
          reservation = claimed;
        } else {
          // A concurrent conditional write/unique conflict won. Re-read under
          // the caller's RLS and return the canonical upload, never create again.
          reservation = await readReservation(await fetcher(reservationUrl, { headers: authHeaders }));
          if (!reservation?.mux_upload_id) {
            await cancelOrphanUpload(upload.id);
            return reply(502, { error: 'Mux upload is unavailable' });
          }
          if (reservation.mux_upload_id !== upload.id) await cancelOrphanUpload(upload.id);
          upload = await muxUpload(reservation.mux_upload_id);
        }
      }
      if (upload.asset_id && upload.asset_id !== reservation.mux_asset_id) {
        const unavailableBeforeBinding = await checkReservationAvailability();
        if (unavailableBeforeBinding) return unavailableBeforeBinding;
        const assetUrl = new URL(reservationUrl);
        assetUrl.searchParams.set('mux_upload_id', `eq.${upload.id}`);
        const saved = await readReservation(await fetcher(assetUrl, {
          method: 'PATCH', headers: writeHeaders,
          body: JSON.stringify({ mux_asset_id: upload.asset_id, mux_status: 'processing' }),
        }));
        if (saved?.mux_upload_id !== upload.id || saved.mux_asset_id !== upload.asset_id) {
          return reply(502, { error: 'Mux upload is unavailable' });
        }
        reservation = saved;
      }
      if (typeof upload.url === 'string') {
        if (new URL(upload.url).protocol !== 'https:') return reply(502, { error: 'Mux upload is unavailable' });
        // This is an expiring upload URL, never a public playback URL. Playback
        // signing stays in the separate, authenticated token function.
        return reply(201, { uploadId: upload.id, url: upload.url });
      }
      if (upload.url != null) return reply(502, { error: 'Mux upload is unavailable' });
      const assetId = upload.asset_id ?? reservation.mux_asset_id;
      if (!assetId) return reply(502, { error: 'Mux upload is unavailable' });
      return reply(200, { uploadId: upload.id, assetId });
    } catch {
      return reply(502, { error: 'Mux upload is unavailable' });
    }
  };
}
