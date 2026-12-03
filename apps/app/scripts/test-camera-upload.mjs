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
const CAMERA_MAX_BYTES = 1_021_680_000;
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
  await writeFile(join(root, 'recording-budget.mjs'), compile(await readFile(new URL('../src/components/record/recording-budget.ts', import.meta.url), 'utf8')));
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
export const UploadType = { BINARY_CONTENT: 0, MULTIPART: 1 };
export class UploadTask {
  constructor(file, url, options) { this.file = file; this.url = url; this.options = options; }
  async uploadAsync() {
    globalThis.testUploads.push({ uri: this.file.uri, size: this.file.size, url: this.url, options: this.options });
    globalThis.testTimeline?.push(['upload', this.file.uri]);
    const outcome = typeof globalThis.testUploadOutcome === 'function'
      ? globalThis.testUploadOutcome(this.file.uri) : globalThis.testUploadOutcome;
    if (outcome instanceof Error) throw outcome;
    return { status: outcome ?? 200, body: '', headers: {} };
  }
}
`);
  const load = (module) => import(pathToFileURL(join(root, `${module}.mjs`)));
  return {
    budget: await load('recording-budget'), media: await load('story-media'),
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
  globalThis.testUploads = [];
  globalThis.testUploadOutcome = undefined;
  globalThis.testClipUris = Object.fromEntries(paths.map((path) => [path, uriOf(path)]));
  globalThis.testFiles = Object.fromEntries(paths.map((path, index) => [uriOf(path), {
    size: sizes[index] ?? 3, bytes: [index + 1, index + 1, index + 1],
  }]));
  globalThis.testIo = [];
  globalThis.testFiles['file://bundled/sample.mp4'] = { size: 3, bytes: [9, 9, 9] };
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
    {
      // Every segment goes to Mux, in play order, one asset each; Storage is not used.
      const segmentEvents = [];
      const segmentClient = fakeClient(segmentEvents);
      segmentClient.functions = { async invoke(name, options) {
        segmentEvents.push(['function', name]);
        assert.equal(name, 'mux-upload-status');
        return { data: { status: 'ready', storyId: options.body.storyId, linkedBookshelfIds: [shelf] }, error: null };
      } };
      globalThis.testClient = segmentClient;
      setFiles(segmentPaths);
      const multi = await on.submit.submitStory(draftFor({ kind: 'segments', relativePaths: segmentPaths }), undefined, {
        files: on.native.storyMediaFiles,
        publish: (upload) => on.repository.publishStory(upload),
        async discard() { segmentEvents.push(['discard']); },
      });
      assert.deepEqual(multi, { storyId, linkedBookshelfIds: [shelf] });
      assert.deepEqual(muxCalls.map(([kind, input]) => kind === 'createUpload' ? [kind, input.segmentCount, input.segmentIndex] : [kind]), [
        ['createUpload', 3, 0], ['put'], ['createUpload', 3, 1], ['put'], ['createUpload', 3, 2], ['put'],
      ], 'segments upload sequentially with their index');
      assert.equal(segmentEvents.some(([name]) => name === 'object'), false, 'multi-segment Stories no longer use Storage on Mux');
      assert.equal(segmentEvents.some(([name]) => name === 'publish_story_upload_to_bookshelves'), false);
      assert.equal(segmentEvents.filter(([name]) => name === 'function').length, 1, 'one wait for publication');
      muxCalls.length = 0;
    }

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

  // The streamed-upload cap is the recorder's own 30 minute budget.
  assert.equal(on.media.STORY_MEDIA_CAMERA_MAX_BYTES, on.budget.maxRecordingFileSize(30 * 60));
  assert.equal(on.media.STORY_MEDIA_CAMERA_MAX_BYTES, CAMERA_MAX_BYTES);

  // Mux off: a single camera file keeps the 50 MiB Storage cap and never streams.
  setFiles(segmentPaths, [MAX_BYTES + 1]);
  assert.throws(() => on.native.storyMediaFiles({ kind: 'camera', relativePaths: [segmentPaths[0]] }), { message: TOO_LONG });
  {
    setFiles(segmentPaths);
    const offEvents = [];
    globalThis.testClient = fakeClient(offEvents);
    await on.submit.submitStory(draftFor({ kind: 'file', relativePath: segmentPaths[0] }), undefined, {
      files: on.native.storyMediaFiles, uploadFile: on.native.uploadStoryMediaFile,
      publish: (upload) => on.repository.publishStory(upload), async discard() {},
    });
    assert.equal(offEvents.filter(([name]) => name === 'object').length, 1, 'Mux off still uploads to Storage');
    assert.deepEqual(globalThis.testUploads, [], 'Mux off never streams');
  }

  // Mux on: virtual clock so publication timeouts run instantly and can be measured.
  process.env.EXPO_PUBLIC_MUX_UPLOAD = 'on';
  const realNow = Date.now;
  const realSetTimeout = globalThis.setTimeout;
  const clock = { now: 1_800_000_000_000 };
  const useVirtualClock = () => {
    Date.now = () => clock.now;
    globalThis.setTimeout = (callback, ms) => { clock.now += ms; callback(); return 0; };
  };
  const useRealClock = () => { Date.now = realNow; globalThis.setTimeout = realSetTimeout; };
  const UPLOAD_URL = 'https://uploads.example.com/secret-synthetic-path';
  const muxHarness = ({ statuses = ['ready'], existingProvider, uploaded = false, uploadedIndexes = new Set() } = {}) => {
    const log = { createUpload: [], invoke: 0, puts: 0, events: [], consoleOutput: [] };
    globalThis.testMuxCreateUpload = async (input) => {
      log.createUpload.push(input);
      globalThis.testTimeline?.push(['create', input.segmentIndex ?? 0]);
      // A single file keeps the bare ids; segments get one upload (and URL) each.
      const suffix = input.segmentIndex === undefined ? '' : `-${input.segmentIndex}`;
      return uploaded || uploadedIndexes.has(input.segmentIndex ?? 0)
        ? { uploadId: `camera-upload-a${suffix}`, assetId: `camera-asset-a${suffix}`, alreadyUploaded: true }
        : { uploadId: `camera-upload-a${suffix}`, url: input.segmentIndex === undefined ? UPLOAD_URL : `${UPLOAD_URL}/${input.segmentIndex}`, alreadyUploaded: false };
    };
    globalThis.fetch = async () => { log.puts++; return { ok: true }; };
    const client = fakeClient(log.events);
    client.from = () => ({ select() { return this; }, eq() { return this; },
      async maybeSingle() { return { data: existingProvider ? { id: storyId, media_provider: existingProvider } : null, error: null }; } });
    client.functions = { async invoke(name, options) {
      assert.equal(name, 'mux-upload-status');
      const status = statuses[Math.min(log.invoke++, statuses.length - 1)];
      return status === 'ready'
        ? { data: { status, storyId: options.body.storyId, linkedBookshelfIds: [shelf] }, error: null }
        : { data: { status }, error: null };
    } };
    globalThis.testClient = client;
    return log;
  };
  const submitStreaming = (media, extra, log, discards = []) => on.submit.submitStory(draftFor(media, extra), undefined, {
    files: on.native.storyMediaFiles, uploadFile: on.native.uploadStoryMediaFile,
    publish: (upload) => on.repository.publishStory(upload),
    async discard(id) { discards.push(id); log.events.push(['discard', id]); },
    async reserveDraftBookshelf(...args) { log.events.push(['reserve', ...args]); },
  });
  const consoleMethods = ['log', 'info', 'warn', 'error', 'debug'];
  const realConsole = Object.fromEntries(consoleMethods.map((name) => [name, console[name]]));
  try {
    // A large single camera file streams from disk: never read into memory, never size-rejected at 50 MiB.
    const large = 900_000_000;
    setFiles(segmentPaths, [large]);
    let log = muxHarness();
    let discards = [];
    assert.equal(on.native.storyMediaFiles({ kind: 'camera', relativePaths: [segmentPaths[0]] }).length, 1,
      'a large file is not rejected at 50 MiB when Mux streams it');
    let published = await submitStreaming({ kind: 'file', relativePath: segmentPaths[0] }, undefined, log, discards);
    assert.deepEqual(published, { storyId, linkedBookshelfIds: [shelf] });
    assert.equal(globalThis.testUploads.length, 1, 'the file is uploaded exactly once, natively');
    assert.deepEqual(globalThis.testUploads[0], {
      uri: uriOf(segmentPaths[0]), size: large, url: UPLOAD_URL,
      options: { httpMethod: 'PUT', uploadType: 0, headers: { 'Content-Type': 'video/mp4' } },
    });
    assert.equal(globalThis.testIo.some(([kind]) => kind === 'read'), false, 'bytes are never read into memory');
    assert.equal(log.puts, 0, 'no fetch body upload for a streamed camera file');
    assert.equal(log.events.some(([name]) => name === 'object'), false);
    assert.deepEqual(discards, ['local-draft-a'], 'the draft is released only after Mux confirms');
    // readFile stays bounded: a caller can never pull a large file into memory.
    await assert.rejects(on.native.storyMediaFiles({ kind: 'camera', relativePaths: [segmentPaths[0]] })[0](), { message: TOO_LONG });

    // Exactly the recorder budget is allowed; one byte more is rejected before reserving or contacting Mux.
    setFiles(segmentPaths, [CAMERA_MAX_BYTES]);
    assert.equal(on.native.storyMediaFiles({ kind: 'camera', relativePaths: [segmentPaths[0]] }).length, 1);
    setFiles(segmentPaths, [CAMERA_MAX_BYTES + 1]);
    log = muxHarness();
    await assert.rejects(on.submit.submitStory(draftFor({ kind: 'file', relativePath: segmentPaths[0] }), undefined, {
      files: on.native.storyMediaFiles, uploadFile: on.native.uploadStoryMediaFile,
      publish() { assert.fail('over-budget must not publish'); },
      discard() { assert.fail('over-budget must keep the draft'); },
      reserveDraftBookshelf() { assert.fail('over-budget must not reserve'); },
    }), { message: TOO_LONG });
    assert.deepEqual(log.createUpload, []);
    assert.deepEqual(log.events, [], 'no begin_story_upload before the budget check');
    // Several segments may each exceed 50 MiB on Mux (streamed), but one over the recorder budget is rejected.
    setFiles(segmentPaths, [3, MAX_BYTES + 1, 3]);
    assert.equal(on.native.storyMediaFiles(cameraSource).length, 3);
    setFiles(segmentPaths, [3, CAMERA_MAX_BYTES + 1, 3]);
    assert.throws(() => on.native.storyMediaFiles(cameraSource), { message: TOO_LONG });

    // Non-2xx and thrown uploads keep the draft and surface only the generic message; the URL is never logged.
    for (const outcome of [500, 403, new Error(`Synthetic native failure for ${UPLOAD_URL}`)]) {
      setFiles(segmentPaths, [large]);
      log = muxHarness();
      globalThis.testUploadOutcome = outcome;
      for (const name of consoleMethods) console[name] = (...args) => log.consoleOutput.push(args.join(' '));
      discards = [];
      let thrown;
      try { await submitStreaming({ kind: 'file', relativePath: segmentPaths[0] }, undefined, log, discards); }
      catch (error) { thrown = error; }
      Object.assign(console, realConsole);
      assert.equal(thrown?.message, GENERIC);
      assert.equal(JSON.stringify([thrown?.message, log.consoleOutput]).includes('secret-synthetic-path'), false, 'the upload URL is never surfaced or logged');
      assert.deepEqual(discards, [], 'a failed upload keeps the draft');
      assert.equal(log.invoke, 0, 'a failed upload never polls for publication');
    }

    // Publication timeout: samples wait 3 minutes, camera files up to 20.
    for (const [label, media, minutes] of [
      ['camera', { kind: 'file', relativePath: segmentPaths[0] }, 20],
      ['sample', { kind: 'sample', sampleKey: 'sample-recording' }, 3],
    ]) {
      setFiles(segmentPaths);
      log = muxHarness({ statuses: ['processing'] });
      useVirtualClock();
      const started = clock.now;
      try {
        await assert.rejects(submitStreaming(media, undefined, log), { message: GENERIC });
      } finally { useRealClock(); }
      assert.equal(clock.now - started, minutes * 60 * 1000, `${label} publication waits ${minutes} minutes`);
      assert.equal(log.invoke, minutes * 30);
    }

    // After a timeout the retry does not upload again: mux-upload reports the finished upload.
    setFiles(segmentPaths);
    log = muxHarness({ statuses: ['processing'] });
    discards = [];
    useVirtualClock();
    try {
      await assert.rejects(submitStreaming({ kind: 'file', relativePath: segmentPaths[0] }, undefined, log, discards), { message: GENERIC });
      assert.equal(globalThis.testUploads.length, 1);
      assert.deepEqual(discards, [], 'the draft survives the timeout');
      // mux-upload now reports the upload as finished (Mux already has the asset).
      const retryLog = muxHarness({ statuses: ['processing', 'ready'], uploaded: true });
      published = await submitStreaming({ kind: 'file', relativePath: segmentPaths[0] }, undefined, retryLog, discards);
    } finally { useRealClock(); }
    assert.deepEqual(published, { storyId, linkedBookshelfIds: [shelf] });
    assert.equal(globalThis.testUploads.length, 1, 'a retry after a timeout does not re-upload');
    assert.deepEqual(discards, ['local-draft-a']);

    // A Story that already finished on Mux only waits: no reservation upload, no createUpload, no bytes.
    setFiles(segmentPaths);
    log = muxHarness({ existingProvider: 'mux' });
    await submitStreaming({ kind: 'file', relativePath: segmentPaths[0] }, undefined, log);
    assert.deepEqual(log.createUpload, []);
    assert.deepEqual(globalThis.testUploads, []);

    // The bundled sample on Mux keeps the in-memory fetch upload, never the native streamer.
    setFiles(segmentPaths);
    log = muxHarness();
    await submitStreaming({ kind: 'sample', sampleKey: 'sample-recording' }, undefined, log);
    assert.equal(log.puts, 1, 'the sample uploads with fetch');
    assert.deepEqual(globalThis.testUploads, []);

    // Selection fields reach mux-upload; cover URLs and notes never do.
    setFiles(segmentPaths);
    log = muxHarness();
    await submitStreaming({ kind: 'file', relativePath: segmentPaths[0] }, {
      storySelection: { type: 'book-reading', book: { title: 'Synthetic Book', author: 'Sample Author', source: 'curated', bookId: 'book-a', coverUrl: 'https://covers.example.com/a.png' } },
    }, log);
    assert.deepEqual(log.createUpload[0], {
      bookshelfId: shelf, bookshelfIds: [shelf], storyId, storyTitle: 'Synthetic title',
      storyType: 'book-reading', bookTitle: 'Synthetic Book', author: 'Sample Author', prompt: null,
    });
    assert.equal(JSON.stringify(log.createUpload).includes('covers.example.com'), false, 'cover URLs stay on the device');
    assert.equal(JSON.stringify(log.createUpload).includes('Synthetic note'), false, 'notes stay on the device');
    setFiles(segmentPaths);
    log = muxHarness();
    await submitStreaming({ kind: 'file', relativePath: segmentPaths[0] }, { storySelection: { type: 'personal', prompt: 'A synthetic prompt' } }, log);
    assert.deepEqual([log.createUpload[0].storyType, log.createUpload[0].bookTitle, log.createUpload[0].author, log.createUpload[0].prompt],
      ['personal', null, null, 'A synthetic prompt']);
    setFiles(segmentPaths);
    log = muxHarness();
    await submitStreaming({ kind: 'file', relativePath: segmentPaths[0] }, undefined, log);
    assert.equal(['storyType', 'bookTitle', 'author', 'prompt'].some((key) => key in log.createUpload[0]), false,
      'a draft without a selection keeps the older createUpload shape');

    // Several segments: one Mux asset each, sent one after another in play order, then one wait for publication.
    const segmentSizes = [400_000_000, 300_000_000, 200_000_000];
    const multiMedia = { kind: 'segments', relativePaths: segmentPaths };
    setFiles(segmentPaths, segmentSizes);
    log = muxHarness();
    globalThis.testTimeline = [];
    discards = [];
    published = await submitStreaming(multiMedia, undefined, log, discards);
    assert.deepEqual(published, { storyId, linkedBookshelfIds: [shelf] });
    assert.deepEqual(globalThis.testTimeline, [
      ['create', 0], ['upload', uriOf(segmentPaths[0])], ['create', 1], ['upload', uriOf(segmentPaths[1])],
      ['create', 2], ['upload', uriOf(segmentPaths[2])],
    ], 'each segment is created and streamed before the next one starts');
    assert.deepEqual(log.createUpload.map((input) => [input.segmentCount, input.segmentIndex]), [[3, 0], [3, 1], [3, 2]]);
    assert.deepEqual(log.createUpload.map((input) => [input.storyId, input.bookshelfId, input.storyTitle]),
      Array(3).fill([storyId, shelf, 'Synthetic title']));
    assert.deepEqual(globalThis.testUploads.map(({ uri, size, url }) => [uri, size, url]),
      segmentPaths.map((path, index) => [uriOf(path), segmentSizes[index], `${UPLOAD_URL}/${index}`]));
    assert.equal(globalThis.testIo.some(([kind]) => kind === 'read'), false, 'no segment is read into memory');
    assert.equal(log.invoke, 1, 'publication is awaited once, after the last segment');
    assert.equal(log.events.some(([name]) => name === 'object'), false);
    assert.deepEqual(discards, ['local-draft-a']);

    // A failure on segment 2 keeps the draft; the retry asks Mux for every segment but re-uploads only the missing one.
    setFiles(segmentPaths, segmentSizes);
    log = muxHarness();
    globalThis.testTimeline = [];
    globalThis.testUploadOutcome = (uri) => uri === uriOf(segmentPaths[2]) ? new Error(`Synthetic native failure for ${UPLOAD_URL}/2`) : undefined;
    discards = [];
    await assert.rejects(submitStreaming(multiMedia, undefined, log, discards), { message: GENERIC });
    assert.deepEqual(globalThis.testUploads.map(({ uri }) => uri), segmentPaths.map(uriOf), 'segments 0 and 1 were sent, segment 2 failed');
    assert.deepEqual(discards, [], 'the draft survives the failed segment');
    assert.equal(log.invoke, 0, 'a failed segment never polls for publication');
    globalThis.testUploadOutcome = undefined;
    globalThis.testUploads = [];
    log = muxHarness({ uploadedIndexes: new Set([0, 1]) });
    published = await submitStreaming(multiMedia, undefined, log, discards);
    assert.deepEqual(published, { storyId, linkedBookshelfIds: [shelf] });
    assert.deepEqual(log.createUpload.map((input) => input.segmentIndex), [0, 1, 2], 'a retry asks about every segment');
    assert.deepEqual(globalThis.testUploads.map(({ uri, url }) => [uri, url]), [[uriOf(segmentPaths[2]), `${UPLOAD_URL}/2`]],
      'only the missing segment is uploaded again');
    assert.deepEqual(discards, ['local-draft-a']);
    delete globalThis.testTimeline;

    // The SUM of segments is bounded by the recorder budget, before anything is reserved or contacted.
    setFiles(segmentPaths, [600_000_000, 500_000_000, 3]);
    log = muxHarness();
    await assert.rejects(on.submit.submitStory(draftFor(multiMedia), undefined, {
      files: on.native.storyMediaFiles, uploadFile: on.native.uploadStoryMediaFile,
      publish() { assert.fail('an over-budget sum must not publish'); },
      discard() { assert.fail('an over-budget sum must keep the draft'); },
      reserveDraftBookshelf() { assert.fail('an over-budget sum must not reserve'); },
    }), { message: TOO_LONG });
    assert.deepEqual(log.createUpload, []);
    assert.deepEqual(log.events, []);
    setFiles(segmentPaths, [CAMERA_MAX_BYTES - 6, 3, 3]);
    assert.equal(on.native.storyMediaFiles(cameraSource).length, 3, 'a sum of exactly the budget is allowed');
    setFiles(segmentPaths, [CAMERA_MAX_BYTES - 5, 3, 3]);
    assert.throws(() => on.native.storyMediaFiles(cameraSource), { message: TOO_LONG });
    // Over-budget bytes are also refused at upload time even if a caller skips the up-front check.
    setFiles(segmentPaths, [CAMERA_MAX_BYTES + 1, 3, 3]);
    await assert.rejects(on.native.uploadStoryMediaFile(cameraSource, 0, UPLOAD_URL), { message: TOO_LONG });

    // Playback of a multi-segment Mux Story: the ordered list is validated like a single source.
    const playbackStoryId = '20000000-0000-4000-8000-000000000124';
    const hlsUrl = (id, extra = '') => `https://stream.mux.com/${id}.m3u8?token=synthetic-token-${id}${extra}`;
    const openStory = async (tokenData) => {
      globalThis.testClient = {
        from(table) {
          return {
            select() { return this; }, eq() { return this; },
            async in() { return { data: table === 'stories' ? [{ id: playbackStoryId, media_provider: 'mux' }] : [], error: null }; },
            async maybeSingle() {
              return { data: {
                id: playbackStoryId, created_by: 'camera-reader-a', story_type: 'personal', title: 'Synthetic title',
                book_title: null, author: null, prompt: null, created_at: '2026-10-18T12:00:00.000Z', media_paths: null,
              }, error: null };
            },
          };
        },
        functions: { async invoke(name, options) {
          assert.equal(name, 'mux-playback-token');
          assert.deepEqual(options.body, { storyId: playbackStoryId });
          return { data: tokenData(), error: null };
        } },
      };
      return on.repository.getStory(playbackStoryId, { id: reader.id, role: 'reader' });
    };
    const future = () => Date.now() + 45 * 60 * 1000;
    const ids = ['segment-a', 'segment-b', 'segment-c'];
    const story = await openStory(() => ({ sources: ids.map((id) => hlsUrl(id)), expiresAt: future() }));
    assert.deepEqual(story.playbackSource, ids.map((id) => hlsUrl(id)), 'segments play in the order the server returned them');
    assert.ok(story.playbackExpiresAt > Date.now());
    assert.deepEqual((await story.refreshPlayback()).source, ids.map((id) => hlsUrl(id)), 'a refresh signs the whole list again');
    const single = await openStory(() => ({ source: hlsUrl('segment-a'), expiresAt: future() }));
    assert.equal(single.playbackSource, hlsUrl('segment-a'), 'a single-asset Story keeps a string source');
    const oneInList = await openStory(() => ({ sources: [hlsUrl('segment-a')], expiresAt: future() }));
    assert.equal(oneInList.playbackSource, hlsUrl('segment-a'));
    const malformed = [
      { sources: 'not-a-list' }, { sources: [] }, { sources: [hlsUrl('a'), 'http://stream.mux.com/b.m3u8?token=t'] },
      { sources: [hlsUrl('a'), 'https://evil.example.com/b.m3u8?token=t'] }, { sources: [hlsUrl('a'), 'https://stream.mux.com/b.m3u8'] },
      { sources: [hlsUrl('a'), 'https://stream.mux.com/b.mp4?token=t'] }, { sources: [hlsUrl('a'), 42] },
      { sources: [hlsUrl('a'), 'not a url'] }, { sources: Array.from({ length: 21 }, (_, index) => hlsUrl(`s${index}`)) },
      { sources: [hlsUrl('a'), hlsUrl('b')], expiresAt: Date.now() - 1 }, { sources: [hlsUrl('a'), hlsUrl('b')], expiresAt: 'soon' },
      { sources: [hlsUrl('a'), hlsUrl('b')], expiresAt: Number.NaN },
      { source: hlsUrl('a'), sources: [hlsUrl('a'), 'https://evil.example.com/b.m3u8?token=t'] }, {},
    ];
    for (const data of malformed) {
      await assert.rejects(openStory(() => ({ expiresAt: future(), ...data })), /^Error: Could not open this Story media$/,
        `rejects ${JSON.stringify(data).slice(0, 80)}`);
    }
  } finally {
    Object.assign(console, realConsole);
    useRealClock();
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
  for (const name of ['testUploads', 'testUploadOutcome', 'testClient', 'testIo', 'testFiles', 'testClipUris', 'testMuxCreateUpload', 'testTimeline', '__DEV__']) delete globalThis[name];
  await rm(directory, { recursive: true, force: true });
}
