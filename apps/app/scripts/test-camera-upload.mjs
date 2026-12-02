import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

// Hosted camera upload (EXPO_PUBLIC_CAMERA_UPLOAD) with synthetic ids, paths and bytes only.
// Each flag configuration compiles the real data modules into its own tree with the
// build-time environment baked in, mirroring how Expo inlines EXPO_PUBLIC_* values.
const TOO_LONG = 'This Story is too long to add right now.';
const GENERIC = 'Your Story is still here. Please try again.';
const SAMPLE_ONLY = 'Hosted preview is sample-clip only. Choose “Use sample clip” for a synthetic hosted upload; camera recordings stay on this device and never go to Mux.';
const MAX_BYTES = 50 * 1024 * 1024;
const directory = await mkdtemp(join(tmpdir(), 'camera-upload-'));
const originalMuxFlag = process.env.EXPO_PUBLIC_MUX_UPLOAD;
const originalFetch = globalThis.fetch;
delete process.env.EXPO_PUBLIC_MUX_UPLOAD;
globalThis.__DEV__ = true;

const modules = ['story-summary', 'story-title-permissions', 'supabase-story-mappers', 'sweep-policy', 'local-manifest-core',
  'story-media', 'hosted-preview', 'submit-story', 'read-story-media', 'read-story-media.web', 'supabase-story-repository'];
const specifiers = {
  "'./story-summary'": "'./story-summary.mjs'", "'@/data/story-summary'": "'./story-summary.mjs'",
  "'./story-title-permissions'": "'./story-title-permissions.mjs'", "'./local-manifest-core'": "'./local-manifest-core.mjs'",
  "'./sweep-policy'": "'./sweep-policy.mjs'", "'./hosted-preview'": "'./hosted-preview.mjs'",
  "'./story-media'": "'./story-media.mjs'", "'./mux-upload'": "'./mux-upload.mjs'",
  "'./local-store'": "'./local-store.mjs'", "'expo-constants'": "'./constants.mjs'",
  "'expo-asset'": "'./media-host.mjs'", "'expo-file-system'": "'./media-host.mjs'",
  "'@/fixtures/sample-media'": "'./sample-media.mjs'", "'@/domain/family-setup'": "'./family-setup.mjs'",
  "'@/data/story-repository'": "'./story-repository.mjs'", "'@/data/supabase-client'": "'./supabase-client.mjs'",
  "'@/data/supabase-story-mappers'": "'./supabase-story-mappers.mjs'",
};
const compile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;

async function build(name, { stories, auth = 'supabase', camera }) {
  const root = join(directory, name);
  await mkdir(root);
  for (const module of modules) {
    let text = compile(await readFile(new URL(`../src/data/${module}.ts`, import.meta.url), 'utf8'));
    for (const [from, to] of Object.entries(specifiers)) text = text.replaceAll(from, to);
    text = text
      .replaceAll('process.env.EXPO_PUBLIC_STORY_REPOSITORY', JSON.stringify(stories))
      .replaceAll('process.env.EXPO_PUBLIC_AUTH_PROVIDER', JSON.stringify(auth))
      .replaceAll('process.env.EXPO_PUBLIC_CAMERA_UPLOAD', JSON.stringify(camera));
    await writeFile(join(root, `${module}.mjs`), text);
  }
  const family = compile(await readFile(new URL('../src/domain/family-setup.ts', import.meta.url), 'utf8'));
  await writeFile(join(root, 'family-setup.mjs'), family);
  await writeFile(join(root, 'constants.mjs'), 'export default { expoConfig: { extra: {} } };');
  await writeFile(join(root, 'sample-media.mjs'), "export const sampleClipByKey = { 'sample-recording': 101 };");
  await writeFile(join(root, 'story-repository.mjs'), "export { canEditStoryTitle } from './story-title-permissions.mjs';");
  await writeFile(join(root, 'supabase-client.mjs'), 'export async function getSupabaseClient() { return globalThis.testClient; }');
  await writeFile(join(root, 'mux-upload.mjs'), 'export const muxUploader = { createUpload(input) { return globalThis.testMuxCreateUpload(input); } };');
  await writeFile(join(root, 'local-store.mjs'), 'export const localStore = { resolveClipUri(path) { return globalThis.testClipUris[path]; } };');
  await writeFile(join(root, 'media-host.mjs'), `
export const Asset = { fromModule(source) {
  globalThis.testIo.push(['asset', source]);
  return { uri: 'https://bundled.example/sample.mp4', localUri: 'file://bundled/sample.mp4', async downloadAsync() {} };
} };
export class File {
  constructor(uri) {
    this.uri = uri;
    const info = globalThis.testFiles[uri];
    this.exists = !!info;
    this.size = info?.size ?? 0;
    globalThis.testIo.push(['file', uri]);
  }
  async arrayBuffer() {
    globalThis.testIo.push(['read', this.uri]);
    return new Uint8Array(globalThis.testFiles[this.uri].bytes ?? [1]).buffer;
  }
}
`);
  const load = (module) => import(pathToFileURL(join(root, `${module}.mjs`)));
  return {
    hosted: await load('hosted-preview'), submit: await load('submit-story'), native: await load('read-story-media'),
    web: await load('read-story-media.web'), repository: (await load('supabase-story-repository')).supabaseStoryRepository,
  };
}

const shelf = 'camera-shelf-a';
const reader = { id: 'camera-reader-a' };
const storyId = 'camera-story-a';
const segmentPaths = ['stories/draft-a-take1.mp4', 'stories/draft-a-take2.mp4', 'stories/draft-a-take3.mp4'];
const uriOf = (path) => `file://documents/${path}`;
const setFiles = (paths, sizes = []) => {
  globalThis.testClipUris = Object.fromEntries(paths.map((path) => [path, uriOf(path)]));
  globalThis.testFiles = Object.fromEntries(paths.map((path, index) => [uriOf(path), {
    size: sizes[index] ?? 3, bytes: [index + 1, index + 1, index + 1],
  }]));
  globalThis.testIo = [];
};
const draftFor = (media, extra = {}) => ({
  id: 'local-draft-a', readerId: reader.id, bookshelfId: shelf, state: 'draft', title: 'Synthetic title',
  note: 'Synthetic note', media, ...extra,
});

/** A recording Supabase client that never leaves memory. */
function fakeClient(events) {
  const objects = new Set();
  return {
    auth: { async getUser() { return { data: { user: { id: reader.id } }, error: null }; } },
    from() { return { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: null, error: null }; } }; },
    storage: { from(bucket) {
      assert.equal(bucket, 'story-media');
      return {
        async upload(path, bytes, options) {
          events.push(['object', path, [...new Uint8Array(bytes)]]);
          assert.deepEqual(options, { contentType: 'video/mp4', cacheControl: '0' });
          objects.add(path);
          return { error: null };
        },
        async exists(path) { return { data: objects.has(path), error: null }; },
      };
    } },
    async rpc(name, args) {
      events.push([name, args]);
      if (name === 'begin_story_upload') return { data: storyId, error: null };
      assert.equal(name, 'publish_story_upload_to_bookshelves');
      return { data: args.target_bookshelf_ids, error: null };
    },
  };
}

try {
  const off = await build('off', { stories: 'supabase', camera: undefined });
  const on = await build('on', { stories: 'supabase', camera: 'on' });

  // The flag is exactly `on`, and only in a hosted preview with both providers selected.
  assert.equal(off.hosted.isCameraUploadEnabled(), false, 'default off');
  assert.equal(on.hosted.isCameraUploadEnabled(), true);
  for (const [name, config] of Object.entries({
    explicitOff: { stories: 'supabase', camera: 'off' }, truthy: { stories: 'supabase', camera: 'true' },
    upper: { stories: 'supabase', camera: 'ON' }, localStories: { stories: 'local', camera: 'on' },
    localAuth: { stories: 'supabase', auth: 'local', camera: 'on' },
  })) {
    assert.equal((await build(name, config)).hosted.isCameraUploadEnabled(), false, `${name} keeps camera upload off`);
  }

  const cameraSource = { kind: 'camera', relativePaths: segmentPaths };
  const cameraMedia = [
    { kind: 'file', relativePath: segmentPaths[0] },
    { kind: 'segments', relativePaths: segmentPaths },
  ];

  // Flag off: sample-only, same errors, no file access, nothing reserved or published.
  setFiles(segmentPaths);
  for (const media of cameraMedia) {
    assert.throws(() => off.hosted.hostedStoryMediaSource(media), { message: SAMPLE_ONLY });
    await assert.rejects(off.submit.submitStory(draftFor(media), undefined, {
      files() { assert.fail('flag off must never create a byte reader'); },
      publish() { assert.fail('flag off must never publish'); },
      discard() { assert.fail('flag off must never discard'); },
      reserveDraftBookshelf() { assert.fail('flag off must never reserve'); },
    }), { message: SAMPLE_ONLY });
  }
  for (const reading of [off.native, off.web, on.web]) {
    assert.throws(() => reading.storyMediaFiles(cameraSource), { message: SAMPLE_ONLY },
      'native flag-off and web (even flag-on) readers reject camera sources');
  }
  assert.deepEqual(globalThis.testIo, [], 'rejected camera sources never touch files');
  let clientCalls = 0;
  globalThis.testClient = { get auth() { clientCalls++; return {}; } };
  await assert.rejects(off.repository.publishStory({
    submissionId: 's', bookshelfId: shelf, bookshelfIds: [shelf], readerId: reader.id, note: null,
    mediaSource: cameraSource, fileCount: 3, readFile() { assert.fail('no bytes'); },
  }), { message: SAMPLE_ONLY });
  assert.equal(clientCalls, 0, 'flag off rejects before auth, reservations or uploads');
  assert.equal(off.hosted.hostedStoryMediaSource({ kind: 'sample', sampleKey: 'sample-recording' }), 101);

  // Flag on: camera media maps to ordered segments; samples are unchanged.
  assert.deepEqual(on.hosted.hostedStoryMediaSource(cameraMedia[0]), { kind: 'camera', relativePaths: [segmentPaths[0]] });
  assert.deepEqual(on.hosted.hostedStoryMediaSource(cameraMedia[1]), cameraSource);
  assert.equal(on.hosted.hostedStoryMediaSource({ kind: 'sample', sampleKey: 'sample-recording' }), 101);
  assert.throws(() => on.hosted.hostedStoryMediaSource({ kind: 'sample', sampleKey: 'unknown' }), { message: SAMPLE_ONLY });
  assert.throws(() => on.hosted.hostedStoryMediaSource(null), { message: SAMPLE_ONLY });
  for (const bad of [{ kind: 'camera', relativePaths: [] }, { kind: 'camera', relativePaths: [1] }, { kind: 'camera' }, { kind: 'file' }, 'file://x.mp4']) {
    assert.throws(() => on.hosted.assertHostedMediaSource(bad), { message: SAMPLE_ONLY }, 'malformed camera sources fail closed');
  }

  // More than 20 segments is rejected with the user-facing message before any file, reservation or upload.
  const tooMany = Array.from({ length: 21 }, (_, index) => `stories/draft-a-take${index}.mp4`);
  setFiles(tooMany);
  assert.throws(() => on.hosted.hostedStoryMediaSource({ kind: 'segments', relativePaths: tooMany }), { message: TOO_LONG });
  const twenty = tooMany.slice(0, 20);
  assert.equal(on.hosted.hostedStoryMediaSource({ kind: 'segments', relativePaths: twenty }).relativePaths.length, 20);
  await assert.rejects(on.submit.submitStory(draftFor({ kind: 'segments', relativePaths: tooMany }), undefined, {
    files() { assert.fail('too many segments must not create readers'); },
    publish() { assert.fail('too many segments must not publish'); },
    discard() { assert.fail('too many segments must keep the local draft'); },
    reserveDraftBookshelf() { assert.fail('too many segments must not reserve'); },
  }), { message: TOO_LONG });
  assert.deepEqual(globalThis.testIo, []);

  // An oversize segment is rejected before any read, reservation or upload.
  setFiles(segmentPaths, [3, MAX_BYTES + 1, 3]);
  assert.throws(() => on.native.storyMediaFiles(cameraSource), { message: TOO_LONG });
  assert.equal(globalThis.testIo.some(([kind]) => kind === 'read'), false, 'no bytes are read for an oversize Story');
  setFiles(segmentPaths, [MAX_BYTES, MAX_BYTES, MAX_BYTES]);
  assert.equal(on.native.storyMediaFiles(cameraSource).length, 3, 'exactly 50 MiB per segment is allowed');
  setFiles(segmentPaths, [3, 0, 3]);
  assert.throws(() => on.native.storyMediaFiles(cameraSource), { message: 'Recording size unavailable' });
  setFiles(segmentPaths);
  globalThis.testClipUris[segmentPaths[2]] = undefined;
  assert.throws(() => on.native.storyMediaFiles(cameraSource), { message: 'Recording unavailable' },
    'a segment that is missing or fails integrity checks fails closed');
  const eventsOversize = [];
  globalThis.testClient = fakeClient(eventsOversize);
  setFiles(segmentPaths, [3, MAX_BYTES + 1, 3]);
  await assert.rejects(on.submit.submitStory(draftFor({ kind: 'segments', relativePaths: segmentPaths }), undefined, {
    files: on.native.storyMediaFiles,
    publish: (upload) => on.repository.publishStory(upload),
    discard() { assert.fail('oversize must keep the local draft'); },
    reserveDraftBookshelf() { assert.fail('oversize must not reserve'); },
  }), { message: TOO_LONG });
  assert.deepEqual(eventsOversize, [], 'oversize rejects before begin_story_upload or any object upload');

  // Flag on: N segments upload in order and finalize; local bytes stay until the server confirms.
  const run = async (media, extra, uploader = on) => {
    const events = [];
    globalThis.testClient = fakeClient(events);
    const draft = draftFor(media, extra);
    const result = await uploader.submit.submitStory(draft, undefined, {
      files: uploader.native.storyMediaFiles,
      publish: (upload) => uploader.repository.publishStory(upload),
      async discard(id) { events.push(['discard', id]); },
      async reserveDraftBookshelf(...args) { events.push(['reserve', ...args]); },
    });
    return { events, result };
  };
  setFiles(segmentPaths);
  let { events, result } = await run({ kind: 'segments', relativePaths: segmentPaths });
  const storagePaths = segmentPaths.map((_, index) => `${shelf}/${storyId}/${String(index).padStart(4, '0')}.mp4`);
  assert.deepEqual(events.map(([name]) => name), ['reserve', 'begin_story_upload', 'object', 'object', 'object',
    'publish_story_upload_to_bookshelves', 'discard']);
  assert.deepEqual(events.filter(([name]) => name === 'object').map(([, path, bytes]) => [path, bytes]), [
    [storagePaths[0], [1, 1, 1]], [storagePaths[1], [2, 2, 2]], [storagePaths[2], [3, 3, 3]],
  ], 'segments upload in order under id-only paths');
  const publish = events.find(([name]) => name === 'publish_story_upload_to_bookshelves')[1];
  assert.deepEqual(publish.target_media_paths, storagePaths);
  assert.equal(publish.story_note, null);
  assert.equal('story_type' in publish, false, 'a draft without a selection keeps the older RPC argument shape');
  assert.deepEqual(result, { storyId, linkedBookshelfIds: [shelf] });
  assert.deepEqual(globalThis.testIo.filter(([kind]) => kind === 'read').map(([, uri]) => uri), segmentPaths.map(uriOf),
    'bytes are read from the resolved local clip URIs in order');

  // A single camera file uploads as one Storage object when Mux is off.
  setFiles(segmentPaths);
  ({ events } = await run({ kind: 'file', relativePath: segmentPaths[0] }));
  assert.deepEqual(events.filter(([name]) => name === 'object').map(([, path]) => path), [storagePaths[0]]);

  // A failed publish keeps the draft and a retry reuses the same reservation and paths.
  {
    const failing = [];
    const client = fakeClient(failing);
    const rpc = client.rpc;
    let failOnce = true;
    client.rpc = async (name, args) => {
      if (name === 'publish_story_upload_to_bookshelves' && failOnce) { failOnce = false; return { data: null, error: new Error('Synthetic') }; }
      return rpc(name, args);
    };
    globalThis.testClient = client;
    let discarded = 0;
    const dependencies = {
      files: on.native.storyMediaFiles, publish: (upload) => on.repository.publishStory(upload),
      async discard() { discarded++; },
    };
    const draft = draftFor({ kind: 'segments', relativePaths: segmentPaths });
    await assert.rejects(on.submit.submitStory(draft, undefined, dependencies), { message: GENERIC });
    assert.equal(discarded, 0, 'local bytes survive a failed finalization');
    const retried = await on.submit.submitStory(draft, undefined, dependencies);
    assert.deepEqual(retried, { storyId, linkedBookshelfIds: [shelf] });
    assert.equal(discarded, 1);
    assert.deepEqual(failing.filter(([name]) => name === 'begin_story_upload').map(([, args]) => args.target_submission_id),
      ['local-draft-a', 'local-draft-a'], 'retries reserve with the same submission id');
  }

  // publishStory rejects a path list that disagrees with fileCount, and oversize bytes, with the generic message.
  globalThis.testClient = fakeClient([]);
  await assert.rejects(on.repository.publishStory({
    submissionId: 's', bookshelfId: shelf, bookshelfIds: [shelf], readerId: reader.id, note: null,
    mediaSource: cameraSource, fileCount: 2, async readFile() { assert.fail('no bytes'); },
  }), { message: GENERIC });
  const oversizeEvents = [];
  globalThis.testClient = fakeClient(oversizeEvents);
  await assert.rejects(on.repository.publishStory({
    submissionId: 's', bookshelfId: shelf, bookshelfIds: [shelf], readerId: reader.id, note: null,
    mediaSource: cameraSource, fileCount: 3, async readFile() { return new ArrayBuffer(MAX_BYTES + 1); },
  }), { message: GENERIC });
  assert.equal(oversizeEvents.some(([name]) => name === 'object'), false);

  // Mux on: multiple segments use Storage; a single file may use Mux.
  process.env.EXPO_PUBLIC_MUX_UPLOAD = 'on';
  try {
    const muxCalls = [];
    globalThis.testMuxCreateUpload = async (input) => {
      muxCalls.push(['createUpload', input]);
      return { uploadId: 'camera-upload-a', url: 'https://uploads.example.com/camera', alreadyUploaded: false };
    };
    globalThis.fetch = async (url, options) => {
      muxCalls.push(['put', url, options.method, options.body.byteLength]);
      return { ok: true };
    };
    setFiles(segmentPaths);
    ({ events } = await run({ kind: 'segments', relativePaths: segmentPaths }));
    assert.deepEqual(muxCalls, [], 'multi-segment Stories never start a Mux upload');
    assert.deepEqual(events.filter(([name]) => name === 'object').map(([, path]) => path), storagePaths,
      'multi-segment Stories fall back to the Storage path');
    assert.equal(events.some(([name]) => name === 'publish_story_upload_to_bookshelves'), true);

    const muxEvents = [];
    const muxClient = fakeClient(muxEvents);
    muxClient.functions = { async invoke(name, options) {
      muxEvents.push(['function', name]);
      assert.equal(name, 'mux-upload-status');
      return { data: { status: 'ready', storyId: options.body.storyId, linkedBookshelfIds: [shelf] }, error: null };
    } };
    globalThis.testClient = muxClient;
    setFiles(segmentPaths);
    const single = await on.submit.submitStory(draftFor({ kind: 'file', relativePath: segmentPaths[0] }), undefined, {
      files: on.native.storyMediaFiles,
      publish: (upload) => on.repository.publishStory(upload),
      async discard() { muxEvents.push(['discard']); },
    });
    assert.deepEqual(single, { storyId, linkedBookshelfIds: [shelf] });
    assert.deepEqual(muxCalls.map(([kind]) => kind), ['createUpload', 'put'], 'a single camera file may use Mux');
    assert.equal(muxCalls[1][3], 3);
    assert.equal(muxEvents.some(([name]) => name === 'object'), false);
    assert.equal(muxEvents.at(-1)[0], 'discard', 'the draft is released only after Mux confirms');
  } finally {
    delete process.env.EXPO_PUBLIC_MUX_UPLOAD;
    globalThis.fetch = originalFetch;
  }

  // The Book / Personal selection travels to the RPC; cover URLs and notes never do.
  setFiles(segmentPaths);
  ({ events } = await run({ kind: 'segments', relativePaths: segmentPaths }, {
    storySelection: { type: 'book-reading', book: { title: 'Synthetic Book', author: 'Sample Author', source: 'curated', bookId: 'book-a', coverUrl: 'https://covers.example.com/a.png' } },
  }));
  let sent = events.find(([name]) => name === 'publish_story_upload_to_bookshelves')[1];
  assert.deepEqual([sent.story_type, sent.story_book_title, sent.story_author, sent.story_prompt],
    ['book-reading', 'Synthetic Book', 'Sample Author', null]);
  assert.equal(JSON.stringify(sent).includes('covers.example.com'), false, 'cover URLs stay on the device');
  assert.equal(JSON.stringify(sent).includes('Synthetic note'), false, 'notes stay on the device');
  setFiles(segmentPaths);
  ({ events } = await run({ kind: 'segments', relativePaths: segmentPaths }, {
    storySelection: { type: 'personal', prompt: 'A synthetic prompt' },
  }));
  sent = events.find(([name]) => name === 'publish_story_upload_to_bookshelves')[1];
  assert.deepEqual([sent.story_type, sent.story_book_title, sent.story_author, sent.story_prompt],
    ['personal', null, null, 'A synthetic prompt']);
  setFiles(segmentPaths);
  ({ events } = await run({ kind: 'segments', relativePaths: segmentPaths }, { storySelection: { type: 'personal' } }));
  sent = events.find(([name]) => name === 'publish_story_upload_to_bookshelves')[1];
  assert.deepEqual([sent.story_type, sent.story_prompt], ['personal', null]);

  console.log('Hosted camera upload passed.');
} finally {
  if (originalMuxFlag === undefined) delete process.env.EXPO_PUBLIC_MUX_UPLOAD;
  else process.env.EXPO_PUBLIC_MUX_UPLOAD = originalMuxFlag;
  globalThis.fetch = originalFetch;
  for (const name of ['testClient', 'testIo', 'testFiles', 'testClipUris', 'testMuxCreateUpload', '__DEV__']) delete globalThis[name];
  await rm(directory, { recursive: true, force: true });
}
