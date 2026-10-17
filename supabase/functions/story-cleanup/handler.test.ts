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
const prefix = bookshelfId + '/' + storyId + '/';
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
function deletion(id = deletionId, status = 'pending') {
  return {
    id,
    story_id: storyId,
    bookshelf_id: bookshelfId,
    status,
    media_paths: [mediaPath, prefix + 'snapshot-orphan.mp4', 'other-story-prefix/0000.mp4'],
    mux_asset_id: 'snapshot-stale-asset',
    mux_upload_id: 'snapshot-stale-upload',
    requested_at: requestedAt,
    claimed_at: null,
    lease_until: null,
  };
}
function fixture(options: {
  storagePages?: unknown[][];
  storageListStatus?: number;
  storageDeleteStatus?: number;
  sharedPaths?: string[];
  liveUpload?: { mux_upload_id: string | null; mux_asset_id: string | null } | null;
  muxUploadBody?: unknown;
  muxUploadGetStatus?: number;
  muxAssets?: unknown[][];
  muxAssetListStatus?: number;
  muxDeleteStatus?: number;
  muxCancelStatus?: number;
  claimRows?: unknown[];
  abandonedIds?: string[];
  markFailedAbandoned?: boolean;
  purgeCount?: number;
  activeLease?: string | null;
} = {}) {
  const state = {
    status: 'pending',
    attempts: 0,
    storyRowsTouched: false,
    abandonCalls: 0,
    calls: [] as Array<{ url: URL; method: string; body?: string; headers: Headers }>,
    failedCodes: [] as string[],
    liveUploadGets: 0,
  };
  const currentDeletion = () => ({
    ...deletion(),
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
        ? [{ mux_upload_id: 'live-upload-id', mux_asset_id: 'live-asset-id' }]
        : options.liveUpload ? [options.liveUpload] : []);
    }
    if (url.pathname === '/storage/v1/object/list/story-media') {
      assertEquals(method, 'POST');
      assertEquals(headers.get('authorization'), 'Bearer ' + environment.SUPABASE_SERVICE_ROLE_KEY);
      const inputBody = JSON.parse(body ?? '{}');
      assertEquals(inputBody.prefix, prefix);
      assertEquals(inputBody.limit, 100);
      const offset = inputBody.offset ?? 0;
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
          return jsonResponse(options.muxUploadBody ?? { data: { asset_id: 'upload-asset-id', status: 'asset_created' } },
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
        const rows = options.muxAssets?.[page - 1] ?? [];
        return jsonResponse({ data: rows, pagination: { total_pages: options.muxAssets?.length ?? 1 } });
      }
      assertEquals(method, 'DELETE');
      return new Response(null, { status: options.muxDeleteStatus ?? 200 });
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.split('/').at(-1);
      if (name === 'shared_story_media_paths') return jsonResponse(options.sharedPaths ?? []);
      if (name === 'claim_story_deletion') {
        state.attempts += 1;
        return jsonResponse([]);
      }
      if (name === 'claim_story_deletions') return jsonResponse(options.claimRows ?? [deletion()]);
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
function deletionHandler(fetcher: typeof fetch, logger: (message: string) => void = () => {}) {
  return createStoryCleanupHandler(environment, fetcher, logger);
}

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
  assertEquals(state.liveUploadGets, 1);
  const liveUploadRead = state.calls.find(({ url }) => url.pathname === '/rest/v1/story_uploads');
  assertEquals(liveUploadRead?.url.searchParams.get('select'), 'mux_upload_id,mux_asset_id');
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets' && url.searchParams.get('page') === '1'), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets' && url.searchParams.get('page') === '2'), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets/snapshot-stale-asset'), false,
    'the snapshot asset id is ignored');
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets/snapshot-stale-upload'), false,
    'the snapshot upload id is ignored');
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets/live-asset-id' && url.search === ''), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets/upload-asset-id'), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets/synthetic-asset-last-page'), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/assets/synthetic-asset-0'), true);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/video/v1/uploads/live-upload-id/cancel'), false);
  assertEquals(state.calls.some(({ url }) => url.pathname.endsWith('/finish_story_deletion')), true);
});

Deno.test('A waiting upload is cancelled after asset lookup', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[]],
    liveUpload: { mux_upload_id: 'live-upload-id', mux_asset_id: null },
    muxUploadBody: { data: { status: 'waiting' } },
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
  assert(uploadGet >= 0 && cancel > uploadGet);
});

Deno.test('Mux upload GET 404 and absent Storage objects are successful cleanup results', async () => {
  const { state, fetcher } = fixture({
    storagePages: [[]],
    storageDeleteStatus: 404,
    liveUpload: { mux_upload_id: 'live-upload-id', mux_asset_id: null },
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
    liveUpload: { mux_upload_id: 'live-upload-id', mux_asset_id: null },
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
  assertEquals(log.filter((message) => message.includes('abandoned deletion=')), [
    '[story-cleanup] abandoned deletion=' + deletionId,
    '[story-cleanup] abandoned deletion=' + anotherDeletionId,
  ]);
  assertEquals(state.failedCodes, ['mux_5xx']);
});

Deno.test('Sweep rejects requests without the cron secret or service bearer', async () => {
  const { state, fetcher } = fixture();
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }));
  assertEquals(response.status, 401);
  assertEquals(state.calls.length, 0);
});
