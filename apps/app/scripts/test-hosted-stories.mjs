import assert from 'node:assert/strict';
import { createTsTestLoader, loadTsModule } from './ts-test-loader.mjs';

const originalFetch = globalThis.fetch;
const originalDev = globalThis.__DEV__;
const hadDev = Object.hasOwn(globalThis, '__DEV__');
const originalStoryProvider = process.env.EXPO_PUBLIC_STORY_REPOSITORY;
const originalAuthProvider = process.env.EXPO_PUBLIC_AUTH_PROVIDER;
try {
  const constants = { expoConfig: { extra: {} } };
  const sampleMedia = {
    sampleClipByKey: {
      'sample-recording': 101, 'other-sample': 102, 'path-sample': 'file://camera/take.mp4',
    },
  };
  const io = [];
  const mediaHost = {
    Asset: {
      fromModule(source) {
        io.push(['asset', source]);
        return {
          uri: 'https://bundled.example/sample.mp4',
          localUri: 'file://bundled/sample.mp4',
          async downloadAsync() { io.push(['download']); },
        };
      },
    },
    File: class {
      constructor(uri) { io.push(['file', uri]); }
      exists = true;
      size = 1;
      async arrayBuffer() { io.push(['read']); return new Uint8Array([1]).buffer; }
    },
    UploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
    UploadTask: class {},
  };
  const sharedStubs = {
    'expo-constants': { __esModule: true, default: constants },
    '@/fixtures/sample-media': sampleMedia,
    '@/data/local-store': { localStore: { resolveClipUri() { return undefined; } } },
    'expo-asset': mediaHost,
    'expo-file-system': mediaHost,
  };

  for (const [dev, preview, hostedOpen, auth, stories, expected] of [
    [false, false, false, 'supabase', 'supabase', false],
    [true, false, false, 'supabase', 'supabase', true],
    [true, false, false, undefined, undefined, true],
    [false, true, false, 'supabase', 'supabase', true],
    [false, false, true, undefined, undefined, true],
    [false, 'true', false, 'supabase', 'supabase', false],
    [true, false, false, 'local', 'supabase', false],
    [true, false, false, 'supabase', 'local', false],
  ]) {
    if (stories === undefined) delete process.env.EXPO_PUBLIC_STORY_REPOSITORY;
    else process.env.EXPO_PUBLIC_STORY_REPOSITORY = stories;
    if (auth === undefined) delete process.env.EXPO_PUBLIC_AUTH_PROVIDER;
    else process.env.EXPO_PUBLIC_AUTH_PROVIDER = auth;
    constants.expoConfig.extra.familyStoryDevPreview = preview;
    constants.expoConfig.extra.familyStoryHostedEnabled = hostedOpen;
    const module = loadTsModule('@/data/hosted-preview', { dev, stubs: sharedStubs });
    assert.equal(module.supabaseStoriesSelected, expected, 'hosted access requires a dev/preview/open-production build and non-local providers');
  }

  const loader = createTsTestLoader({ stubs: sharedStubs });
  const { assertHostedSampleModule } = loader.load('@/data/hosted-preview');
  const rejectionMessage = 'Hosted preview is sample-clip only. Choose “Use sample clip” for a synthetic hosted upload; camera recordings stay on this device and never go to Mux.';
  const invalidSources = ['file://camera/take.mp4', '/camera/take.mp4', 'take.mp4', '101', 102, NaN, null, undefined, { uri: 'file://camera/take.mp4' }];
  globalThis.__DEV__ = true;
  for (const source of invalidSources) {
    assert.throws(() => assertHostedSampleModule(source), { message: rejectionMessage });
  }
  assertHostedSampleModule(101);
  globalThis.__DEV__ = false;
  assert.throws(() => assertHostedSampleModule('file://camera/take.mp4'), { message: 'Hosted preview accepts only the bundled sample clip for uploads.' },
    'the allowlist also applies to non-DEV preview builds');
  globalThis.__DEV__ = true;

  globalThis.fetch = async (uri) => {
    io.push(['fetch', uri]);
    return { ok: true, async arrayBuffer() { io.push(['read']); return new Uint8Array([1]).buffer; } };
  };
  for (const name of ['read-story-media', 'read-story-media.web']) {
    const { storyMediaFiles } = loader.load(`@/data/${name}`);
    for (const source of invalidSources) {
      io.length = 0;
      assert.throws(() => storyMediaFiles(source), { message: rejectionMessage });
      assert.deepEqual(io, [], `${name} must reject paths before asset resolution, file access, or fetch`);
    }
    const files = storyMediaFiles(101);
    assert.equal(files.length, 1);
    assert.deepEqual([...new Uint8Array(await files[0]())], [1], `${name} accepts the bundled module`);
    assert.deepEqual(io[0], ['asset', 101]);
  }

  const { submitStory } = loader.load('@/data/submit-story');
  const draft = {
    id: 'local-test-submission', readerId: 'test-reader', bookshelfId: 'test-shelf',
    state: 'draft', title: 'Synthetic title', note: 'Synthetic note',
    media: { kind: 'sample', sampleKey: 'sample-recording' },
  };
  const original = structuredClone(draft);
  const events = [];
  const reservationAttempts = [];
  let received;
  const dependencies = {
    files(source) {
      assert.equal(source, 101, 'readers receive only the allowlisted bundled module');
      return [async () => new Uint8Array([1]).buffer];
    },
    async publish(upload) {
      received = upload;
      assert.equal(events.length, 0, 'local bytes must remain until finalization');
      assert.equal(upload.mediaSource, 101);
      assert.equal(upload.fileCount, 1);
      assert.deepEqual([...new Uint8Array(await upload.readFile(0))], [1]);
      events.push('finalized');
      return { storyId: 'hosted-test-story', linkedBookshelfIds: upload.bookshelfIds.slice(0, 2) };
    },
    async discard(id) { events.push(['discard', id]); },
    async reserveDraftBookshelf(...args) { reservationAttempts.push(args); },
  };
  for (const media of [
    { kind: 'file', relativePath: 'clips/camera-take.mp4' },
    { kind: 'segments', relativePaths: ['clips/camera-take.mp4'] },
    { kind: 'sample', sampleKey: 'unknown' },
    { kind: 'sample', sampleKey: 'other-sample' },
    { kind: 'sample', sampleKey: 'path-sample' },
    { kind: 'sample', sampleKey: '__proto__' },
    'file://camera/take.mp4', '/camera/take.mp4', null,
  ]) {
    const cameraDraft = { ...draft, media };
    const savedDraft = structuredClone(cameraDraft);
    await assert.rejects(submitStory(cameraDraft, undefined, {
      files() { assert.fail('rejected media must never create a byte reader'); },
      publish() { assert.fail('rejected media must never upload or publish'); },
      discard() { assert.fail('rejected media must never discard the local draft'); },
    }), { message: rejectionMessage });
    assert.deepEqual(cameraDraft, savedDraft, 'rejection preserves the draft and its local note');
  }
  assert.deepEqual(await submitStory(draft, undefined, dependencies), {
    storyId: 'hosted-test-story', linkedBookshelfIds: [draft.bookshelfId],
  });
  assert.deepEqual(events, ['finalized', ['discard', draft.id]]);
  assert.equal(received.submissionId, draft.id);
  assert.equal(received.bookshelfId, draft.bookshelfId);
  assert.equal(received.reservedBookshelfId, draft.bookshelfId);
  assert.deepEqual(received.bookshelfIds, [draft.bookshelfId], 'the original Bookshelf stays selected by default');
  assert.equal(received.readerId, draft.readerId);
  assert.equal(received.title, draft.title);
  assert.equal(received.note, 'Synthetic note', 'hosted submission forwards the sanitized listener note');
  assert.deepEqual(draft, original, 'submission must not edit the recovery manifest');
  assert.deepEqual(reservationAttempts.at(-1), [draft.id, draft.readerId, draft.bookshelfId],
    'the primary Bookshelf is persisted before publication starts');

  events.length = 0;
  const selectedWithoutStart = ['test-shelf-b', 'test-shelf-c', 'test-shelf-d'];
  const selectedPublish = await submitStory(draft, {
    bookshelfIds: selectedWithoutStart,
    primaryBookshelfId: 'test-shelf-b',
  }, dependencies);
  assert.equal(received.bookshelfId, 'test-shelf-b', 'submission reserves on the selected primary Bookshelf');
  assert.equal(received.reservedBookshelfId, 'test-shelf-b');
  assert.deepEqual(received.bookshelfIds, selectedWithoutStart,
    'submission can publish to three selected Bookshelves without the starting Bookshelf');
  assert.deepEqual(selectedPublish.linkedBookshelfIds, selectedWithoutStart.slice(0, 2),
    'submission carries through only the Bookshelves returned as actively linked');
  assert.deepEqual(events, ['finalized', ['discard', draft.id]]);

  events.length = 0;
  const pinnedDraft = {
    ...draft,
    reservedBookshelfId: 'test-shelf-b',
    selectedBookshelfIds: ['test-shelf-c', 'test-shelf-b'],
  };
  await submitStory(pinnedDraft, {
    bookshelfIds: ['test-shelf-c', 'test-shelf-b'],
    primaryBookshelfId: 'test-shelf-c',
  }, dependencies);
  assert.equal(received.bookshelfId, 'test-shelf-b', 'a saved reservation overrides changed selection order');
  assert.deepEqual(received.bookshelfIds, ['test-shelf-c', 'test-shelf-b']);
  assert.deepEqual(reservationAttempts.at(-1), [draft.id, draft.readerId, 'test-shelf-b']);

  events.length = 0;
  await submitStory(draft, { title: undefined, note: undefined }, dependencies);
  assert.equal(received.title, undefined, 'clearing optional text remains explicit');
  assert.equal(received.note, null);

  events.length = 0;
  const options = { title: 'Synthetic edited title', note: 'Synthetic local-only edited note' };
  await submitStory(draft, options, dependencies);
  assert.equal(received.note, 'Synthetic local-only edited note', 'an edited note is forwarded for hosted sync');
  assert.equal(options.note, 'Synthetic local-only edited note');
  assert.deepEqual(draft, original);

  let discarded = false;
  const offline = { ...dependencies, async publish() { throw new Error('Synthetic failure'); }, async discard() { discarded = true; } };
  await assert.rejects(submitStory(draft, undefined, offline), /Synthetic failure/);
  assert.equal(discarded, false, 'failed publication retains every local take');
  assert.deepEqual(draft, original);

  for (const linkedBookshelfIds of [[], ['test-shelf-unrequested']]) {
    await assert.rejects(submitStory(draft, undefined, {
      ...dependencies,
      async publish() { return { storyId: 'hosted-test-story', linkedBookshelfIds }; },
      async discard() { assert.fail('no confirmed destination must retain the draft'); },
    }), /Your Story is still here/);
  }

  const replacement = { ...draft, submissionId: 'local-replacement' };
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const firstAttempt = submitStory(replacement, undefined, {
    ...dependencies,
    async publish(upload) {
      assert.equal(upload.submissionId, replacement.submissionId);
      await pending;
      throw new Error('Offline');
    },
    async discard() { assert.fail('a failed replacement must retain the draft'); },
  });
  await assert.rejects(submitStory(replacement, undefined, dependencies), /already being added/);
  release();
  await assert.rejects(firstAttempt, /Offline/);
  events.length = 0;
  await submitStory(replacement, undefined, dependencies);
  assert.equal(received.submissionId, replacement.submissionId, 'retry reuses the same replacement submission');
  assert.deepEqual(events, ['finalized', ['discard', draft.id]], 'local cleanup still uses the draft id');

  const { remoteStorySnapshot } = loader.load('@/data/remote-story-snapshot');
  const deleted = [];
  const restored = [];
  const noteEdits = [];
  const writes = {
    async updateStoryTitle() {},
    async updateStoryNote(...args) { noteEdits.push(args); },
    async deleteStory(...args) { deleted.push(args); },
    async restoreStory(...args) { restored.push(args); },
  };
  const rows = [{ id: 'test-a', readerId: 'test-reader' }, { id: 'test-b', readerId: 'test-reader' }];
  const snapshot = remoteStorySnapshot('test-reader', [{ id: 'test-shelf', viewerRole: 'reader' }], new Map([['test-shelf', rows]]), writes);
  const viewer = { id: 'test-reader', role: 'reader' };
  assert.equal(snapshot.getStory('test-a', viewer, 'test-shelf'), rows[0]);
  assert.equal(snapshot.getNextStory('test-shelf', 'test-a', viewer), rows[1]);
  await snapshot.updateStoryNote({ id: 'test-a', readerId: viewer.id }, 'Synthetic local note', viewer);
  assert.deepEqual(noteEdits.at(-1), [{ id: 'test-a', readerId: viewer.id }, 'Synthetic local note', viewer],
    'hosted snapshots route note writes to the supplied device repository');
  assert.equal(snapshot.getStory('test-a', viewer, 'other-shelf'), undefined);
  assert.deepEqual(snapshot.listStories('test-shelf', { id: 'other-reader', role: 'parent' }), []);
  assert.equal(snapshot.getStory('test-a', { id: 'other-reader', role: 'reader' }), undefined);
  await snapshot.deleteStory('test-a', viewer);
  assert.deepEqual(deleted, [['test-a', viewer, undefined, true]], 'a Reader creator is routed to whole-Story deletion');
  await assert.rejects(snapshot.deleteStory('test-a'), {
    message: 'Story unavailable',
  });
  await assert.rejects(snapshot.deleteStory('test-a', { id: 'other-reader', role: 'reader' }), {
    message: 'Story unavailable',
  });
  assert.equal(deleted.length, 1, 'non-owning viewers cannot reach the delete repository');
  await snapshot.restoreStory('test-a', viewer, 'test-shelf');
  assert.deepEqual(restored, [['test-a', viewer, 'test-shelf']], 'Reader restore uses the current shelf context');
  await assert.rejects(snapshot.restoreStory('test-a', { id: 'other-reader', role: 'reader' }, 'test-shelf'), {
    message: 'Story unavailable',
  });
  const parentSnapshot = remoteStorySnapshot('test-parent', [{ id: 'test-shelf-a', viewerRole: 'parent' }], new Map(), writes);
  const parent = { id: 'test-parent', role: 'parent' };
  await parentSnapshot.deleteStory('test-a', parent, 'test-shelf-a');
  assert.deepEqual(deleted.at(-1), ['test-a', parent, 'test-shelf-a'], 'Parent delete forwards a bookshelf-scoped unlink');
  await parentSnapshot.restoreStory('test-a', parent, 'test-shelf-a');
  assert.deepEqual(restored.at(-1), ['test-a', parent, 'test-shelf-a'], 'Parent restore uses the same Bookshelf');
  assert.deepEqual(snapshot.listBookshelves(), [], 'a missing viewer fails closed');
  assert.equal(snapshot.getBookshelf('test-shelf'), undefined);
  assert.deepEqual(snapshot.listStories('test-shelf'), []);
  assert.equal(snapshot.getStory('test-a'), undefined);
  assert.equal(snapshot.getNextStory('test-shelf', 'test-a'), undefined);
  assert.deepEqual(remoteStorySnapshot('', [{ id: 'test-shelf' }], new Map([['test-shelf', rows]]), writes)
    .listStories('test-shelf', { id: '', role: 'reader' }), [], 'an empty owner cannot authorize a viewer');
  assert.deepEqual(remoteStorySnapshot('', [], new Map(), writes).listStories('test-shelf', viewer), [],
    'a signed-out or failed remote fetch contains no local fixture fallback');
  console.log('Hosted preview selection, sample-only readers/publication, local-only notes, snapshots, and safe submission passed.');
} finally {
  globalThis.fetch = originalFetch;
  if (hadDev) globalThis.__DEV__ = originalDev;
  else delete globalThis.__DEV__;
  if (originalStoryProvider === undefined) delete process.env.EXPO_PUBLIC_STORY_REPOSITORY;
  else process.env.EXPO_PUBLIC_STORY_REPOSITORY = originalStoryProvider;
  if (originalAuthProvider === undefined) delete process.env.EXPO_PUBLIC_AUTH_PROVIDER;
  else process.env.EXPO_PUBLIC_AUTH_PROVIDER = originalAuthProvider;
}
