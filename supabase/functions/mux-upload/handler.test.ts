import { createMuxUploadHandler } from './handler.ts';

function assert(condition: unknown, message = 'Assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}
function assertEquals(actual: unknown, expected: unknown, message = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(message || 'Expected ' + JSON.stringify(expected) + ', received ' + JSON.stringify(actual));
  }
}

const bookshelfId = '20000000-0000-4000-8000-000000000010';
const storyId = '20000000-0000-4000-8000-000000000020';
const readerId = '20000000-0000-4000-8000-000000000002';
const environment = {
  MUX_UPLOAD_ENABLED: 'on',
  MUX_TOKEN_ID: 'synthetic-mux-id',
  MUX_TOKEN_SECRET: 'synthetic-mux-secret',
  SUPABASE_URL: 'https://rpnvfmdaceodbcvysdra.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'synthetic-publishable-key',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key',
};

Deno.test('Mux upload passthrough is the reservation id and failed final recheck cancels the new upload', async () => {
  const calls: Array<{ url: URL; method: string; body?: string; publishedAtCall: boolean }> = [];
  const logs: string[] = [];
  let published = false;
  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? init.body : undefined;
    calls.push({ url, method, body, publishedAtCall: published });

    if (url.pathname === '/auth/v1/user') return new Response(JSON.stringify({ id: readerId }));
    if (url.pathname === '/rest/v1/rpc/prepare_mux_story_upload') return new Response(null, { status: 204 });
    if (url.pathname === '/rest/v1/story_uploads') {
      if (url.searchParams.get('select') === 'id,reader_id,mux_upload_id,mux_asset_id,mux_status') {
        return new Response(JSON.stringify([{
          id: storyId, reader_id: readerId, mux_upload_id: null, mux_asset_id: null, mux_status: 'waiting',
        }]));
      }
      return new Response(JSON.stringify([{
        id: storyId, reader_id: readerId, bookshelf_id: bookshelfId,
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      }]));
    }
    if (url.pathname === '/rest/v1/stories') {
      return new Response(JSON.stringify(published ? [{ id: storyId }] : []));
    }
    if (url.hostname === 'api.mux.com' && method === 'POST') {
      const requestBody = JSON.parse(body ?? '{}');
      assertEquals(requestBody.new_asset_settings.passthrough, storyId, 'Mux receives the reservation id only');
      published = true;
      return new Response(JSON.stringify({
        data: { id: 'synthetic-upload-id', url: 'https://uploads.example.test/synthetic' },
      }));
    }
    if (url.hostname === 'api.mux.com' && method === 'PUT') {
      assertEquals(url.pathname, '/video/v1/uploads/synthetic-upload-id/cancel');
      return new Response(null, { status: 503 });
    }
    throw new Error('Unexpected synthetic request to ' + url.pathname);
  };
  const request = new Request('https://edge.example.test/mux-upload', {
    method: 'POST',
    headers: { authorization: 'Bearer synthetic-user-jwt', 'content-type': 'application/json' },
    body: JSON.stringify({ bookshelfId, storyId }),
  });
  const response = await createMuxUploadHandler(environment, fetcher, (message) => logs.push(message))(request);
  assertEquals(response.status, 409);
  assertEquals(await response.json(), { error: 'Story has already been published' });
  const createIndex = calls.findIndex(({ url, method }) => url.hostname === 'api.mux.com' && method === 'POST');
  const failedRecheckIndex = calls.findIndex(({ url, method, publishedAtCall }) =>
    url.pathname === '/rest/v1/stories' && method === 'GET' && publishedAtCall);
  const cancelIndex = calls.findIndex(({ url, method }) => method === 'PUT');
  assert(createIndex >= 0 && failedRecheckIndex > createIndex && cancelIndex > failedRecheckIndex);
  assertEquals(logs, ['[mux-upload] cancel_failed story=' + storyId + ' upload=synthetic-upload-id'],
    'cancellation logs contain only ids and a short code');
});
