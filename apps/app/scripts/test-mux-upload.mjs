import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'mux-upload-stub-'));
try {
  const compile = (source) => ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const serverSource = await readFile(new URL('../../../supabase/functions/mux-upload/handler.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'handler.mjs'), compile(serverSource));
  const { createMuxUploadHandler } = await import(pathToFileURL(join(directory, 'handler.mjs')));

  // TEST DATA ONLY. Real process.env credentials are never read by this suite.
  const input = {
    bookshelfId: '20000000-0000-4000-8000-000000000010',
    storyId: '20000000-0000-4000-8000-000000000020',
  };
  const readerId = '20000000-0000-4000-8000-000000000002';
  const environment = {
    MUX_UPLOAD_ENABLED: 'on', MUX_TOKEN_ID: 'test-only-id', MUX_TOKEN_SECRET: 'test-only-secret',
    SUPABASE_URL: 'https://rpnvfmdaceodbcvysdra.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-only-public-key',
    SUPABASE_SERVICE_ROLE_KEY: 'test-only-service-key',
  };
  const request = (body = input, headers = {}, method = 'POST') => new Request('https://edge.example.com/mux-upload', {
    method,
    headers: { authorization: 'Bearer test-only-jwt', 'content-type': 'application/json', ...headers },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
  const neverFetch = () => { throw new Error('Unexpected network request'); };
  assert.equal((await createMuxUploadHandler({}, neverFetch)(request())).status, 501);
  assert.equal((await createMuxUploadHandler({ ...environment, MUX_UPLOAD_ENABLED: undefined }, neverFetch)(request())).status, 501);
  for (const name of ['MUX_TOKEN_ID', 'MUX_TOKEN_SECRET', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) {
    assert.equal((await createMuxUploadHandler({ ...environment, [name]: undefined }, neverFetch)(request())).status, 501);
  }
  for (const url of ['https://other-project.supabase.co', 'https://rpnvfmdaceodbcvysdra.example.com',
    'https://rpnvfmdaceodbcvysdra.supabase.co.untrusted.example.com', 'http://rpnvfmdaceodbcvysdra.supabase.co',
    'http://localhost:54321']) {
    const denied = await createMuxUploadHandler({ ...environment, SUPABASE_URL: url }, neverFetch)(request());
    assert.equal(denied.status, 403, 'the server project gate rejects non-allowlisted hosts before any network access');
  }
  assert.equal((await createMuxUploadHandler({ ...environment, SUPABASE_URL: 'invalid-url' }, neverFetch)(request())).status, 501);
  const handler = createMuxUploadHandler(environment, neverFetch);
  assert.equal((await handler(request(input, { authorization: '' }))).status, 401);
  assert.equal((await handler(request(input, { origin: 'https://untrusted.example.com' }))).status, 403);
  assert.equal((await handler(request(undefined, {}, 'GET'))).status, 405);
  const preflight = await handler(request(undefined, { origin: 'https://story.peaces.lol' }, 'OPTIONS'));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://story.peaces.lol');
  for (const body of [null, {}, { ...input, storyId: 'not-an-id' }, { ...input, title: 'Synthetic family text' },
    { ...input, note: 'Synthetic note' }, { ...input, name: 'Test Person' }]) {
    assert.equal((await handler(request(body))).status, 400, 'only the two validated UUIDs may reach authorization/Mux');
  }
  assert.equal((await handler(new Request('https://edge.example.com', {
    method: 'POST', headers: { authorization: 'Bearer test-only-jwt' }, body: 'invalid-json',
  }))).status, 400);

  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  const fixture = (reservation = {}, upload = {}) => {
    const state = {
      calls: [], created: new Map(), createdUpload: null,
      reservation: { id: input.storyId, reader_id: readerId, bookshelf_id: input.bookshelfId,
        expires_at: new Date(Date.now() + 60_000).toISOString(), mux_upload_id: null, mux_asset_id: null,
        mux_status: 'waiting', ...reservation },
      published: false,
      upload: { id: reservation.mux_upload_id ?? 'test-upload-id', url: 'https://uploads.example.com/test-upload', ...upload },
    };
    state.fetcher = async (url, options = {}) => {
      const target = new URL(String(url));
      const method = options.method || 'GET';
      state.calls.push({ target, method, options });
      const headers = new Headers(options.headers);
      if (target.pathname === '/auth/v1/user') {
        assert.equal(headers.get('authorization'), 'Bearer test-only-jwt');
        assert.equal(headers.get('apikey'), environment.SUPABASE_PUBLISHABLE_KEY);
        return json({ id: readerId });
      }
      if (target.pathname === '/rest/v1/rpc/prepare_mux_story_upload') {
        assert.equal(method, 'POST');
        assert.equal(headers.get('authorization'), 'Bearer test-only-jwt');
        assert.equal(headers.get('apikey'), environment.SUPABASE_PUBLISHABLE_KEY);
        assert.deepEqual(JSON.parse(options.body), {
          target_upload_id: input.storyId, target_bookshelf_ids: [input.bookshelfId], target_story_title: null,
        });
        return new Response(null, { status: 204 });
      }
      if (target.pathname === '/rest/v1/story_uploads') {
        assert.equal(target.searchParams.get('id'), `eq.${input.storyId}`);
        assert.equal(target.searchParams.get('bookshelf_id'), `eq.${input.bookshelfId}`);
        assert.equal(target.searchParams.get('reader_id'), `eq.${readerId}`);
        if (method === 'GET') {
          if (target.searchParams.get('select') === 'id,reader_id,mux_upload_id,mux_asset_id,mux_status') {
            assert.equal(headers.get('authorization'), 'Bearer test-only-jwt', 'reservation access and conflict re-reads use caller RLS');
            assert.equal(headers.get('apikey'), environment.SUPABASE_PUBLISHABLE_KEY);
            return json([{ ...state.reservation }]);
          }
          assert.equal(target.searchParams.get('select'), 'id,reader_id,bookshelf_id,expires_at');
          assert.equal(headers.get('authorization'), `Bearer ${environment.SUPABASE_SERVICE_ROLE_KEY}`);
          assert.equal(headers.get('apikey'), environment.SUPABASE_SERVICE_ROLE_KEY);
          return json([{ id: state.reservation.id, reader_id: state.reservation.reader_id,
            bookshelf_id: state.reservation.bookshelf_id, expires_at: state.reservation.expires_at }]);
        }
        assert.equal(method, 'PATCH');
        assert.equal(headers.get('authorization'), `Bearer ${environment.SUPABASE_SERVICE_ROLE_KEY}`);
        assert.equal(headers.get('apikey'), environment.SUPABASE_SERVICE_ROLE_KEY);
        assert.equal(headers.get('prefer'), 'return=representation');
        const patch = JSON.parse(options.body);
        assert.ok(Object.keys(patch).every((key) => ['mux_upload_id', 'mux_asset_id', 'mux_status'].includes(key)), 'only vendor ids and state are persisted');
        const filter = target.searchParams.get('mux_upload_id');
        if ('mux_upload_id' in patch) {
          if (filter === 'is.null') {
            if (state.reservation.mux_upload_id !== null) return json([]);
          } else {
            assert.match(filter ?? '', /^eq\..+$/, 'rebinds must condition on the previous upload id');
            if (state.reservation.mux_upload_id !== filter.slice('eq.'.length)) return json([]);
          }
        } else {
          assert.equal(filter, `eq.${state.reservation.mux_upload_id}`, 'asset writes must match the stored upload');
        }
        Object.assign(state.reservation, patch);
        return json([{ ...state.reservation }]);
      }
      if (target.pathname === '/rest/v1/stories') {
        assert.equal(method, 'GET');
        assert.equal(target.searchParams.get('select'), 'id');
        assert.equal(target.searchParams.get('id'), `eq.${input.storyId}`);
        assert.equal(headers.get('authorization'), `Bearer ${environment.SUPABASE_SERVICE_ROLE_KEY}`);
        assert.equal(headers.get('apikey'), environment.SUPABASE_SERVICE_ROLE_KEY);
        return json(state.published ? [{ id: input.storyId }] : []);
      }
      assert.equal(target.origin, 'https://api.mux.com');
      assert.equal(headers.get('authorization'), `Basic ${btoa(`${environment.MUX_TOKEN_ID}:${environment.MUX_TOKEN_SECRET}`)}`);
      assert.equal(headers.has('apikey'), false, 'Supabase credentials never go to Mux');
      if (method === 'POST') {
        assert.equal(target.pathname, '/video/v1/uploads');
        const key = headers.get('idempotency-key');
        assert.equal(key, state.reservation.mux_upload_id
          ? `story-upload-${input.storyId}-retry-${state.reservation.mux_upload_id}`
          : `story-upload-${input.storyId}`);
        assert.deepEqual(JSON.parse(options.body), {
          timeout: 3600, test: true, cors_origin: 'https://story.peaces.lol',
          new_asset_settings: { playback_policies: ['signed'], video_quality: 'basic', passthrough: input.storyId },
        }, 'Mux gets a test asset, one-hour timeout, signed playback, and id-only metadata');
        if (!state.created.has(key)) state.created.set(key, { ...(state.createdUpload ?? state.upload) });
        return json({ data: state.created.get(key) });
      }
      if (method === 'PUT') {
        assert.equal(target.pathname, '/video/v1/uploads/test-upload-id/cancel');
        return new Response(null, { status: 200 });
      }
      assert.equal(method, 'GET');
      const requestedUploadId = decodeURIComponent(target.pathname.split('/').at(-1));
      assert.equal(requestedUploadId, state.reservation.mux_upload_id);
      assert.equal(headers.has('idempotency-key'), false);
      assert.equal(options.body, undefined);
      return json({ data: { ...(requestedUploadId === state.createdUpload?.id ? state.createdUpload : state.upload) } });
    };
    return state;
  };
  for (const [reservation, published, status, message] of [
    [{ expires_at: new Date(Date.now() - 1_000).toISOString() }, false, 410, 'Upload reservation has expired'],
    [{}, true, 409, 'Story has already been published'],
  ]) {
    const unavailable = fixture(reservation);
    unavailable.published = published;
    const response = await createMuxUploadHandler(environment, unavailable.fetcher)(request());
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error: message });
    assert.equal(unavailable.calls.some(({ target }) => target.hostname === 'api.mux.com'), false,
      'expired and published reservations must be rejected before any Mux call');
  }

  // Optional Book/Personal selection (migration 0019): type-checked, forwarded only when present,
  // and cover URLs or notes are rejected like any other unknown key.
  for (const body of [{ ...input, storyType: 'podcast' }, { ...input, storyType: 3 }, { ...input, bookTitle: 7 },
    { ...input, author: {} }, { ...input, prompt: [] }, { ...input, bookTitle: 'x'.repeat(1001) },
    { ...input, coverUrl: 'https://covers.example.com/a.png' }, { ...input, note: 'Synthetic note' }]) {
    assert.equal((await handler(request(body))).status, 400, JSON.stringify(body));
  }
  {
    const prepared = [];
    const forwarding = fixture();
    const spy = createMuxUploadHandler(environment, async (url, options = {}) => {
      if (new URL(String(url)).pathname === '/rest/v1/rpc/prepare_mux_story_upload') {
        prepared.push(JSON.parse(options.body));
        return new Response(null, { status: 204 });
      }
      return forwarding.fetcher(url, options);
    }, () => {});
    assert.equal((await spy(request({ ...input, storyType: 'book-reading', bookTitle: 'Synthetic Book',
      author: 'Sample Author', prompt: null }))).status, 201);
    assert.deepEqual(prepared[0], {
      target_upload_id: input.storyId, target_bookshelf_ids: [input.bookshelfId], target_story_title: null,
      target_story_type: 'book-reading', target_book_title: 'Synthetic Book', target_author: 'Sample Author', target_prompt: null,
    });
  }

  // Signing variables are absent: the upload path only needs API credentials.
  const state = fixture();
  const liveHandler = createMuxUploadHandler(environment, state.fetcher);
  const result = await liveHandler(request(input, { origin: 'https://story.peaces.lol' }));
  const expectedUpload = { uploadId: 'test-upload-id', url: 'https://uploads.example.com/test-upload' };
  assert.equal(result.status, 201);
  assert.deepEqual(await result.json(), expectedUpload);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(result.headers.get('access-control-allow-origin'), 'https://story.peaces.lol');
  assert.equal(state.calls.length, 9);
  assert.deepEqual(JSON.parse(state.calls.at(-1).options.body), { mux_upload_id: 'test-upload-id', mux_status: 'waiting' });
  assert.equal(state.reservation.mux_upload_id, expectedUpload.uploadId);

  state.calls.length = 0;
  const retried = await liveHandler(request());
  assert.equal(retried.status, 201);
  assert.deepEqual(await retried.json(), expectedUpload, 'retry returns the existing Mux upload');
  assert.equal(state.calls.length, 6);
  assert.equal(state.calls.at(-1).method, 'GET');
  assert.equal(state.created.size, 1);

  // A later Mux GET supplies the asset id; no client write grant is needed.
  state.upload.asset_id = 'test-asset-id';
  state.calls.length = 0;
  assert.equal((await liveHandler(request())).status, 201);
  assert.equal(state.reservation.mux_asset_id, 'test-asset-id');
  assert.deepEqual(JSON.parse(state.calls.at(-1).options.body), { mux_asset_id: 'test-asset-id', mux_status: 'processing' });
  state.calls.length = 0;
  assert.equal((await liveHandler(request())).status, 201);
  assert.equal(state.calls.length, 6, 'an unchanged asset id does not need another write');

  const withAsset = fixture({}, { asset_id: 'test-create-asset' });
  assert.equal((await createMuxUploadHandler(environment, withAsset.fetcher)(request())).status, 201);
  assert.equal(withAsset.reservation.mux_asset_id, 'test-create-asset', 'asset ids in create responses are persisted too');
  assert.deepEqual(JSON.parse(withAsset.calls.at(-1).options.body), {
    mux_upload_id: 'test-upload-id', mux_asset_id: 'test-create-asset', mux_status: 'processing',
  });

  // Completed uploads may no longer have an upload URL. Still save their asset
  // id and never replace them with a fresh upload merely to produce a URL.
  const completed = fixture({ mux_upload_id: 'test-upload-id' }, { asset_id: 'test-completed-asset', url: undefined });
  const completedResult = await createMuxUploadHandler(environment, completed.fetcher)(request());
  assert.equal(completedResult.status, 200);
  assert.deepEqual(await completedResult.json(), { uploadId: 'test-upload-id', assetId: 'test-completed-asset' });
  assert.equal(completed.reservation.mux_asset_id, 'test-completed-asset');
  assert.equal(completed.created.size, 0);
  const completedWithSavedAsset = fixture({ mux_upload_id: 'test-upload-id', mux_asset_id: 'test-saved-asset' }, { asset_id: undefined, url: undefined });
  const savedAssetResult = await createMuxUploadHandler(environment, completedWithSavedAsset.fetcher)(request());
  assert.equal(savedAssetResult.status, 200);
  assert.deepEqual(await savedAssetResult.json(), { uploadId: 'test-upload-id', assetId: 'test-saved-asset' });
  const insecureUrl = fixture({ mux_upload_id: 'test-upload-id' }, { url: 'http://uploads.example.com/test-upload' });
  assert.equal((await createMuxUploadHandler(environment, insecureUrl.fetcher)(request())).status, 502);

  for (const status of ['timed_out', 'errored', 'cancelled']) {
    const stale = fixture({ mux_upload_id: 'test-stale-upload', mux_asset_id: 'test-stale-asset' }, { status });
    stale.createdUpload = { id: 'test-replacement-upload', url: 'https://uploads.example.com/replacement' };
    const response = await createMuxUploadHandler(environment, stale.fetcher)(request());
    assert.equal(response.status, 201, `${status} uploads can be replaced`);
    assert.deepEqual(await response.json(), {
      uploadId: 'test-replacement-upload', url: 'https://uploads.example.com/replacement',
    });
    assert.equal(stale.reservation.mux_upload_id, 'test-replacement-upload');
    assert.equal(stale.reservation.mux_asset_id, null, 'a replacement must clear the stale asset binding');
    const rebind = stale.calls.find(({ method, options }) => method === 'PATCH' &&
      JSON.parse(options.body).mux_upload_id === 'test-replacement-upload');
    assert.equal(rebind.target.searchParams.get('mux_upload_id'), 'eq.test-stale-upload');
    assert.deepEqual(JSON.parse(rebind.options.body), {
      mux_upload_id: 'test-replacement-upload', mux_asset_id: null, mux_status: 'waiting',
    });
    assert.equal(stale.calls.filter(({ target, method }) => target.hostname === 'api.mux.com' && method === 'POST').length, 1);
  }

  const erroredAsset = fixture({ mux_upload_id: 'test-stale-upload', mux_asset_id: 'test-stale-asset', mux_status: 'errored' }, {
    status: 'asset_created', asset_id: 'test-stale-asset', url: undefined,
  });
  erroredAsset.createdUpload = { id: 'test-replacement-upload', url: 'https://uploads.example.com/replacement' };
  const erroredRetry = await createMuxUploadHandler(environment, erroredAsset.fetcher)(request());
  assert.equal(erroredRetry.status, 201, 'an errored asset can be retried even when Mux still reports its upload as asset_created');
  assert.equal(erroredAsset.reservation.mux_upload_id, 'test-replacement-upload');
  assert.equal(erroredAsset.reservation.mux_status, 'waiting');

  for (const [status, upload, expectedStatus] of [
    ['waiting', { url: 'https://uploads.example.com/test-upload' }, 201],
    ['asset_created', { asset_id: 'test-existing-asset', url: undefined }, 200],
  ]) {
    const active = fixture({ mux_upload_id: 'test-existing-upload',
      ...(status === 'asset_created' ? { mux_asset_id: 'test-existing-asset' } : {}) }, { ...upload, status });
    const response = await createMuxUploadHandler(environment, active.fetcher)(request());
    assert.equal(response.status, expectedStatus);
    assert.equal(active.reservation.mux_upload_id, 'test-existing-upload');
    assert.equal(active.calls.filter(({ target, method }) => target.hostname === 'api.mux.com' && method === 'POST').length, 0,
      `${status} uploads remain bound and must not create replacements`);
    assert.equal(active.calls.filter(({ method, options }) => method === 'PATCH' &&
      'mux_upload_id' in JSON.parse(options.body)).length, 0, `${status} uploads must not be rebound`);
  }

  // Concurrent retries of the same stale binding share a replacement and only
  // one conditional update can change the reservation from its old id.
  const concurrentRebind = fixture({ mux_upload_id: 'test-stale-upload' }, { status: 'timed_out' });
  concurrentRebind.createdUpload = { id: 'test-replacement-upload', url: 'https://uploads.example.com/replacement' };
  let replacementCreates = 0;
  let releaseReplacementCreates;
  const bothReplacementCreating = new Promise((resolve) => { releaseReplacementCreates = resolve; });
  const concurrentRebindHandler = createMuxUploadHandler(environment, async (url, options) => {
    if (new URL(String(url)).hostname === 'api.mux.com' && options.method === 'POST') {
      if (++replacementCreates === 2) releaseReplacementCreates();
      await bothReplacementCreating;
    }
    return concurrentRebind.fetcher(url, options);
  });
  const concurrentRebindResults = await Promise.all([concurrentRebindHandler(request()), concurrentRebindHandler(request())]);
  assert.equal(replacementCreates, 2);
  assert.equal(concurrentRebind.created.size, 1, 'concurrent rebind attempts share one Mux replacement');
  assert.equal(concurrentRebind.calls.filter(({ method, options }) => method === 'PATCH' &&
    JSON.parse(options.body).mux_upload_id === 'test-replacement-upload').length, 2,
  'both rebinds condition on the previous id; only the first can update it');
  for (const response of concurrentRebindResults) {
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
      uploadId: 'test-replacement-upload', url: 'https://uploads.example.com/replacement',
    });
  }

  // Both requests see an unbound reservation before either reaches Mux. The
  // fake vendor honors the shared key, and the losing DB write re-reads it.
  const concurrent = fixture();
  let creates = 0;
  let releaseCreates;
  const bothCreating = new Promise((resolve) => { releaseCreates = resolve; });
  const concurrentHandler = createMuxUploadHandler(environment, async (url, options) => {
    if (new URL(String(url)).hostname === 'api.mux.com' && options.method === 'POST') {
      if (++creates === 2) releaseCreates();
      await bothCreating;
    }
    return concurrent.fetcher(url, options);
  });
  const concurrentResults = await Promise.all([concurrentHandler(request()), concurrentHandler(request())]);
  assert.equal(creates, 2);
  assert.equal(concurrent.created.size, 1, 'concurrent creates produce one vendor upload through the same idempotency key');
  for (const response of concurrentResults) {
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), expectedUpload);
  }
  assert.equal(concurrent.calls.filter(({ target, method }) => target.hostname === 'api.mux.com' && method === 'GET').length, 1);

  // Exercise both an empty conditional update and a PostgREST unique conflict,
  // including a winner different from the just-created candidate.
  for (const status of [200, 409]) {
    const conflict = fixture();
    const conflictHandler = createMuxUploadHandler(environment, async (url, options) => {
      if (options?.method === 'PATCH') {
        conflict.reservation.mux_upload_id = 'test-winning-upload';
        conflict.upload.id = 'test-winning-upload';
        return json(status === 200 ? [] : { message: 'Synthetic private conflict detail' }, status);
      }
      return conflict.fetcher(url, options);
    });
    const response = await conflictHandler(request());
    assert.equal(response.status, 201);
    assert.equal((await response.json()).uploadId, 'test-winning-upload');
    assert.equal(conflict.created.size, 1);
    assert.equal(conflict.calls.filter(({ target, method }) => target.pathname === '/rest/v1/story_uploads' &&
      method === 'GET' && target.searchParams.get('select') === 'id,reader_id,mux_upload_id,mux_asset_id,mux_status').length, 2);
  }

  // Failure to persist must not return success; retry sends the same key.
  const interrupted = fixture();
  let failWrite = true;
  const interruptedHandler = createMuxUploadHandler(environment, async (url, options) => {
    if (options?.method === 'PATCH' && failWrite) {
      failWrite = false;
      return json({ message: 'Synthetic private database detail' }, 500);
    }
    return interrupted.fetcher(url, options);
  });
  const failedWrite = await interruptedHandler(request());
  assert.equal(failedWrite.status, 502);
  assert.deepEqual(await failedWrite.json(), { error: 'Mux upload is unavailable' });
  assert.equal((await interruptedHandler(request())).status, 201);
  assert.equal(interrupted.created.size, 1);

  const lostResponse = fixture();
  const lostResponseHandler = createMuxUploadHandler(environment, async (url, options) => {
    const response = await lostResponse.fetcher(url, options);
    if (options?.method === 'PATCH') throw new Error('Synthetic lost response after successful write');
    return response;
  });
  assert.equal((await lostResponseHandler(request())).status, 502);
  assert.equal((await lostResponseHandler(request())).status, 201, 'retry after a lost DB response fetches the stored upload');
  assert.equal(lostResponse.created.size, 1);

  for (const reservations of [[], [{ id: input.storyId, reader_id: 'other-reader' }],
    [{ id: 'other-story', reader_id: readerId }], [state.reservation, state.reservation]]) {
    const deniedState = fixture();
    const denied = createMuxUploadHandler(environment, async (url, options) => {
      if (String(url).includes('/rest/v1/story_uploads')) return json(reservations);
      return deniedState.fetcher(url, options);
    });
    assert.equal((await denied(request())).status, 403);
    assert.equal(deniedState.calls.some(({ target }) => target.hostname === 'api.mux.com'), false);
  }
  const unavailable = fixture({ mux_upload_id: 'test-upload-id' });
  const upstreamFailure = createMuxUploadHandler(environment, async (url, options) => {
    if (String(url).includes('api.mux.com')) throw new Error('Synthetic vendor detail that must stay private');
    return unavailable.fetcher(url, options);
  });
  const failed = await upstreamFailure(request());
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { error: 'Mux upload is unavailable' });
  assert.equal(unavailable.created.size, 0, 'failure to retrieve an existing upload must never create a replacement');

  const fallbackKey = fixture();
  assert.equal((await createMuxUploadHandler({ ...environment,
    SUPABASE_PUBLISHABLE_KEY: undefined, SUPABASE_ANON_KEY: environment.SUPABASE_PUBLISHABLE_KEY,
  }, fallbackKey.fetcher)(request())).status, 201);

  // If publication wins the final availability re-check after Mux creation,
  // cancel the orphan upload before returning the unavailable response.
  const recheckRace = fixture();
  const cancelLogs = [];
  const recheckRaceHandler = createMuxUploadHandler(environment, async (url, options) => {
    const target = new URL(String(url));
    const response = await recheckRace.fetcher(url, options);
    if (target.hostname === 'api.mux.com' && options?.method === 'POST') recheckRace.published = true;
    if (target.hostname === 'api.mux.com' && options?.method === 'PUT') return new Response(null, { status: 503 });
    return response;
  }, message => cancelLogs.push(message));
  const racedUpload = await recheckRaceHandler(request());
  assert.equal(racedUpload.status, 409);
  assert.deepEqual(await racedUpload.json(), { error: 'Story has already been published' });
  assert.equal(recheckRace.calls.some(({ target, method }) =>
    target.pathname === '/video/v1/uploads/test-upload-id/cancel' && method === 'PUT'), true);
  assert.deepEqual(cancelLogs, [
    '[mux-upload] cancel_failed story=' + input.storyId + ' upload=test-upload-id',
  ], 'failed best-effort cancellation logs ids only');

  // Multi-segment fields (migration 0020) are validated before any network request: both or neither,
  // integers, 1..20 segments, index inside the count.
  for (const extra of [{ segmentCount: 3 }, { segmentIndex: 0 }, { segmentCount: 0, segmentIndex: 0 },
    { segmentCount: 21, segmentIndex: 0 }, { segmentCount: 3, segmentIndex: 3 }, { segmentCount: 3, segmentIndex: -1 },
    { segmentCount: 3.5, segmentIndex: 0 }, { segmentCount: '3', segmentIndex: 0 }, { segmentCount: null, segmentIndex: 0 }]) {
    assert.equal((await handler(request({ ...input, ...extra }))).status, 400, JSON.stringify(extra));
  }

  // Client seam is off until both the build gate and explicit public flag allow it.
  const clientSource = await readFile(new URL('../src/data/mux-upload.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'client.mjs'), compile(clientSource)
    .replaceAll("'./hosted-preview'", "'./preview.mjs'")
    .replaceAll("'./supabase-client'", "'./supabase.mjs'")
    .replaceAll('process.env.EXPO_PUBLIC_MUX_UPLOAD', 'globalThis.testMuxFlag'));
  await writeFile(join(directory, 'preview.mjs'), 'export const isHostedPreviewEnabled = () => globalThis.testPreview;');
  await writeFile(join(directory, 'supabase.mjs'), `
export const getSupabaseClient = async () => ({ functions: { invoke: globalThis.testInvoke } });
`);
  const { muxUploader } = await import(pathToFileURL(join(directory, 'client.mjs')));
  const clientInput = { ...input, bookshelfIds: [input.bookshelfId], storyTitle: 'Synthetic title' };
  globalThis.testInvoke = neverFetch;
  for (const [preview, flag] of [[true, undefined], [true, 'off'], [false, 'on']]) {
    globalThis.testPreview = preview;
    globalThis.testMuxFlag = flag;
    await assert.rejects(muxUploader.createUpload(clientInput), /disabled/);
  }
  globalThis.testPreview = true;
  globalThis.testMuxFlag = 'on';
  globalThis.testInvoke = async (name, options) => {
    assert.equal(name, 'mux-upload');
    assert.deepEqual(options.body, { ...clientInput, storyTitle: 'Synthetic title' });
    return { data: { uploadId: 'test-upload', url: 'https://uploads.example.com/test' }, error: null };
  };
  const readyUpload = await muxUploader.createUpload(clientInput);
  assert.deepEqual(readyUpload, {
    uploadId: 'test-upload', url: 'https://uploads.example.com/test', alreadyUploaded: false,
  });
  for (const url of ['http://uploads.example.com/test', 'ftp://uploads.example.com/test', 'not-a-url']) {
    globalThis.testInvoke = async () => ({ data: { uploadId: 'test-upload', url }, error: null });
    await assert.rejects(muxUploader.createUpload(clientInput), /^Error: Mux upload is unavailable$/,
      'the client seam rejects non-HTTPS and malformed upload URLs');
  }
  // The selection travels in the request body; nothing else is added.
  globalThis.testInvoke = async (name, options) => {
    assert.deepEqual(options.body, { ...clientInput, storyType: 'personal', bookTitle: null, author: null, prompt: 'A synthetic prompt' });
    return { data: { uploadId: 'test-upload', url: 'https://uploads.example.com/test' }, error: null };
  };
  await muxUploader.createUpload({ ...clientInput, storyType: 'personal', bookTitle: null, author: null, prompt: 'A synthetic prompt' });
  // Segment fields travel in the request body too, and a segment can already be uploaded.
  globalThis.testInvoke = async (name, options) => {
    assert.deepEqual(options.body, { ...clientInput, segmentCount: 3, segmentIndex: 2 });
    return { data: { uploadId: 'test-upload-2', assetId: 'test-asset-2' }, error: null };
  };
  assert.deepEqual(await muxUploader.createUpload({ ...clientInput, segmentCount: 3, segmentIndex: 2 }),
    { uploadId: 'test-upload-2', assetId: 'test-asset-2', alreadyUploaded: true });
  globalThis.testInvoke = async () => ({
    data: { uploadId: 'test-upload', assetId: 'test-asset' }, error: null,
  });
  const uploaded = await muxUploader.createUpload(clientInput);
  assert.deepEqual(uploaded, { uploadId: 'test-upload', assetId: 'test-asset', alreadyUploaded: true });
  assert.equal('url' in uploaded, false, 'completed uploads have no URL, so callers skip the PUT');
  globalThis.testInvoke = async () => ({ error: new Error('Synthetic private upstream error') });
  await assert.rejects(muxUploader.createUpload(input), /^Error: Mux upload is unavailable$/);
  console.log('Mux upload gates, retry/concurrency idempotency, server-owned ids, test settings, and signing-free uploads passed.');
} finally {
  delete globalThis.testPreview;
  delete globalThis.testMuxFlag;
  delete globalThis.testInvoke;
  await rm(directory, { recursive: true, force: true });
}
