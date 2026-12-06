import { createStoryCleanupHandler } from './handler.ts';

function assert(condition: unknown, message = 'Assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}
function assertEquals(actual: unknown, expected: unknown, message = ''): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(message || 'Expected ' + JSON.stringify(expected) + ', received ' + JSON.stringify(actual));
  }
}

const storyId = '20000000-0000-4000-8000-000000000020';
const deletionId = '20000000-0000-4000-8000-000000000030';
const anotherDeletionId = '20000000-0000-4000-8000-000000000040';
const readerId = '20000000-0000-4000-8000-000000000002';
const bookshelfId = '20000000-0000-4000-8000-000000000010';
const otherBookshelfId = '20000000-0000-4000-8000-000000000012';
const prefix = bookshelfId + '/' + storyId + '/';
const otherPrefix = otherBookshelfId + '/' + storyId + '/';
const mediaPath = prefix + '0000.mp4';
const environment = {
  SUPABASE_URL: 'https://synthetic.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
  MUX_TOKEN_ID: 'test-mux-id',
  MUX_TOKEN_SECRET: 'test-mux-secret',
  STORY_CLEANUP_CRON_SECRET: 'test-cron-secret',
};
const requestedAt = '2026-10-01T12:00:00.000Z';
const purgeAfter = new Date(Date.parse(requestedAt) + 30 * 24 * 60 * 60 * 1000).toISOString();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
function request(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('https://edge.example.test/story-cleanup', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}
function deletion(id = deletionId, status = 'pending', overrides: Record<string, unknown> = {}) {
  return {
    id,
    story_id: storyId,
    bookshelf_id: bookshelfId,
    media_bookshelf_ids: [bookshelfId],
    status,
    media_paths: [mediaPath, prefix + 'snapshot-orphan.mp4', 'other-story-prefix/0000.mp4'],
    mux_asset_id: 'snapshot-stale-asset',
    mux_upload_id: 'snapshot-stale-upload',
    reason: 'story_deleted',
    requested_at: requestedAt,
    claimed_at: null,
    lease_until: null,
    ...overrides,
  };
}
function fixture(options: {
  storagePages?: unknown[][];
  storageListFailurePrefix?: string;
  storageListStatus?: number;
  storageDeleteStatus?: number;
  sharedPaths?: string[];
  liveUpload?: {
    bookshelf_id: string | null; mux_upload_id: string | null; mux_asset_id: string | null; mux_segment_count?: number | null;
  } | null;
  segments?: Array<{ mux_upload_id: string; mux_asset_id: string | null }>;
  segmentsStatus?: number;
  liveBookshelfId?: string | null;
  deletionBookshelfId?: string | null;
  mediaBookshelfIds?: string[] | null;
  snapshotMediaPaths?: string[];
  muxUploadBody?: unknown;
  muxUploadBodies?: unknown[];
  muxUploadGetStatus?: number;
  muxAssets?: unknown[][];
  muxTotalPages?: number;
  muxAssetListStatus?: number;
  muxDeleteStatus?: number;
  muxCancelStatus?: number;
  claimRows?: unknown[];
  abandonedIds?: string[];
  markFailedAbandoned?: boolean;
  purgeCount?: number;
  activeLease?: string | null;
  deletionMuxAssetId?: string | null;
  deletionMuxUploadId?: string | null;
  muxSearchPage?: number | null;
} = {}) {
  const state = {
    status: 'pending',
    attempts: 0,
    storyRowsTouched: false,
    abandonCalls: 0,
    calls: [] as Array<{ url: URL; method: string; body?: string; headers: Headers }>,
    failedCodes: [] as string[],
    liveUploadGets: 0,
    muxSearchPage: options.muxSearchPage ?? null,
    deletedMuxAssetIds: new Set<string>(),
    requeuedIds: [] as string[],
  };
  const currentDeletion = () => ({
    ...deletion(deletionId, 'pending', {
      bookshelf_id: options.deletionBookshelfId === undefined ? bookshelfId : options.deletionBookshelfId,
      media_bookshelf_ids: options.mediaBookshelfIds === undefined ? [bookshelfId] : options.mediaBookshelfIds,
      media_paths: options.snapshotMediaPaths ?? [mediaPath, prefix + 'snapshot-orphan.mp4', 'other-story-prefix/0000.mp4'],
      mux_asset_id: options.deletionMuxAssetId === undefined ? 'snapshot-stale-asset' : options.deletionMuxAssetId,
      mux_upload_id: options.deletionMuxUploadId === undefined ? 'snapshot-stale-upload' : options.deletionMuxUploadId,
      mux_search_page: state.muxSearchPage,
    }),
    status: state.status,
    lease_until: options.activeLease ?? null,
  });
  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const headers = new Headers(init.headers);
    const body = typeof init.body === 'string' ? init.body : undefined;
    state.calls.push({ url, method, body, headers });

    if (url.pathname === '/auth/v1/user') {
      assertEquals(headers.get('apikey'), environment.SUPABASE_ANON_KEY);
      assertEquals(headers.get('authorization'), 'Bearer test-user-jwt');
      return jsonResponse({ id: readerId });
    }
    if (url.pathname === '/rest/v1/rpc/request_story_deletion') return jsonResponse(deletionId);
    if (url.pathname === '/rest/v1/story_deletions') {
      assertEquals(headers.get('authorization'), 'Bearer ' + environment.SUPABASE_SERVICE_ROLE_KEY);
      return jsonResponse([currentDeletion()]);
    }
    if (url.pathname === '/rest/v1/story_uploads') {
      assertEquals(headers.get('authorization'), 'Bearer ' + environment.SUPABASE_SERVICE_ROLE_KEY);
      return jsonResponse(options.liveUpload === undefined
        ? [{ bookshelf_id: options.liveBookshelfId === undefined ? bookshelfId : options.liveBookshelfId,
          mux_upload_id: 'live-upload-id', mux_asset_id: 'live-asset-id' }]
        : options.liveUpload ? [options.liveUpload] : []);
    }
    if (url.pathname === '/rest/v1/story_mux_segments') {
      assertEquals(headers.get('authorization'), 'Bearer ' + environment.SUPABASE_SERVICE_ROLE_KEY);
      assertEquals(url.searchParams.get('story_id'), 'eq.' + storyId);
      return jsonResponse(options.segments ?? [], options.segmentsStatus ?? 200);
    }
    if (url.pathname === '/storage/v1/object/list/story-media') {
      assertEquals(method, 'POST');
      assertEquals(headers.get('authorization'), 'Bearer ' + environment.SUPABASE_SERVICE_ROLE_KEY);
      const inputBody = JSON.parse(body ?? '{}');
      assertEquals(typeof inputBody.prefix, 'string');
      assert(inputBody.prefix.endsWith('/' + storyId + '/'));
      assertEquals(inputBody.limit, 100);
      const offset = inputBody.offset ?? 0;
      if (inputBody.prefix === options.storageListFailurePrefix) {
        return new Response(null, { status: 503 });
      }
      if (options.storageListStatus && options.storageListStatus !== 200) {
        return new Response(null, { status: options.storageListStatus });
      }
      return jsonResponse(options.storagePages?.[offset / 100] ?? []);
    }
    if (url.pathname === '/storage/v1/object/story-media') {
      assertEquals(method, 'DELETE');
      assertEquals(headers.get('authorization'), 'Bearer ' + environment.SUPABASE_SERVICE_ROLE_KEY);
      return new Response(null, { status: options.storageDeleteStatus ?? 200 });
    }
    if (url.hostname === 'api.mux.com') {
      assertEquals(headers.get('authorization'), 'Basic ' + btoa(environment.MUX_TOKEN_ID + ':' + environment.MUX_TOKEN_SECRET));
      if (url.pathname.startsWith('/video/v1/uploads/')) {
        if (method === 'GET') {
          state.liveUploadGets += 1;
          return jsonResponse(options.muxUploadBodies?.[state.liveUploadGets - 1] ?? options.muxUploadBody ??
            { data: { asset_id: 'upload-asset-id', status: 'asset_created' } },
            options.muxUploadGetStatus ?? 200);
        }
        assertEquals(method, 'PUT');
        return new Response(null, { status: options.muxCancelStatus ?? 200 });
      }
      if (url.pathname === '/video/v1/assets') {
        assertEquals(method, 'GET');
        assertEquals(url.searchParams.get('limit'), '100');
        const page = Number(url.searchParams.get('page'));
        if (options.muxAssetListStatus && options.muxAssetListStatus !== 200) {
          return new Response(null, { status: options.muxAssetListStatus });
        }
        const assets = (options.muxAssets ?? []).flat().filter((asset) => {
          if (!asset || typeof asset !== 'object') return true;
          const id = (asset as { id?: unknown }).id;
          return typeof id !== 'string' || !state.deletedMuxAssetIds.has(id);
        });
        const rows = assets.slice((page - 1) * 100, page * 100);
        return jsonResponse({ data: rows, pagination: { total_pages: options.muxTotalPages ?? Math.ceil(assets.length / 100) } });
      }
      assertEquals(method, 'DELETE');
      const assetId = decodeURIComponent(url.pathname.slice('/video/v1/assets/'.length));
      state.deletedMuxAssetIds.add(assetId);
      return new Response(null, { status: options.muxDeleteStatus ?? 200 });
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.split('/').at(-1);
      if (name === 'shared_story_media_paths') return jsonResponse(options.sharedPaths ?? []);
      if (name === 'claim_story_deletion') {
        state.attempts += 1;
        return jsonResponse([]);
      }
      if (name === 'claim_story_deletions') return jsonResponse(options.claimRows ?? [currentDeletion()]);
      if (name === 'requeue_story_deletion') {
        state.requeuedIds.push(JSON.parse(body ?? '{}').target_deletion_id);
        return new Response(null, { status: 204 });
      }
      if (name === 'set_story_deletion_mux_search_page') {
        assertEquals(headers.get('authorization'), 'Bearer ' + environment.SUPABASE_SERVICE_ROLE_KEY);
        state.muxSearchPage = JSON.parse(body ?? '{}').target_page;
        return new Response(null, { status: 204 });
      }
      if (name === 'abandon_exhausted_story_deletions') {
        const rows = state.abandonCalls++ === 0 ? options.abandonedIds ?? [] : [];
        return jsonResponse(rows);
      }
      if (name === 'purge_story_deletions') return jsonResponse(options.purgeCount ?? 0);
      if (name === 'mark_story_deletion_bytes_deleted') state.status = 'bytes_deleted';
      if (name === 'finish_story_deletion') {
        state.status = 'done';
        state.storyRowsTouched = true;
      }
      if (name === 'mark_story_deletion_failed') {
        state.failedCodes.push(JSON.parse(body ?? '{}').code);
        const abandoned = options.markFailedAbandoned ?? state.attempts >= 10;
        state.status = abandoned ? 'abandoned' : 'failed';
        return jsonResponse(abandoned);
      }
      return new Response(null, { status: 204 });
    }
    throw new Error('Unexpected test URL ' + url.pathname);
  };
  return { state, fetcher };
}
function deletionHandler(
  fetcher: typeof fetch,
  logger: (message: string) => void = () => {},
  env = environment,
) {
  return createStoryCleanupHandler(env, fetcher, logger);
}

Deno.test('Sweep deletes a claimed child profile photo without changing the Story sweep result', async () => {
  const photoPath = '20000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000011/20000000-0000-4000-8000-000000000012.jpg';
  const deleted: string[] = [];
  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const body = typeof init.body === 'string' ? init.body : '';
    if (url.pathname.endsWith('/claim_child_photo_deletions')) {
      return jsonResponse([{
        id: '20000000-0000-4000-8000-000000000099',
        bookshelf_id: '20000000-0000-4000-8000-000000000010',
        child_id: '20000000-0000-4000-8000-000000000011',
        photo_path: photoPath,
        reason: 'removed',
      }]);
    }
    if (url.pathname === '/storage/v1/object/child-photos' && (init.method ?? 'GET') === 'DELETE') {
      deleted.push(...(JSON.parse(body).prefixes as string[]));
      return new Response(null, { status: 200 });
    }
    if (url.pathname.endsWith('/claim_story_deletions') || url.pathname.endsWith('/abandon_exhausted_story_deletions')) {
      return jsonResponse([]);
    }
    if (url.pathname.endsWith('/purge_story_deletions') || url.pathname.endsWith('/purge_child_photo_deletions')) {
      return jsonResponse(0);
    }
    return new Response(null, { status: 204 });
  };
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { status: 'swept', deleted: 0, pending: 0, abandoned: 0, purged: 0 });
  assertEquals(deleted, [photoPath]);
});

Deno.test('Child deletion lists every photo page past the first hundred', async () => {
  const bookshelfId = '20000000-0000-4000-8000-000000000010';
  const childId = '20000000-0000-4000-8000-000000000011';
  const prefix = bookshelfId + '/' + childId + '/';
  const photos = Array.from({ length: 101 }, (_, index) => {
    const tail = (index + 1).toString(16).padStart(12, '0');
    return prefix + '30000000-0000-4000-8000-' + tail + '.jpg';
  });
  const deleted: string[] = [];
  const listedOffsets: number[] = [];
  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const body = typeof init.body === 'string' ? init.body : '';
    if (url.pathname.endsWith('/claim_child_photo_deletions')) {
      return jsonResponse([{
        id: '20000000-0000-4000-8000-000000000099',
        bookshelf_id: bookshelfId,
        child_id: childId,
        photo_path: photos[0],
        reason: 'child_deleted',
      }]);
    }
    if (url.pathname === '/storage/v1/object/list/child-photos') {
      const page = JSON.parse(body) as { prefix?: string; limit?: number; offset?: number };
      assertEquals(page.prefix, prefix);
      assertEquals(page.limit, 100);
      listedOffsets.push(page.offset ?? 0);
      const slice = photos.slice(page.offset ?? 0, (page.offset ?? 0) + 100);
      return jsonResponse(slice.map((name) => ({ name })));
    }
    if (url.pathname === '/storage/v1/object/child-photos' && (init.method ?? 'GET') === 'DELETE') {
      deleted.push(...(JSON.parse(body).prefixes as string[]));
      return new Response(null, { status: 200 });
    }
    if (url.pathname.endsWith('/claim_story_deletions') || url.pathname.endsWith('/abandon_exhausted_story_deletions')) {
      return jsonResponse([]);
    }
    if (url.pathname.endsWith('/purge_story_deletions') || url.pathname.endsWith('/purge_child_photo_deletions')) {
      return jsonResponse(0);
    }
    if (url.pathname.endsWith('/mark_child_photo_deletion_done')) return new Response(null, { status: 204 });
    return new Response(null, { status: 204 });
  };
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(response.status, 200);
  assertEquals(listedOffsets, [0, 100]);
  assertEquals(deleted.length, 101);
  assertEquals(deleted.slice().sort(), photos.slice().sort());
});

Deno.test('Inline delete only schedules and hides; it does not claim or purge provider bytes', async () => {
  const { state, fetcher } = fixture();
  const response = await deletionHandler(fetcher)(request(
    { action: 'delete', storyId }, { authorization: 'Bearer test-user-jwt' },
  ));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { status: 'scheduled', purgeAfter });
  assertEquals(state.calls.some(({ url }) => url.pathname.includes('/claim_story_deletion')), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.startsWith('/storage/v1/object/')), false);
  assertEquals(state.calls.some(({ url }) => url.hostname === 'api.mux.com'), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), false);
});

Deno.test('Sweep requeues an early user deletion without claiming any provider bytes', async () => {
  const row = deletion(deletionId, 'pending', {
    reason: 'story_deleted',
    requested_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
  });
  const { state, fetcher } = fixture({ claimRows: [row] });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 0, pending: 1, abandoned: 0, purged: 0 });
  assertEquals(state.requeuedIds, [deletionId]);
  assertEquals(state.calls.some(({ url }) => url.pathname.startsWith('/storage/v1/object/')), false);
  assertEquals(state.calls.some(({ url }) => url.hostname === 'api.mux.com'), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/mark_story_deletion_bytes_deleted')), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), false);
});

Deno.test('An active competing lease is reported as in_progress, not pending', async () => {
  const { state, fetcher } = fixture({ activeLease: new Date(Date.now() + 60_000).toISOString() });
  const response = await deletionHandler(fetcher)(request(
    { action: 'delete', storyId }, { authorization: 'Bearer test-user-jwt' },
  ));
  assertEquals(await response.json(), { status: 'in_progress', purgeAfter });
  assertEquals(state.calls.some(({ url }) => url.pathname.includes('/claim_story_deletion')), false);
});

Deno.test('Sweep paginates the full Storage prefix, unions the snapshot, and skips shared paths', async () => {
  const firstPage = Array.from({ length: 100 }, (_, index) => ({
    name: 'listed-' + String(index).padStart(3, '0') + '.mp4',
    id: 'synthetic-storage-' + index,
    metadata: { mimetype: 'video/mp4' },
  }));
  const secondPage = [
    { name: 'shared.mp4', id: 'synthetic-storage-shared', metadata: { mimetype: 'video/mp4' } },
  ];
  const { state, fetcher } = fixture({
    storagePages: [firstPage, secondPage],
    sharedPaths: [prefix + 'shared.mp4'],
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  const storageList = state.calls.filter(({ url }) => url.pathname === '/storage/v1/object/list/story-media');
  assertEquals(storageList.length, 2);
  assertEquals(JSON.parse(storageList[0].body ?? '{}').offset, 0);
  assertEquals(JSON.parse(storageList[1].body ?? '{}').offset, 100);
  const deletes = state.calls.filter(({ url, method }) =>
    url.pathname === '/storage/v1/object/story-media' && method === 'DELETE');
  assertEquals(deletes.length, 2, 'the union is split into bounded Storage delete batches');
  const deletedPaths = deletes.flatMap(({ body }) => JSON.parse(body ?? '{}').prefixes as string[]);
  assert(deletedPaths.includes(mediaPath), 'the snapshot path is included');
  assert(deletedPaths.includes(prefix + 'snapshot-orphan.mp4'), 'snapshot-only paths are included');
  assert(deletedPaths.includes(prefix + 'listed-099.mp4'), 'the final file in a full first page is included');
  assertEquals(deletedPaths.includes(prefix + 'shared.mp4'), false, 'a path used by another Story is retained');
  assertEquals(deletedPaths.some((path) => path.includes('other-story-prefix')),
    false, 'snapshot entries outside this Story prefix are never deleted');
});

Deno.test('Cleanup rereads the live upload, discovers passthrough assets on every Mux page, and cancels only waiting uploads', async () => {
  const firstAssetPage = Array.from({ length: 100 }, (_, index) => ({
    id: 'synthetic-asset-' + index,
    passthrough: index === 0 ? storyId : 'another-synthetic-story',
  }));
  const secondAssetPage = [
    { id: 'synthetic-asset-last-page', passthrough: storyId },
  ];
  const { state, fetcher } = fixture({
    storagePages: [[]],
    muxAssets: [firstAssetPage, secondAssetPage],
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  assertEquals(state.liveUploadGets, 2);
  const liveUploadRead = state.calls.find(({ url }) => url.pathname === '/rest/v1/story_uploads');
  assertEquals(liveUploadRead?.url.searchParams.get('select'), 'bookshelf_id,mux_upload_id,mux_asset_id,mux_segment_count');
  const recordedAssetDelete = state.calls.findIndex(({ url, method }) =>
    url.pathname === '/video/v1/assets/snapshot-stale-asset' && method === 'DELETE');
  const fallbackSearch = state.calls.findIndex(({ url }) => url.pathname === '/video/v1/assets');
  assert(recordedAssetDelete >= 0 && recordedAssetDelete < fallbackSearch,
    'the recorded asset id is deleted before the passthrough search');
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets' && url.searchParams.get('page') === '1'), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets' && url.searchParams.get('page') === '2'), true);
  assertEquals(recordedAssetDelete >= 0, true, 'the recorded asset id is removed first');
  assertEquals(state.calls.some(({ url, method }) =>
    url.pathname === '/video/v1/uploads/snapshot-stale-upload' && method === 'GET'), true,
  'the recorded upload id is checked when it differs from the live id');
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets/live-asset-id' && url.search === ''), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets/upload-asset-id'), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets/synthetic-asset-last-page'), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets/synthetic-asset-0'), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/uploads/live-upload-id/cancel'), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), true);
});

Deno.test('A waiting upload is cancelled and resolved assets are deleted before passthrough search', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[]],
    liveUpload: { bookshelf_id: bookshelfId, mux_upload_id: 'live-upload-id', mux_asset_id: null },
    deletionMuxUploadId: null,
    muxUploadBody: { data: { asset_id: 'resolved-waiting-upload-asset', status: 'waiting' } },
    muxAssets: [[]],
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  const uploadGet = state.calls.findIndex(({ url, method }) =>
    url.pathname === '/video/v1/uploads/live-upload-id' && method === 'GET');
  const cancel = state.calls.findIndex(({ url, method }) =>
    url.pathname === '/video/v1/uploads/live-upload-id/cancel' && method === 'PUT');
  const resolvedAssetDelete = state.calls.findIndex(({ url, method }) =>
    url.pathname === '/video/v1/assets/resolved-waiting-upload-asset' && method === 'DELETE');
  const fallbackSearch = state.calls.findIndex(({ url }) => url.pathname === '/video/v1/assets');
  assert(uploadGet >= 0 && cancel > uploadGet && resolvedAssetDelete > cancel && fallbackSearch > resolvedAssetDelete,
    'the waiting upload is cancelled and known assets are deleted before the first list request');
});

Deno.test('An asset created during upload cancellation is reread and deleted', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[]],
    liveUpload: { bookshelf_id: bookshelfId, mux_upload_id: 'live-upload-id', mux_asset_id: null },
    deletionMuxUploadId: null,
    muxUploadBodies: [
      { data: { asset_id: null, status: 'waiting' } },
      { data: { asset_id: 'cancel-race-asset', status: 'asset_created' } },
    ],
    muxDeleteStatus: 404,
    muxAssets: [[]],
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  const uploadReads = state.calls.filter(({ url, method }) =>
    url.pathname === '/video/v1/uploads/live-upload-id' && method === 'GET');
  const cancel = state.calls.findIndex(({ url, method }) =>
    url.pathname === '/video/v1/uploads/live-upload-id/cancel' && method === 'PUT');
  const racedAssetDelete = state.calls.findIndex(({ url, method }) =>
    url.pathname === '/video/v1/assets/cancel-race-asset' && method === 'DELETE');
  const fallbackSearch = state.calls.findIndex(({ url }) => url.pathname === '/video/v1/assets');
  assertEquals(uploadReads.length, 2);
  assert(cancel >= 0 && racedAssetDelete > cancel && fallbackSearch > racedAssetDelete,
    'cleanup rereads the upload after cancellation and removes the newly attached asset');
});

Deno.test('Storage-only preview completes with no Mux tokens or ids', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[{ name: 'preview.mp4', id: 'synthetic-preview-object', metadata: { mimetype: 'video/mp4' } }]],
    liveUpload: null,
    deletionMuxAssetId: null,
    deletionMuxUploadId: null,
  });
  const env = { ...environment, MUX_TOKEN_ID: '', MUX_TOKEN_SECRET: '' };
  const response = await deletionHandler(fetcher, () => {}, env)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  assertEquals(state.calls.some(({ url }) => url.hostname === 'api.mux.com'), false);
  assertEquals(state.calls.some(({ url, method }) => url.pathname === '/storage/v1/object/story-media' && method === 'DELETE'), true);
});

Deno.test('Known Mux ids without tokens still delete Storage and fail without finishing', async () => {
  const { state, fetcher } = fixture({ storagePages: [[]] });
  const env = { ...environment, MUX_TOKEN_ID: '', MUX_TOKEN_SECRET: '' };
  const response = await deletionHandler(fetcher, () => {}, env)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 0, pending: 1, abandoned: 0, purged: 0 });
  assertEquals(state.failedCodes, ['mux_not_configured']);
  assertEquals(state.calls.some(({ url }) => url.hostname === 'api.mux.com'), false);
  const storageDelete = state.calls.findIndex(({ url, method }) =>
    url.pathname === '/storage/v1/object/story-media' && method === 'DELETE');
  const markFailed = state.calls.findIndex(({ url }) => url.pathname.endsWith('/mark_story_deletion_failed'));
  assert(storageDelete >= 0 && markFailed > storageDelete, 'owned Storage bytes are removed before Mux configuration failure');
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/mark_story_deletion_bytes_deleted')), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), false);
  assertEquals(state.status, 'failed');
});

Deno.test('Tombstone Mux ids are purged with tokens when uploads are on, off, or unset', async () => {
  const cases: Array<{ label: string; environment: Record<string, string> }> = [
    { label: 'on', environment: { MUX_UPLOAD_ENABLED: 'on' } },
    { label: 'off', environment: { MUX_UPLOAD_ENABLED: 'off' } },
    { label: 'unset', environment: {} },
  ];

  for (const testCase of cases) {
    const { state, fetcher } = fixture({
      storagePages: [[]],
      liveUpload: null,
      deletionMuxAssetId: 'synthetic-tombstone-asset',
      deletionMuxUploadId: 'synthetic-tombstone-upload',
      muxUploadBody: { data: { asset_id: 'synthetic-upload-asset', status: 'asset_created' } },
      muxAssets: [[]],
    });
    const env = { ...environment, ...testCase.environment };
    const response = await deletionHandler(fetcher, () => {}, env)(request({ action: 'sweep' }, {
      'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
    }));
    assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 }, testCase.label);
    const muxDeletes = state.calls.filter(({ url, method }) => url.hostname === 'api.mux.com' && method === 'DELETE')
      .map(({ url }) => url.pathname).sort();
    assertEquals(muxDeletes, [
      '/video/v1/assets/synthetic-tombstone-asset',
      '/video/v1/assets/synthetic-upload-asset',
    ].sort(), testCase.label + ' removes both recorded and upload-resolved assets');
  }
});

Deno.test('Tokens without Mux ids still run the fallback search', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[]],
    liveUpload: null,
    deletionMuxAssetId: null,
    deletionMuxUploadId: null,
    muxAssets: [[]],
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  assertEquals(state.calls.some(({ url, method }) => url.pathname === '/video/v1/assets' && method === 'GET'), true);
});

Deno.test('An unrecorded passthrough asset is deleted when tokens are present', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[]],
    liveUpload: null,
    deletionMuxAssetId: null,
    deletionMuxUploadId: null,
    muxAssets: [[{ id: 'synthetic-never-recorded-asset', passthrough: storyId }]],
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  assertEquals(state.calls.some(({ url, method }) =>
    url.pathname === '/video/v1/assets/synthetic-never-recorded-asset' && method === 'DELETE'), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets'), true);
});

Deno.test('Mux upload GET 404 and absent Storage objects are successful cleanup results', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[]],
    storageDeleteStatus: 404,
    liveUpload: { bookshelf_id: bookshelfId, mux_upload_id: 'live-upload-id', mux_asset_id: null },
    muxUploadGetStatus: 404,
    muxAssets: [[]],
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  assertEquals(state.failedCodes, []);
});

Deno.test('A provider failure releases the lease for retry and leaves Story metadata alone', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[]],
    liveUpload: { bookshelf_id: bookshelfId, mux_upload_id: 'live-upload-id', mux_asset_id: null },
    muxUploadGetStatus: 503,
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 0, pending: 1, abandoned: 0, purged: 0 });
  assertEquals(state.failedCodes, ['mux_5xx']);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/mark_story_deletion_bytes_deleted')), false);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/rest/v1/rpc/finish_story_deletion'), false);
  assertEquals(state.storyRowsTouched, false);
});

Deno.test('Purge uses the live upload shelf when the deleted Bookshelf differs', async () => {
  const { state, fetcher } = fixture({
    deletionBookshelfId: otherBookshelfId,
    mediaBookshelfIds: [bookshelfId],
    snapshotMediaPaths: [mediaPath],
    liveBookshelfId: bookshelfId,
    storagePages: [[{ name: '0000.mp4', id: 'synthetic-storage-a', metadata: { mimetype: 'video/mp4' } }]],
    muxAssets: [[]],
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  const listCalls = state.calls.filter(({ url }) => url.pathname === '/storage/v1/object/list/story-media');
  assertEquals(listCalls.length, 1);
  assertEquals(JSON.parse(listCalls[0].body ?? '{}').prefix, prefix,
    'storage listing uses upload shelf A rather than deleted-link shelf B');
  const storageDelete = state.calls.find(({ url, method }) =>
    url.pathname === '/storage/v1/object/story-media' && method === 'DELETE');
  assert((JSON.parse(storageDelete?.body ?? '{}').prefixes as string[]).includes(mediaPath),
    'the media object under A is deleted');
  const listed = state.calls.findIndex(({ url }) => url.pathname === '/storage/v1/object/list/story-media');
  const markedBytes = state.calls.findIndex(({ url }) => url.pathname.endsWith('/mark_story_deletion_bytes_deleted'));
  const finished = state.calls.findIndex(({ url }) => url.pathname.endsWith('/finish_story_deletion'));
  assert(listed >= 0 && markedBytes > listed && finished > markedBytes,
    'the row becomes done only after the upload shelf listing succeeds');
});

Deno.test('A failure listing any expected media shelf leaves the row failed, not done', async () => {
  const { state, fetcher } = fixture({
    deletionBookshelfId: otherBookshelfId,
    mediaBookshelfIds: [bookshelfId, otherBookshelfId],
    snapshotMediaPaths: [mediaPath],
    liveBookshelfId: bookshelfId,
    storagePages: [[{ name: '0000.mp4', id: 'synthetic-storage-a', metadata: { mimetype: 'video/mp4' } }]],
    storageListFailurePrefix: otherPrefix,
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 0, pending: 1, abandoned: 0, purged: 0 });
  const listCalls = state.calls.filter(({ url }) => url.pathname === '/storage/v1/object/list/story-media');
  assertEquals(listCalls.map(({ body }) => JSON.parse(body ?? '{}').prefix), [prefix, otherPrefix]);
  assertEquals(state.failedCodes, ['storage_5xx']);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/mark_story_deletion_bytes_deleted')), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), false);
  assertEquals(state.storyRowsTouched, false);
});

Deno.test('An unresolved media shelf with snapshot paths fails closed', async () => {
  const { state, fetcher } = fixture({
    deletionBookshelfId: otherBookshelfId,
    mediaBookshelfIds: [],
    snapshotMediaPaths: ['unresolved-shelf/' + storyId + '/0000.mp4'],
    liveUpload: null,
  });
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 0, pending: 1, abandoned: 0, purged: 0 });
  assertEquals(state.failedCodes, ['media_shelf_unresolved']);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/storage/v1/object/list/story-media'), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), false);
});

Deno.test('Mux verification catches assets shifted by deletion and restarts after each verification delete', async () => {
  const log: string[] = [];
  const assets = Array.from({ length: 1001 }, (_, index) => ({
    id: 'synthetic-asset-' + index,
    passthrough: index === 0 || index === 1000 ? storyId : 'another-synthetic-story',
  }));
  const { state, fetcher } = fixture({
    storagePages: [[]],
    liveUpload: null,
    deletionMuxAssetId: null,
    deletionMuxUploadId: null,
    snapshotMediaPaths: [],
    mediaBookshelfIds: [],
    muxAssets: [assets],
  });
  const handler = deletionHandler(fetcher, (message) => log.push(message));

  const firstResponse = await handler(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await firstResponse.json(), { status: 'swept', deleted: 0, pending: 1, abandoned: 0, purged: 0 });
  const searchPages = () => state.calls.filter(({ url }) => url.pathname === '/video/v1/assets')
    .map(({ url }) => url.searchParams.get('page'));
  assertEquals(searchPages(),
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  assertEquals(state.muxSearchPage, 11);
  assertEquals(state.calls.some(({ url, method }) =>
    url.pathname === '/video/v1/assets/synthetic-asset-0' && method === 'DELETE'), true);
  assertEquals(state.failedCodes, ['mux_search_continuing']);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/mark_story_deletion_bytes_deleted')), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), false);
  assertEquals(log.includes('[story-cleanup] mux_search_continuing deletion=' + deletionId +
    ' story=' + storyId + ' page=11'), true);

  const secondResponse = await handler(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await secondResponse.json(), { status: 'swept', deleted: 0, pending: 1, abandoned: 0, purged: 0 });
  assertEquals(searchPages().slice(10), ['11', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
  assertEquals(state.muxSearchPage, -10, 'the verification pass resumes from page 10');

  const thirdResponse = await handler(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await thirdResponse.json(), { status: 'swept', deleted: 0, pending: 1, abandoned: 0, purged: 0 });
  assertEquals(searchPages().slice(20), ['10']);
  assertEquals(state.muxSearchPage, -1, 'finding an asset in verification restarts from page 1');
  assertEquals(state.calls.some(({ url, method }) =>
    url.pathname === '/video/v1/assets/synthetic-asset-1000' && method === 'DELETE'), true,
  'the asset shifted to page 10 after the earlier delete is found and removed');

  const fourthResponse = await handler(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await fourthResponse.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  assertEquals(searchPages().slice(21), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/mark_story_deletion_bytes_deleted')), true);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), true);
});

Deno.test('Sweep reports abandoned rows and retained-row purge count', async () => {
  const log: string[] = [];
  const { state, fetcher } = fixture({
    claimRows: [deletion(anotherDeletionId)],
    abandonedIds: [deletionId],
    markFailedAbandoned: true,
    muxUploadGetStatus: 503,
    storagePages: [[]],
    purgeCount: 3,
  });
  const response = await deletionHandler(fetcher, (message) => log.push(message))(request({ action: 'sweep' }, {
    'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET,
  }));
  assertEquals(await response.json(), { status: 'swept', deleted: 0, pending: 0, abandoned: 2, purged: 3 });
  const purgeCall = state.calls.find(({ url }) => url.pathname.endsWith('/purge_story_deletions'));
  assert(purgeCall, 'the sweep calls purge_story_deletions');
  assertEquals(JSON.parse(purgeCall.body ?? '{}'), { older_than: '720 hours' });
  assertEquals(log.filter((message) => message.includes('abandoned deletion=')), [
    '[story-cleanup] abandoned deletion=' + deletionId,
    '[story-cleanup] abandoned deletion=' + anotherDeletionId,
  ]);
  assertEquals(state.failedCodes, ['mux_5xx']);
});

Deno.test('Sweep rejects a service-role bearer without the cron header', async () => {
  const { state, fetcher } = fixture();
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }, {
    authorization: 'Bearer ' + environment.SUPABASE_SERVICE_ROLE_KEY,
  }));
  assertEquals(response.status, 401);
  assertEquals(state.calls.length, 0);
});

Deno.test('Sweep fails closed when its cron secret is not configured', async () => {
  const { state, fetcher } = fixture();
  const env = { ...environment, STORY_CLEANUP_CRON_SECRET: '' };
  const response = await deletionHandler(fetcher, () => {}, env)(request({ action: 'sweep' }, {
    authorization: 'Bearer ' + environment.SUPABASE_SERVICE_ROLE_KEY,
  }));
  assertEquals(response.status, 503);
  assertEquals(state.calls.length, 0);
});

Deno.test('Story cleanup origin: STORY_CLEANUP_ALLOWED_ORIGIN, then MUX_UPLOAD_ALLOWED_ORIGIN, then the default; others stay 403', async () => {
  const preflight = async (extra: Record<string, string>, origin: string) =>
    (await createStoryCleanupHandler({ ...environment, ...extra })(new Request('https://edge.example.test/cleanup', {
      method: 'OPTIONS', headers: { origin },
    })));
  const defaultAllowed = await preflight({}, 'https://story.peaces.lol');
  assertEquals(defaultAllowed.status, 204);
  assertEquals(defaultAllowed.headers.get('access-control-allow-origin'), 'https://story.peaces.lol');
  const muxOrigin = await preflight({ MUX_UPLOAD_ALLOWED_ORIGIN: 'https://mux.example.test' }, 'https://mux.example.test');
  assertEquals(muxOrigin.status, 204);
  assertEquals(muxOrigin.headers.get('access-control-allow-origin'), 'https://mux.example.test');
  const own = { MUX_UPLOAD_ALLOWED_ORIGIN: 'https://mux.example.test', STORY_CLEANUP_ALLOWED_ORIGIN: 'https://own.example.test' };
  const ownAllowed = await preflight(own, 'https://own.example.test');
  assertEquals(ownAllowed.status, 204);
  assertEquals(ownAllowed.headers.get('access-control-allow-origin'), 'https://own.example.test');
  assertEquals((await preflight(own, 'https://mux.example.test')).status, 403);
  assertEquals((await preflight(own, 'https://story.peaces.lol')).status, 403);
});

const sweepRequest = () => request({ action: 'sweep' }, { 'x-story-cleanup-cron-secret': environment.STORY_CLEANUP_CRON_SECRET });

Deno.test('Cleanup deletes every Mux asset of a multi-segment reservation, cancelling waiting segment uploads', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[]],
    liveUpload: { bookshelf_id: bookshelfId, mux_upload_id: null, mux_asset_id: null, mux_segment_count: 3 },
    deletionMuxAssetId: null,
    deletionMuxUploadId: null,
    segments: [
      { mux_upload_id: 'segment-upload-0', mux_asset_id: 'segment-asset-0' },
      { mux_upload_id: 'segment-upload-1', mux_asset_id: null },
      { mux_upload_id: 'segment-upload-2', mux_asset_id: 'segment-asset-2' },
    ],
    muxUploadBodies: [
      { data: { asset_id: 'segment-asset-0', status: 'asset_created' } },
      { data: { asset_id: null, status: 'waiting' } },
      { data: { asset_id: null, status: 'waiting' } },
      { data: { asset_id: 'segment-asset-2', status: 'asset_created' } },
    ],
    muxAssets: [[
      { id: 'segment-asset-unrecorded', passthrough: storyId + ':1' },
      { id: 'other-story-asset', passthrough: 'another-synthetic-story:1' },
    ]],
  });
  const response = await deletionHandler(fetcher)(sweepRequest());
  assertEquals(await response.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  const deleted = state.calls.filter(({ method, url }) => method === 'DELETE' && url.pathname.startsWith('/video/v1/assets/'))
    .map(({ url }) => url.pathname.split('/').at(-1)).sort();
  assertEquals(deleted, ['segment-asset-0', 'segment-asset-2', 'segment-asset-unrecorded']);
  assertEquals(state.calls.some(({ url, method }) => url.pathname === '/video/v1/uploads/segment-upload-1/cancel' && method === 'PUT'), true,
    'a segment upload that never received its bytes is cancelled');
  assertEquals(state.calls.some(({ url, method }) => url.pathname.endsWith('/cancel') && url.pathname.includes('segment-upload-0') && method === 'PUT'), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), true);
});

Deno.test('A failed segment asset delete keeps the row retryable and never finishes the deletion', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[]],
    liveUpload: { bookshelf_id: bookshelfId, mux_upload_id: null, mux_asset_id: null, mux_segment_count: 2 },
    deletionMuxAssetId: null,
    deletionMuxUploadId: null,
    segments: [
      { mux_upload_id: 'segment-upload-0', mux_asset_id: 'segment-asset-0' },
      { mux_upload_id: 'segment-upload-1', mux_asset_id: 'segment-asset-1' },
    ],
    muxUploadBody: { data: { asset_id: null, status: 'asset_created' } },
    muxDeleteStatus: 503,
    muxAssets: [[]],
  });
  const response = await deletionHandler(fetcher)(sweepRequest());
  assertEquals(await response.json(), { status: 'swept', deleted: 0, pending: 1, abandoned: 0, purged: 0 });
  assertEquals(state.failedCodes, ['mux_5xx']);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/mark_story_deletion_bytes_deleted')), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), false);
});

Deno.test('Cleanup only reads the segment table for multi-segment reservations and fails closed when it errors', async () => {
  const legacy = fixture({ storagePages: [[]], muxAssets: [[]] });
  await deletionHandler(legacy.fetcher)(sweepRequest());
  assertEquals(legacy.state.calls.some(({ url }) => url.pathname === '/rest/v1/story_mux_segments'), false);

  const broken = fixture({
    storagePages: [[]], segmentsStatus: 500,
    liveUpload: { bookshelf_id: bookshelfId, mux_upload_id: null, mux_asset_id: null, mux_segment_count: 2 },
  });
  await deletionHandler(broken.fetcher)(sweepRequest());
  assertEquals(broken.state.failedCodes, ['database_5xx']);
  assertEquals(broken.state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), false);
});
