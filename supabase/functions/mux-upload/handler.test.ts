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

Deno.test('Mux upload forwards storyNote to prepare RPC without sending it to Mux', async () => {
  const prepared: Array<Record<string, unknown>> = [];
  const base = createCallRecorder();
  const fetcher: typeof fetch = (input, init = {}) => {
    const url = new URL(String(input));
    if (url.pathname === '/rest/v1/rpc/prepare_mux_story_upload') prepared.push(JSON.parse(String(init.body)));
    return base.fetcher(input, init);
  };
  const response = await createMuxUploadHandler(environment, fetcher)(requestWith({
    storyTitle: 'Synthetic title',
    storyNote: '  Synthetic note for listener  ',
  }));
  assertEquals(response.status, 502);
  assertEquals(prepared, [{
    target_upload_id: storyId,
    target_bookshelf_ids: [bookshelfId],
    target_story_title: 'Synthetic title',
    target_story_note: 'Synthetic note for listener',
  }]);
  assertEquals(base.created.length, 1);
  assertEquals(JSON.stringify(base.created).includes('Synthetic note for listener'), false);
});

Deno.test('Mux upload rejects malformed selection fields, cover URLs, unknown note key, or overlong storyNote before any network call', async () => {
  for (const extra of [
    { storyType: 'podcast' }, { storyType: 7 }, { bookTitle: 5 }, { author: ['x'] }, { prompt: { text: 'x' } },
    { bookTitle: 'x'.repeat(1001) }, { coverUrl: 'https://covers.example.test/a.png' }, { note: 'Synthetic note' },
    { storyNote: 42 }, { storyNote: 'x'.repeat(1001) },
  ]) {
    const recorder = prepareRecorder();
    const response = await createMuxUploadHandler(environment, recorder.fetcher)(requestWith(extra));
    assertEquals(response.status, 400, JSON.stringify(extra));
    assertEquals(recorder.calls, [], 'invalid bodies never reach authorization, the database or Mux');
  }
});

type FakeSegment = {
  story_id: string; segment_index: number; mux_upload_id: string; mux_asset_id: string | null;
  status: 'waiting' | 'ready' | 'errored';
};
/** In-memory reservation, segment table and Mux; records every call. */
function segmentFixture(initial: FakeSegment[] = [], muxUploads: Record<string, Record<string, unknown>> = {}) {
  const state = {
    segments: new Map<number, FakeSegment>(initial.map((segment) => [segment.segment_index, segment])),
    uploads: new Map<string, Record<string, unknown>>(Object.entries(muxUploads)),
    created: [] as Array<{ key: string | null; passthrough: string; uploadId: string }>,
    prepared: [] as Array<Record<string, unknown>>,
    reservationPatches: [] as Array<Record<string, unknown>>,
    cancelled: [] as string[],
    calls: [] as string[],
    counter: 0,
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const headers = new Headers(init.headers);
    state.calls.push(`${method} ${url.pathname}`);
    if (url.pathname === '/auth/v1/user') return json({ id: readerId });
    if (url.pathname === '/rest/v1/rpc/prepare_mux_story_upload') {
      state.prepared.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/rest/v1/stories') return json([]);
    if (url.pathname === '/rest/v1/story_uploads') {
      if (method === 'PATCH') {
        assertEquals(headers.get('authorization'), 'Bearer synthetic-service-role-key');
        state.reservationPatches.push({ filter: url.searchParams.get('mux_status'), ...JSON.parse(String(init.body)) });
        return json([{ id: storyId, reader_id: readerId, mux_upload_id: null, mux_asset_id: null, mux_status: 'waiting' }]);
      }
      if (url.searchParams.get('select') === 'id,reader_id,mux_upload_id,mux_asset_id,mux_status') {
        return json([{ id: storyId, reader_id: readerId, mux_upload_id: null, mux_asset_id: null, mux_status: 'waiting' }]);
      }
      return json([{
        id: storyId, reader_id: readerId, bookshelf_id: bookshelfId, expires_at: new Date(Date.now() + 60_000).toISOString(),
      }]);
    }
    if (url.pathname === '/rest/v1/story_mux_segments') {
      // Only the service role may touch segment state.
      assertEquals(headers.get('authorization'), 'Bearer synthetic-service-role-key');
      assertEquals(headers.get('apikey'), 'synthetic-service-role-key');
      const index = Number((url.searchParams.get('segment_index') ?? '').replace('eq.', ''));
      if (method === 'GET') {
        assertEquals(url.searchParams.get('story_id'), `eq.${storyId}`);
        const row = state.segments.get(index);
        return json(row ? [row] : []);
      }
      if (method === 'POST') {
        assertEquals(headers.get('prefer'), 'resolution=ignore-duplicates,return=representation');
        const row = JSON.parse(String(init.body));
        if (state.segments.has(row.segment_index)) return json([], 201);
        const created = { mux_asset_id: null, status: 'waiting', ...row } as FakeSegment;
        state.segments.set(row.segment_index, created);
        return json([created], 201);
      }
      if (method === 'PATCH') {
        const row = state.segments.get(index);
        if (!row || `eq.${row.mux_upload_id}` !== url.searchParams.get('mux_upload_id')) return json([]);
        Object.assign(row, JSON.parse(String(init.body)));
        return json([row]);
      }
    }
    if (url.hostname === 'api.mux.com') {
      if (method === 'POST') {
        const body = JSON.parse(String(init.body));
        const key = headers.get('idempotency-key');
        const passthrough = body.new_asset_settings.passthrough as string;
        const existing = state.created.find((entry) => entry.key === key);
        const uploadId = existing?.uploadId ?? `synthetic-upload-${state.counter += 1}`;
        if (!existing) state.created.push({ key, passthrough, uploadId });
        const upload = { id: uploadId, url: `https://uploads.example.test/${uploadId}`, status: 'waiting' };
        state.uploads.set(uploadId, upload);
        return json({ data: upload });
      }
      if (method === 'PUT') { state.cancelled.push(url.pathname); return new Response(null, { status: 200 }); }
      const id = decodeURIComponent(url.pathname.split('/').at(-1) ?? '');
      const upload = state.uploads.get(id);
      return upload ? json({ data: upload }) : new Response(null, { status: 404 });
    }
    throw new Error('Unexpected synthetic request to ' + url.pathname);
  };
  const call = (segmentCount: number | undefined, segmentIndex: number | undefined) =>
    createMuxUploadHandler(environment, fetcher, () => {})(new Request('https://edge.example.test/mux-upload', {
      method: 'POST',
      headers: { authorization: 'Bearer synthetic-user-jwt', 'content-type': 'application/json' },
      body: JSON.stringify({
        bookshelfId, storyId,
        ...(segmentCount === undefined ? {} : { segmentCount }),
        ...(segmentIndex === undefined ? {} : { segmentIndex }),
      }),
    }));
  return { state, call };
}

Deno.test('Mux upload creates one upload per segment with the <storyId>:<index> passthrough', async () => {
  const { state, call } = segmentFixture();
  for (let index = 0; index < 3; index += 1) {
    const response = await call(3, index);
    assertEquals(response.status, 201);
    assertEquals(await response.json(), {
      uploadId: `synthetic-upload-${index + 1}`, url: `https://uploads.example.test/synthetic-upload-${index + 1}`,
    });
  }
  assertEquals(state.created.map((entry) => [entry.key, entry.passthrough]), [
    [`story-upload-${storyId}-seg-0`, `${storyId}:0`],
    [`story-upload-${storyId}-seg-1`, `${storyId}:1`],
    [`story-upload-${storyId}-seg-2`, `${storyId}:2`],
  ]);
  assertEquals(state.prepared.map((body) => body.target_segment_count), [3, 3, 3]);
  assertEquals([...state.segments.values()].map((row) => [row.segment_index, row.mux_upload_id]), [
    [0, 'synthetic-upload-1'], [1, 'synthetic-upload-2'], [2, 'synthetic-upload-3'],
  ]);
});

Deno.test('Mux upload reuses a waiting segment upload and reports a ready one as already uploaded', async () => {
  const { state, call } = segmentFixture([
    { story_id: storyId, segment_index: 0, mux_upload_id: 'synthetic-upload-a', mux_asset_id: 'synthetic-asset-a', status: 'ready' },
    { story_id: storyId, segment_index: 1, mux_upload_id: 'synthetic-upload-b', mux_asset_id: null, status: 'waiting' },
  ], {
    'synthetic-upload-a': { id: 'synthetic-upload-a', asset_id: 'synthetic-asset-a', status: 'asset_created' },
    'synthetic-upload-b': { id: 'synthetic-upload-b', url: 'https://uploads.example.test/b', status: 'waiting' },
  });
  const ready = await call(2, 0);
  assertEquals(ready.status, 200);
  assertEquals(await ready.json(), { uploadId: 'synthetic-upload-a', assetId: 'synthetic-asset-a' });
  const waiting = await call(2, 1);
  assertEquals(waiting.status, 201);
  assertEquals(await waiting.json(), { uploadId: 'synthetic-upload-b', url: 'https://uploads.example.test/b' });
  assertEquals(state.created.length, 0, 'retries never create a second upload for a live segment');
});

Deno.test('Mux upload replaces only a failed segment upload and reopens the reservation', async () => {
  const { state, call } = segmentFixture([
    { story_id: storyId, segment_index: 1, mux_upload_id: 'synthetic-upload-old', mux_asset_id: 'synthetic-asset-old', status: 'errored' },
  ], { 'synthetic-upload-old': { id: 'synthetic-upload-old', asset_id: 'synthetic-asset-old', status: 'asset_created' } });
  const response = await call(2, 1);
  assertEquals(response.status, 201);
  assertEquals(state.created.map((entry) => [entry.key, entry.passthrough]), [
    [`story-upload-${storyId}-seg-1-retry-synthetic-upload-old`, `${storyId}:1`],
  ]);
  const row = state.segments.get(1)!;
  assertEquals([row.mux_upload_id, row.mux_asset_id, row.status], ['synthetic-upload-1', null, 'waiting']);
  assertEquals(state.reservationPatches, [{ filter: 'eq.errored', mux_status: 'waiting' }]);
});

Deno.test('Mux upload validates segment fields and keeps the old request shape without them', async () => {
  for (const [count, index] of [[0, 0], [21, 0], [3, 3], [3, -1], [1.5, 0], [3, undefined], [undefined, 0]] as const) {
    const { state, call } = segmentFixture();
    assertEquals((await call(count, index)).status, 400, JSON.stringify([count, index]));
    assertEquals(state.calls, [], 'invalid segment fields are rejected before any request');
  }
  const { state, call } = segmentFixture();
  const response = await call(undefined, undefined);
  assertEquals(response.status, 502, 'the single-asset path is taken (this fixture does not model its reservation binding)');
  assertEquals(state.prepared[0], {
    target_upload_id: storyId, target_bookshelf_ids: [bookshelfId], target_story_title: null,
  });
  assertEquals(state.calls.some((entry) => entry.includes('story_mux_segments')), false);
});
