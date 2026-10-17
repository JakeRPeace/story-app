import { createStoryCleanupHandler } from './handler.ts';

function assert(condition: unknown, message = 'Assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}
function assertEquals(actual: unknown, expected: unknown, message = ''): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(message || `Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  }
}

const storyId = '20000000-0000-4000-8000-000000000020';
const deletionId = '20000000-0000-4000-8000-000000000030';
const readerId = '20000000-0000-4000-8000-000000000002';
const mediaPath = '20000000-0000-4000-8000-000000000010/20000000-0000-4000-8000-000000000020/0000.mp4';
const environment = {
  SUPABASE_URL: 'https://synthetic.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
  MUX_TOKEN_ID: 'test-mux-id',
  MUX_TOKEN_SECRET: 'test-mux-secret',
  STORY_CLEANUP_CRON_SECRET: 'test-cron-secret',
};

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

function fixture(options: { storageStatus?: number; muxStatus?: number; muxUploadStatus?: number; mediaPaths?: string[] } = {}) {
  const state = {
    status: 'pending',
    calls: [] as Array<{ url: URL; method: string; body?: string; headers: Headers }>,
    failedCodes: [] as string[],
  };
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
      return jsonResponse([{
        id: deletionId,
        story_id: storyId,
        status: state.status,
        media_paths: options.mediaPaths ?? [mediaPath],
        mux_asset_id: 'test-asset-id',
        mux_upload_id: 'test-upload-id',
      }]);
    }
    if (url.pathname === '/storage/v1/object/story-media') {
      assertEquals(method, 'DELETE');
      assertEquals(headers.get('authorization'), `Bearer ${environment.SUPABASE_SERVICE_ROLE_KEY}`);
      return new Response(null, { status: options.storageStatus ?? 200 });
    }
    if (url.hostname === 'api.mux.com') {
      assertEquals(headers.get('authorization'), `Basic ${btoa(`${environment.MUX_TOKEN_ID}:${environment.MUX_TOKEN_SECRET}`)}`);
      return new Response(null, { status: url.pathname.includes('/uploads/') ? options.muxUploadStatus ?? options.muxStatus ?? 200 : options.muxStatus ?? 200 });
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.split('/').at(-1);
      if (name === 'mark_story_deletion_bytes_deleted') state.status = 'bytes_deleted';
      if (name === 'finish_story_deletion') state.status = 'done';
      if (name === 'mark_story_deletion_failed') state.failedCodes.push(JSON.parse(body ?? '{}').code);
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected test URL ${url.pathname}`);
  };
  return { state, fetcher };
}

function deletionHandler(fetcher: typeof fetch) {
  return createStoryCleanupHandler(environment, fetcher, () => {});
}

Deno.test('Mux 404 and missing Storage objects are successful deletion results', async () => {
  const { state, fetcher } = fixture({ storageStatus: 404, muxStatus: 404 });
  const response = await deletionHandler(fetcher)(request({ action: 'delete', storyId }, { authorization: 'Bearer test-user-jwt' }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { status: 'deleted' });
  assertEquals(state.status, 'done');
  assertEquals(state.failedCodes, []);
});

Deno.test('Storage 5xx is queued as failed and never finishes metadata deletion', async () => {
  const { state, fetcher } = fixture({ storageStatus: 503 });
  const response = await deletionHandler(fetcher)(request({ action: 'delete', storyId }, { authorization: 'Bearer test-user-jwt' }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { status: 'pending' });
  assertEquals(state.failedCodes, ['storage_5xx']);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/rest/v1/rpc/finish_story_deletion'), false);
  assertEquals(state.status, 'pending');
});

Deno.test('Mux 5xx is queued as failed and never finishes metadata deletion', async () => {
  const { state, fetcher } = fixture({ muxStatus: 503 });
  const response = await deletionHandler(fetcher)(request({ action: 'delete', storyId }, { authorization: 'Bearer test-user-jwt' }));
  assertEquals(await response.json(), { status: 'pending' });
  assertEquals(state.failedCodes, ['mux_5xx']);
  assertEquals(state.calls.some(({ url }) => url.pathname === '/rest/v1/rpc/finish_story_deletion'), false);
});

Deno.test('Storage and Mux deletion complete before metadata finalization', async () => {
  const { state, fetcher } = fixture();
  const response = await deletionHandler(fetcher)(request({ action: 'delete', storyId }, { authorization: 'Bearer test-user-jwt' }));
  assertEquals(await response.json(), { status: 'deleted' });
  const storageIndex = state.calls.findIndex(({ url }) => url.pathname === '/storage/v1/object/story-media');
  const assetIndex = state.calls.findIndex(({ url }) => url.pathname === '/video/v1/assets/test-asset-id');
  const uploadIndex = state.calls.findIndex(({ url }) => url.pathname === '/video/v1/uploads/test-upload-id/cancel');
  const bytesIndex = state.calls.findIndex(({ url }) => url.pathname.endsWith('/mark_story_deletion_bytes_deleted'));
  const finishIndex = state.calls.findIndex(({ url }) => url.pathname.endsWith('/finish_story_deletion'));
  assert(storageIndex >= 0 && assetIndex > storageIndex && uploadIndex > assetIndex);
  assert(bytesIndex > uploadIndex && finishIndex > bytesIndex);
  assertEquals(state.calls[assetIndex].method, 'DELETE');
  assertEquals(state.calls[uploadIndex].method, 'PUT');
});

Deno.test('An already-created Mux upload may reject cancellation after its asset is deleted', async () => {
  const { state, fetcher } = fixture({ muxUploadStatus: 400 });
  const response = await deletionHandler(fetcher)(request({ action: 'delete', storyId }, { authorization: 'Bearer test-user-jwt' }));
  assertEquals(await response.json(), { status: 'deleted' });
  assertEquals(state.status, 'done');
  assertEquals(state.failedCodes, []);
});

Deno.test('Sweep rejects requests without the cron secret or service bearer', async () => {
  const { state, fetcher } = fixture();
  const response = await deletionHandler(fetcher)(request({ action: 'sweep' }));
  assertEquals(response.status, 401);
  assertEquals(state.calls.length, 0);
});

Deno.test('Repeated delete request is idempotent after completion', async () => {
  const { state, fetcher } = fixture();
  const handler = deletionHandler(fetcher);
  const first = await handler(request({ action: 'delete', storyId }, { authorization: 'Bearer test-user-jwt' }));
  const callsAfterFirst = state.calls.length;
  const second = await handler(request({ action: 'delete', storyId }, { authorization: 'Bearer test-user-jwt' }));
  assertEquals(await first.json(), { status: 'deleted' });
  assertEquals(await second.json(), { status: 'deleted' });
  assertEquals(state.calls.filter(({ url }) => url.pathname === '/storage/v1/object/story-media').length, 1);
  assertEquals(state.calls.length - callsAfterFirst, 3, 'retry validates the user, repeats the RPC, and reads the completed tombstone');
  assert(state.status === 'done');
});
