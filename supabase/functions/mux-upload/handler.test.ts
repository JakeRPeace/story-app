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

function uploadRequest(headers: Record<string, string> = {}): Request {
  return new Request('https://edge.example.test/mux-upload', {
    method: 'POST',
    headers: { authorization: 'Bearer synthetic-user-jwt', 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ bookshelfId, storyId }),
  });
}
/** Stubs everything up to the Mux create call and records its body; the create then fails with 502. */
function createCallRecorder(): { fetcher: typeof fetch; created: Array<Record<string, unknown>> } {
  const created: Array<Record<string, unknown>> = [];
  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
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
    if (url.pathname === '/rest/v1/stories') return new Response(JSON.stringify([]));
    if (url.hostname === 'api.mux.com' && init.method === 'POST') {
      created.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 500 });
    }
    throw new Error('Unexpected synthetic request to ' + url.pathname);
  };
  return { fetcher, created };
}

Deno.test('Mux upload creates test-mode assets unless MUX_TEST_MODE is exactly off', async () => {
  for (const [value, expected] of [[undefined, true], ['on', true], ['OFF', true], ['', true], ['off', false]] as const) {
    const { fetcher, created } = createCallRecorder();
    await createMuxUploadHandler({ ...environment, MUX_TEST_MODE: value }, fetcher)(uploadRequest());
    assertEquals(created.length, 1);
    assertEquals(created[0].test, expected, 'MUX_TEST_MODE=' + String(value));
  }
});

Deno.test('Mux upload project allowlist defaults to the current project, is overridable, and fails closed when empty', async () => {
  const run = async (refs: string | undefined, url = environment.SUPABASE_URL) => {
    const { fetcher } = createCallRecorder();
    return (await createMuxUploadHandler(
      { ...environment, SUPABASE_URL: url, MUX_UPLOAD_ALLOWED_PROJECT_REFS: refs }, fetcher,
    )(uploadRequest())).status;
  };
  const otherUrl = 'https://syntheticprojectref.supabase.co';
  assertEquals(await run(undefined), 502, 'default ref is still accepted (reaches the Mux call)');
  assertEquals(await run(undefined, otherUrl), 403, 'other project is rejected by default');
  assertEquals(await run('syntheticprojectref, another', otherUrl), 502, 'configured ref is accepted');
  assertEquals(await run('syntheticprojectref', environment.SUPABASE_URL), 403, 'default ref is replaced when configured');
  assertEquals(await run('', environment.SUPABASE_URL), 403, 'empty value fails closed');
  assertEquals(await run(' , ', otherUrl), 403, 'blank entries fail closed');
});

/** Records the body sent to prepare_mux_story_upload; stops at the (failing) Mux create call. */
function prepareRecorder(): { fetcher: typeof fetch; prepared: Array<Record<string, unknown>>; calls: string[] } {
  const prepared: Array<Record<string, unknown>> = [];
  const calls: string[] = [];
  const base = createCallRecorder().fetcher;
  const fetcher: typeof fetch = (input, init = {}) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    if (url.pathname === '/rest/v1/rpc/prepare_mux_story_upload') prepared.push(JSON.parse(String(init.body)));
    return base(input, init);
  };
  return { fetcher, prepared, calls };
}
function requestWith(extra: Record<string, unknown>): Request {
  return new Request('https://edge.example.test/mux-upload', {
    method: 'POST',
    headers: { authorization: 'Bearer synthetic-user-jwt', 'content-type': 'application/json' },
    body: JSON.stringify({ bookshelfId, storyId, ...extra }),
  });
}

Deno.test('Mux upload forwards the Book/Personal selection to the prepare RPC only when present', async () => {
  const none = prepareRecorder();
  await createMuxUploadHandler(environment, none.fetcher)(requestWith({}));
  assertEquals(none.prepared, [{
    target_upload_id: storyId, target_bookshelf_ids: [bookshelfId], target_story_title: null,
  }], 'a request without a selection keeps the original RPC body');

  const book = prepareRecorder();
  await createMuxUploadHandler(environment, book.fetcher)(requestWith({
    storyTitle: 'Synthetic title', storyType: 'book-reading', bookTitle: 'Synthetic Book', author: 'Sample Author', prompt: null,
  }));
  assertEquals(book.prepared, [{
    target_upload_id: storyId, target_bookshelf_ids: [bookshelfId], target_story_title: 'Synthetic title',
    target_story_type: 'book-reading', target_book_title: 'Synthetic Book', target_author: 'Sample Author', target_prompt: null,
  }]);

  const personal = prepareRecorder();
  await createMuxUploadHandler(environment, personal.fetcher)(requestWith({ storyType: 'personal', prompt: 'A synthetic prompt' }));
  assertEquals(personal.prepared, [{
    target_upload_id: storyId, target_bookshelf_ids: [bookshelfId], target_story_title: null,
    target_story_type: 'personal', target_book_title: null, target_author: null, target_prompt: 'A synthetic prompt',
  }]);
});

Deno.test('Mux upload rejects malformed selection fields and cover URLs or notes before any network call', async () => {
  for (const extra of [
    { storyType: 'podcast' }, { storyType: 7 }, { bookTitle: 5 }, { author: ['x'] }, { prompt: { text: 'x' } },
    { bookTitle: 'x'.repeat(1001) }, { coverUrl: 'https://covers.example.test/a.png' }, { note: 'Synthetic note' },
  ]) {
    const recorder = prepareRecorder();
    const response = await createMuxUploadHandler(environment, recorder.fetcher)(requestWith(extra));
    assertEquals(response.status, 400, JSON.stringify(extra));
    assertEquals(recorder.calls, [], 'invalid bodies never reach authorization, the database or Mux');
  }
});
