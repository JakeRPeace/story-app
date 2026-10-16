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
    MUX_SIGNING_KEY_ID: 'test-only-signing-id', MUX_SIGNING_PRIVATE_KEY: 'test-only-signing-key',
    SUPABASE_URL: 'https://supabase.example.com', SUPABASE_PUBLISHABLE_KEY: 'test-only-public-key',
  };
  const request = (body = input, headers = {}, method = 'POST') => new Request('https://edge.example.com/mux-upload', {
    method,
    headers: { authorization: 'Bearer test-only-jwt', 'content-type': 'application/json', ...headers },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
  const neverFetch = () => { throw new Error('Unexpected network request'); };
  assert.equal((await createMuxUploadHandler({}, neverFetch)(request())).status, 501);
  assert.equal((await createMuxUploadHandler({ ...environment, MUX_UPLOAD_ENABLED: undefined }, neverFetch)(request())).status, 501);
  for (const name of ['MUX_TOKEN_ID', 'MUX_TOKEN_SECRET', 'MUX_SIGNING_KEY_ID', 'MUX_SIGNING_PRIVATE_KEY']) {
    assert.equal((await createMuxUploadHandler({ ...environment, [name]: undefined }, neverFetch)(request())).status, 501);
  }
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
  let calls = [];
  const fetcher = async (url, options) => {
    const target = String(url);
    calls.push({ target, options });
    if (target.endsWith('/auth/v1/user')) return json({ id: readerId });
    if (target.includes('/rest/v1/story_uploads')) return json([{ id: input.storyId, reader_id: readerId }]);
    assert.equal(target, 'https://api.mux.com/video/v1/uploads');
    return json({ data: { id: 'test-upload-id', url: 'https://uploads.example.com/test-upload' } });
  };
  const result = await createMuxUploadHandler(environment, fetcher)(request(input, { origin: 'https://story.peaces.lol' }));
  assert.equal(result.status, 201);
  assert.deepEqual(await result.json(), { uploadId: 'test-upload-id', url: 'https://uploads.example.com/test-upload' });
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(calls.length, 3);
  const reservationUrl = new URL(calls[1].target);
  assert.equal(reservationUrl.searchParams.get('id'), `eq.${input.storyId}`);
  assert.equal(reservationUrl.searchParams.get('bookshelf_id'), `eq.${input.bookshelfId}`);
  assert.equal(calls[1].options.headers.Authorization, 'Bearer test-only-jwt', 'authorization uses the caller JWT and RLS');
  assert.deepEqual(JSON.parse(calls[2].options.body), {
    timeout: 604800, cors_origin: 'https://story.peaces.lol',
    new_asset_settings: { playback_policies: ['signed'], video_quality: 'basic', passthrough: input.storyId },
  }, 'Mux gets signed playback and an id only, with no family metadata');

  for (const reservations of [[], [{ id: input.storyId, reader_id: 'other-reader' }],
    [{ id: 'other-story', reader_id: readerId }]]) {
    calls = [];
    const denied = createMuxUploadHandler(environment, async (url, options) => {
      if (String(url).includes('/rest/v1/story_uploads')) return json(reservations);
      return fetcher(url, options);
    });
    assert.equal((await denied(request())).status, 403);
    assert.equal(calls.some(({ target }) => target.includes('api.mux.com')), false);
  }
  const upstreamFailure = createMuxUploadHandler(environment, async (url, options) => {
    if (String(url).includes('api.mux.com')) throw new Error('Synthetic vendor detail that must stay private');
    return fetcher(url, options);
  });
  const failed = await upstreamFailure(request());
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { error: 'Mux upload is unavailable' });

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
  globalThis.testInvoke = neverFetch;
  for (const [preview, flag] of [[true, undefined], [true, 'off'], [false, 'on']]) {
    globalThis.testPreview = preview;
    globalThis.testMuxFlag = flag;
    await assert.rejects(muxUploader.createUpload(input), /disabled/);
  }
  globalThis.testPreview = true;
  globalThis.testMuxFlag = 'on';
  globalThis.testInvoke = async (name, options) => {
    assert.equal(name, 'mux-upload');
    assert.deepEqual(options.body, input);
    return { data: { uploadId: 'test-upload', url: 'https://uploads.example.com/test' }, error: null };
  };
  assert.equal((await muxUploader.createUpload(input)).uploadId, 'test-upload');
  globalThis.testInvoke = async () => ({ error: new Error('Synthetic private upstream error') });
  await assert.rejects(muxUploader.createUpload(input), /^Error: Mux upload is unavailable$/);
  console.log('Mux upload gates, authorization, signed policy, and id-only metadata passed.');
} finally {
  delete globalThis.testPreview;
  delete globalThis.testMuxFlag;
  delete globalThis.testInvoke;
  await rm(directory, { recursive: true, force: true });
}
