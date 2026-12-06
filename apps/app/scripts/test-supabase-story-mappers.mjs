import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'supabase-story-mappers-'));
const originalMuxFlag = process.env.EXPO_PUBLIC_MUX_UPLOAD;
const originalFetch = globalThis.fetch;
delete process.env.EXPO_PUBLIC_MUX_UPLOAD;
try {
  for (const name of ['story-summary', 'story-title-permissions', 'supabase-story-mappers', 'sweep-policy', 'local-manifest-core', 'story-media', 'hosted-preview']) {
    const source = await readFile(new URL(`../src/data/${name}.ts`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    await writeFile(
      join(directory, `${name}.mjs`),
      outputText
        .replaceAll("'./story-summary'", "'./story-summary.mjs'")
        .replaceAll("'./story-title-permissions'", "'./story-title-permissions.mjs'")
        .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'")
        .replaceAll("'expo-constants'", "'./constants.mjs'")
        .replaceAll("'@/fixtures/sample-media'", "'./sample-media.mjs'")
        .replaceAll("'./sweep-policy'", "'./sweep-policy.mjs'")
        .replaceAll("'./story-media'", "'./story-media.mjs'")
        .replaceAll("'@/domain/family-setup'", "'./family-setup.mjs'"),
    );
  }
  const familySetupSource = await readFile(new URL('../src/domain/family-setup.ts', import.meta.url), 'utf8');
  const familySetupModule = ts.transpileModule(familySetupSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  await writeFile(join(directory, 'family-setup.mjs'), familySetupModule.outputText);
  await writeFile(join(directory, 'constants.mjs'), 'export default { expoConfig: { extra: {} } };');
  await writeFile(join(directory, 'sample-media.mjs'), "export const sampleClipByKey = { 'sample-recording': 101 };");
  await writeFile(join(directory, 'story-repository.mjs'), "export { canEditStoryTitle } from './story-title-permissions.mjs';");
  globalThis.__DEV__ = true;
  const repositorySource = await readFile(new URL('../src/data/supabase-story-repository.ts', import.meta.url), 'utf8');
  const repositoryText = ts.transpileModule(repositorySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
    .replaceAll("'./story-title-permissions'", "'./story-title-permissions.mjs'")
    .replaceAll("'./story-summary'", "'./story-summary.mjs'")
    .replaceAll("'@/data/supabase-client'", "'./supabase-client.mjs'")
    .replaceAll("'@/data/story-repository'", "'./story-repository.mjs'")
    .replaceAll("'@/data/story-summary'", "'./story-summary.mjs'")
    .replaceAll("'@/data/supabase-story-mappers'", "'./supabase-story-mappers.mjs'")
    .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'")
    .replaceAll("'./hosted-preview'", "'./hosted-preview.mjs'")
    .replaceAll("'@/domain/family-setup'", "'./family-setup.mjs'")
    .replaceAll("'./story-media'", "'./story-media.mjs'")
    .replaceAll("'./mux-upload'", "'./mux-upload.mjs'");
  await writeFile(join(directory, 'supabase-story-repository.mjs'), repositoryText);
  await writeFile(join(directory, 'supabase-client.mjs'), `
export let activeClient;
export function setClient(client) { activeClient = client; }
export async function getSupabaseClient() { return activeClient; }
`);
  await writeFile(join(directory, 'mux-upload.mjs'), `
export const muxUploader = { createUpload(input) { return globalThis.testMuxCreateUpload(input); } };
`);

  const { mapBookshelfRecord, mapStoryLinkRecord, mapStoryRecord } = await import(
    pathToFileURL(join(directory, 'supabase-story-mappers.mjs'))
  );
  const { displayStoryTitle } = await import(pathToFileURL(join(directory, 'story-summary.mjs')));

  assert.deepEqual(mapBookshelfRecord({ id: 'shelf-a', child_name: 'Test Child A' }), {
    id: 'shelf-a',
    childName: 'Test Child A',
    name: "Test Child A’s Bookshelf",
  });
  assert.deepEqual(mapBookshelfRecord({
    id: 'shelf-parent',
    owner_id: 'parent-a',
    child_name: 'Legacy Name',
    child: { id: 'child-a', name: 'Current Name', avatar_key: 'flower' },
  }), {
    id: 'shelf-parent',
    ownerId: 'parent-a',
    childId: 'child-a',
    childAvatarKey: 'flower',
    childName: 'Current Name',
    name: "Current Name’s Bookshelf",
  }, 'normalized Child profile data takes precedence while legacy rows stay readable');
  assert.deepEqual(mapBookshelfRecord({
    id: 'shelf-bad-avatar',
    child_name: 'Test Child',
    child: { id: 'child-b', name: null, avatar_key: 'remote-url' },
  }), {
    id: 'shelf-bad-avatar',
    childId: 'child-b',
    childName: 'Test Child',
    name: "Test Child’s Bookshelf",
  }, 'unknown avatars and blank normalized names fail closed to the legacy name');
  assert.deepEqual(mapBookshelfRecord({
    id: 'shelf-photo',
    child_name: 'Photo Child',
    child: {
      id: 'child-photo',
      name: 'Photo Child',
      avatar_key: 'leaf',
      photo_path: '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333.jpg',
    },
  }).childPhotoPath, '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333.jpg');
  assert.equal(mapBookshelfRecord({
    id: 'shelf-bad-photo',
    child_name: 'Photo Child',
    child: { id: 'child-photo', name: 'Photo Child', photo_path: 'https://example.com/photo.jpg' },
  }).childPhotoPath, undefined);
  assert.deepEqual(mapBookshelfRecord({ id: 'shelf-b', child_name: '  ' }), {
    id: 'shelf-b',
    childName: undefined,
    name: 'Your Bookshelf',
  });

  const book = mapStoryRecord({
    id: 'story-book-a',
    created_by: 'reader-a',
    story_type: 'book-reading',
    title: '  The Reader Title  ',
    book_title: 'The Test Book',
    author: 'Test Author',
    prompt: null,
    created_at: '2026-10-15T12:00:00.000Z',
  });
  assert.deepEqual(book, {
    id: 'story-book-a',
    readerId: 'reader-a',
    customTitle: 'The Reader Title',
    titleEditable: true,
    type: 'book-reading',
    title: 'The Reader Title',
    author: 'Test Author',
    readerName: 'someone special',
    readerNameMissing: true,
    createdAt: '2026-10-15T12:00:00.000Z',
  });
  assert.equal(book.playbackSource, undefined);
  assert.equal(mapStoryRecord({
    id: 'story-book-fallback',
    created_by: 'reader-a',
    story_type: 'book-reading',
    title: '  \n\t ',
    book_title: '  The Fallback Book  ',
    author: 'Test Author',
    prompt: null,
    created_at: '2026-10-15T12:00:00.000Z',
  }).title, 'The Fallback Book', 'cloud Book Readings fall back to the Book title when no custom title is set');
  assert.equal(mapStoryRecord({
    id: 'story-book-untitled',
    created_by: 'reader-a',
    story_type: 'book-reading',
    title: '  ',
    book_title: '  ',
    author: 'Test Author',
    prompt: null,
    created_at: '2026-10-15T12:00:00.000Z',
  }).title, 'Untitled Story');

  const personalRecord = {
    id: 'story-personal-a',
    created_by: 'reader-b',
    story_type: 'personal',
    title: null,
    author: null,
    prompt: 'A synthetic memory',
    created_at: '2026-10-15T13:00:00.000Z',
  };
  const personal = mapStoryRecord(personalRecord);
  assert.equal(personal.title, 'A synthetic memory');
  assert.equal(personal.readerId, 'reader-b');
  assert.equal(personal.customTitle, undefined);
  assert.equal(personal.titleEditable, true);
  assert.equal(
    mapStoryRecord({ ...personalRecord, prompt: null }).title,
    'Untitled Story',
  );
  assert.equal(mapStoryRecord({ ...personalRecord, title: ' \n\t ' }).title, 'A synthetic memory');
  assert.equal(
    mapStoryRecord({ ...personalRecord, prompt: '  A\t\n\u0001 prompt\r with   controls  ' }).title,
    'A prompt with controls',
    'personal prompt fallback collapses runs of whitespace and control characters',
  );
  assert.equal(
    mapStoryRecord({
      ...personalRecord,
      story_type: 'book-reading',
      prompt: null,
      book_title: '  A\t\n\u0001 Book\r title  ',
    }).title,
    'A Book title',
    'Book title fallback collapses runs of whitespace and control characters',
  );
  assert.equal(
    mapStoryRecord({ ...personalRecord, prompt: ' \t\n\u0001 ' }).title,
    'Untitled Story',
    'blank personal prompt fallback becomes Untitled Story',
  );
  assert.equal(
    mapStoryRecord({
      ...personalRecord,
      story_type: 'book-reading',
      prompt: null,
      book_title: ' \t\n\u0001 ',
    }).title,
    'Untitled Story',
    'blank Book title fallback becomes Untitled Story',
  );
  assert.equal(
    mapStoryRecord({ ...personalRecord, prompt: 'p'.repeat(61) }).title,
    'p'.repeat(60),
    'personal prompt fallback is capped at 60 ASCII characters',
  );
  assert.equal(
    mapStoryRecord({
      ...personalRecord,
      story_type: 'book-reading',
      prompt: null,
      book_title: 'b'.repeat(61),
    }).title,
    'b'.repeat(60),
    'Book title fallback is capped at 60 ASCII characters',
  );
  const sixtyCodePointPrompt = `${'a'.repeat(59)}😀`;
  const normalizedPrompt = mapStoryRecord({ ...personalRecord, prompt: sixtyCodePointPrompt }).title;
  assert.equal(normalizedPrompt, sixtyCodePointPrompt);
  assert.equal(Array.from(normalizedPrompt).length, 60, 'fallback cap counts Unicode code points');
  assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(normalizedPrompt), false,
    'fallback cap never splits an emoji surrogate pair');
  const sixtyEmoji = '😀'.repeat(60);
  const normalizedBookTitle = mapStoryRecord({
    ...personalRecord,
    story_type: 'book-reading',
    prompt: null,
    book_title: '😀'.repeat(61),
  }).title;
  assert.equal(normalizedBookTitle, sixtyEmoji);
  assert.equal(Array.from(normalizedBookTitle).length, 60, 'emoji fallback is capped at 60 code points');
  assert.equal(
    mapStoryRecord({ ...personalRecord, prompt: `${'x'.repeat(59)} more` }).title,
    'x'.repeat(59),
    'trailing space introduced by the 60-character cap is trimmed',
  );
  assert.equal(displayStoryTitle(null, sixtyCodePointPrompt), sixtyCodePointPrompt,
    'displayStoryTitle applies code-point normalization to its fallback');
  assert.equal(displayStoryTitle('  ', ' \t\n\u0001 '), 'Untitled Story',
    'displayStoryTitle treats a blank normalized fallback as missing');
  for (const [title, expected] of [
    ['  A\u0000\u202e\tTest\nTitle  ', 'A Test Title'],
    ['  ' + 'x'.repeat(61) + '  ', 'x'.repeat(60)],
    ['  ' + '😀'.repeat(61) + '  ', '😀'.repeat(60)],
    ['\u0000\u200b\u202e', undefined],
    [42, undefined],
  ]) {
    const mapped = mapStoryRecord({ ...personalRecord, title });
    assert.equal(mapped.customTitle, expected, 'read path sanitizes custom titles');
    assert.equal(mapped.title, expected ?? personalRecord.prompt, 'missing sanitized titles use the prompt');
    assert.equal(mapStoryRecord({ ...personalRecord, story_type: 'book-reading', prompt: null, title }).title,
      expected ?? 'Untitled Story');
  }
  assert.equal(mapStoryLinkRecord({ stories: book }).id, 'story-book-a');
  assert.equal(mapStoryLinkRecord({ stories: [personal] }).id, 'story-personal-a');
  assert.equal(mapStoryLinkRecord({ stories: null }), undefined);

  const { supabaseStoryRepository, isPermanentMuxStatusInvokeError } = await import(pathToFileURL(join(directory, 'supabase-story-repository.mjs')));
  const { setClient } = await import(pathToFileURL(join(directory, 'supabase-client.mjs')));
  const reader = { id: 'reader-a', role: 'reader' };
  const storyTarget = { id: 'story-a', readerId: reader.id };
  let request;
  const clientFor = ({ data = { id: 'story-a' }, error = null } = {}) => {
    request = { filters: [] };
    const query = {
      update(values) { request.values = values; return this; },
      eq(column, value) { request.filters.push([column, value]); return this; },
      select(columns) { request.columns = columns; return this; },
      async maybeSingle() { return { data, error }; },
    };
    return { from(table) { request.table = table; return query; } };
  };
  setClient(clientFor());
  await supabaseStoryRepository.updateStoryTitle(storyTarget, `  ${'x'.repeat(61)}  `, reader);
  assert.equal(request.table, 'stories');
  assert.equal(request.values.title, 'x'.repeat(60), 'Supabase Story title writes use the shared 60-character sanitizer');
  assert.deepEqual(request.filters, [['id', 'story-a'], ['created_by', 'reader-a']]);
  assert.equal(request.columns, 'id');
  setClient(clientFor());
  await supabaseStoryRepository.updateStoryTitle(storyTarget, '  \t  ', reader);
  assert.equal(request.values.title, null, 'a blank sanitized title clears the custom title');
  setClient(clientFor({ data: null }));
  await assert.rejects(supabaseStoryRepository.updateStoryTitle({ id: 'missing-story', readerId: reader.id }, 'Title', reader), /Could not save this Story title/,
    'an RLS-hidden or missing update target fails closed when zero rows update');
  setClient(clientFor({ data: null, error: new Error('synthetic Supabase failure') }));
  await assert.rejects(supabaseStoryRepository.updateStoryTitle(storyTarget, 'Title', reader), /Could not save this Story title/);
  await assert.rejects(supabaseStoryRepository.updateStoryTitle(storyTarget, 'Title', { id: 'parent-a', role: 'parent' }), /Only the Reader who recorded this Story can change its title\./);

  const cloudBook = {
    id: 'story-cloud-book',
    created_by: 'reader-a',
    story_type: 'book-reading',
    title: '  ',
    book_title: 'A Cloud Book',
    author: 'Test Author',
    prompt: null,
    created_at: '2026-10-15T12:00:00.000Z',
    note: 'Synthetic private hosted Story note',
  };
  const readRequests = [];
  setClient({
    from(table) {
      return {
        select(columns) { this.request = { table, columns }; readRequests.push(this.request); return this; },
        eq(column, value) {
          this.request.filters = [[column, value]];
          return this;
        },
        async is(column, value) {
          this.request.filters.push([column, value]);
          return { data: [{ stories: cloudBook }], error: null };
        },
        async in(column, value) {
          this.request.filters = [[column, value]];
          return { data: [{ user_id: 'reader-a', display_name: 'Sample Reader', avatar_key: 'bird' }], error: null };
        },
      };
    },
  });
  const cloudStories = await supabaseStoryRepository.listStories('shelf-a', { id: 'parent-a', role: 'parent' });
  const storyReadRequest = readRequests.find((request) => request.table === 'story_bookshelves');
  const profileReadRequest = readRequests.find((request) => request.table === 'profiles');
  assert.match(storyReadRequest.columns, /book_title/, 'cloud Book title is selected for display fallback');
  assert.doesNotMatch(storyReadRequest.columns, /\bnote\b/, 'hosted Story reads never select a note column');
  assert.deepEqual(storyReadRequest.filters, [['bookshelf_id', 'shelf-a'], ['removed_at', null]],
    'hosted Story listings exclude soft-removed Bookshelf links');
  assert.deepEqual(profileReadRequest.filters, [['user_id', ['reader-a']]],
    'hosted attribution loads only profiles for visible Story creators');
  assert.equal(cloudStories[0].title, 'A Cloud Book');
  assert.equal(cloudStories[0].note, undefined, 'hosted mapping ignores any note-like response field');
  assert.equal(cloudStories[0].readerName, 'Sample Reader');
  assert.equal(cloudStories[0].readerAvatarKey, 'bird');
  assert.equal(readRequests.some((request) => /media_provider/.test(request.columns)), false,
    'default Storage reads do not require migration 0013');

  const { STORY_MEDIA_MAX_BYTES } = await import(pathToFileURL(join(directory, 'story-media.mjs')));
  const upload = {
    submissionId: 'local-test-submission-started-on-test-shelf-a', bookshelfId: 'test-shelf-b',
    bookshelfIds: ['test-shelf-b', 'test-shelf-c', 'test-shelf-d'], readerId: reader.id,
    title: `  ${'x'.repeat(61)}  `, note: 'Synthetic private local Story note', mediaSource: 101, fileCount: 2,
    async readFile(index) { return new Uint8Array([index + 1]).buffer; },
  };
  const hostedId = 'test-hosted-story';
  const linkedBookshelfIds = ['test-shelf-b', 'test-shelf-d'];
  const uploadEvents = [];
  const publishArgumentsSeen = [];
  const uploadedObjects = new Map();
  const uploadWrites = [];
  let finalized = false;
  let failSecondSegment = true;
  let failFinalize = false;
  let failLookup = false;
  let publishAfterCheck = false;
  let clientCalls = 0;
  setClient({
    auth: { async getUser() { clientCalls++; return { data: { user: { id: reader.id } }, error: null }; } },
    from(table) {
      assert.equal(table, 'stories');
      return {
        select() { return this; }, eq() { return this; },
        async maybeSingle() {
          const data = finalized ? { id: hostedId } : null;
          if (publishAfterCheck) finalized = true;
          return { data, error: null };
        },
      };
    },
    storage: { from(bucket) {
      assert.equal(bucket, 'story-media');
      return {
        async upload(path, bytes, options) {
          uploadEvents.push(['object', path]);
          assert.equal(bytes.byteLength, 1);
          assert.deepEqual(options, { contentType: 'video/mp4', cacheControl: '0' }, 'uploads must never request an overwrite');
          if (finalized) return { error: new Error('Synthetic immutable media policy denial') };
          if (uploadedObjects.has(path)) return { error: new Error('Synthetic duplicate object') };
          if (failSecondSegment && path.endsWith('0001.mp4')) return { error: new Error('Synthetic private error') };
          uploadedObjects.set(path, [...new Uint8Array(bytes)]);
          uploadWrites.push(path);
          return { error: null };
        },
        async exists(path) {
          uploadEvents.push(['exists', path]);
          const data = uploadedObjects.has(path);
          return { data, error: failLookup || !data ? new Error('Synthetic private lookup error') : null };
        },
      };
    } },
    async rpc(name, args) {
      uploadEvents.push([name, args]);
      if (name === 'begin_story_upload') return { data: hostedId, error: null };
      assert.equal(name, 'publish_story_upload_to_bookshelves');
      publishArgumentsSeen.push(args);
      if (failFinalize) return { data: null, error: new Error('Synthetic finalization failure') };
      finalized = true;
      return { data: linkedBookshelfIds, error: null };
    },
  });
  for (const mediaSource of ['file://camera/take.mp4', '/camera/take.mp4', 'clips/take.mp4', '101', 102, null, undefined]) {
    await assert.rejects(supabaseStoryRepository.publishStory({
      ...upload, mediaSource,
      readFile() { assert.fail('disallowed media must be rejected before bytes are read'); },
    }), { message: 'Hosted preview is sample-clip only. Choose “Use sample clip” for a synthetic hosted upload; camera recordings stay on this device and never go to Mux.' });
    assert.equal(clientCalls, 0, 'disallowed media must be rejected before authorization/reservations');
    assert.deepEqual(uploadEvents, [], 'disallowed media must never upload or publish');
    assert.equal(uploadedObjects.size, 0);
  }
  await assert.rejects(supabaseStoryRepository.publishStory(upload), /^Error: Your Story is still here\. Please try again\.$/);
  assert.equal(uploadEvents.some(([name]) => name === 'publish_story_upload_to_bookshelves'), false,
    'partial media upload must never publish the Story');
  const firstPaths = uploadEvents.filter(([name]) => name === 'object').map(([, path]) => path);
  uploadEvents.length = 0;
  failSecondSegment = false;
  failFinalize = true;
  await assert.rejects(supabaseStoryRepository.publishStory(upload), /Your Story is still here/);
  assert.equal(finalized, false);
  assert.deepEqual(uploadWrites, firstPaths, 'a partial retry uploads only the missing segment');

  uploadEvents.length = 0;
  const reorderedReservationRetry = {
    ...upload,
    bookshelfId: 'test-shelf-c',
    bookshelfIds: ['test-shelf-c', 'test-shelf-b', 'test-shelf-d'],
    reservedBookshelfId: 'test-shelf-b',
  };
  await assert.rejects(supabaseStoryRepository.publishStory(reorderedReservationRetry), /Your Story is still here/);
  const retryBegin = uploadEvents.find(([name]) => name === 'begin_story_upload')[1];
  assert.equal(retryBegin.target_bookshelf_id, 'test-shelf-b',
    'a retry keeps the persisted reservation even when selected order changes');
  assert.ok(uploadEvents.filter(([name]) => name === 'exists').every(([, path]) => path.startsWith('test-shelf-b/')),
    'a retry checks objects under the reserved Bookshelf');
  assert.deepEqual(publishArgumentsSeen.at(-1).target_bookshelf_ids,
    ['test-shelf-c', 'test-shelf-b', 'test-shelf-d'], 'the retry keeps the Reader selection order');

  uploadEvents.length = 0;
  failLookup = true;
  await assert.rejects(supabaseStoryRepository.publishStory(upload), /Your Story is still here/);
  assert.equal(uploadEvents.some(([name]) => name === 'publish_story_upload_to_bookshelves'), false,
    'an upload error with an unverified existing object must not publish');
  failLookup = false;
  uploadEvents.length = 0;
  failFinalize = false;
  const published = await supabaseStoryRepository.publishStory(upload);
  assert.deepEqual(published, { storyId: hostedId, linkedBookshelfIds },
    'the provider returns only the active Bookshelf ids from the publish RPC');
  assert.deepEqual(uploadEvents.filter(([name]) => name === 'object').map(([, path]) => path), firstPaths,
    'retry reuses the same ordered id-only paths');
  assert.deepEqual(uploadEvents.filter(([name]) => name === 'exists').map(([, path]) => path), firstPaths,
    'retry verifies and skips objects that are already uploaded');
  assert.deepEqual(uploadWrites, firstPaths, 'finalization retries must not rewrite stored bytes');
  const [, publishArguments] = uploadEvents.at(-1);
  const beginArguments = uploadEvents.find(([name]) => name === 'begin_story_upload')[1];
  assert.equal(beginArguments.target_bookshelf_id, 'test-shelf-b',
    'begin_story_upload reserves on the primary Bookshelf even when the draft started on another');
  assert.ok(firstPaths.every(path => path.startsWith('test-shelf-b/')),
    'media paths use the primary Bookshelf reservation');
  assert.equal(publishArguments.story_title, 'x'.repeat(60));
  assert.equal(publishArguments.story_note, null, 'publication must ignore any supplied local note');
  assert.equal(JSON.stringify(publishArguments).includes(upload.note), false, 'the Supabase publication payload never contains local note text');
  assert.deepEqual(publishArguments.target_media_paths, firstPaths);
  assert.deepEqual(publishArguments.target_bookshelf_ids, ['test-shelf-b', 'test-shelf-c', 'test-shelf-d'],
    'the repository sends all three picked Bookshelf ids to the new RPC');
  assert.deepEqual(publishArgumentsSeen.slice(-3).map(args => args.target_bookshelf_ids), [
    ['test-shelf-b', 'test-shelf-c', 'test-shelf-d'],
    ['test-shelf-c', 'test-shelf-b', 'test-shelf-d'],
    ['test-shelf-b', 'test-shelf-c', 'test-shelf-d'],
  ], 'finalization retries send the current selected Bookshelf ids in their selected order');
  uploadEvents.length = 0;
  assert.deepEqual(await supabaseStoryRepository.publishStory(upload), { storyId: hostedId, linkedBookshelfIds });
  assert.deepEqual(uploadEvents.map(([name]) => name), ['begin_story_upload', 'publish_story_upload_to_bookshelves'],
    'retry after a lost successful finalization response asks for active links without overwriting media');

  // Another caller can publish after the initial Story lookup returns empty.
  // The retry still completes without changing any of that Story's bytes.
  finalized = false;
  publishAfterCheck = true;
  uploadEvents.length = 0;
  assert.deepEqual(await supabaseStoryRepository.publishStory({
    ...upload, async readFile() { return new Uint8Array([99]).buffer; },
  }), { storyId: hostedId, linkedBookshelfIds });
  assert.equal(uploadEvents.some(([name]) => name === 'object'), true, 'exercise the stale unpublished lookup');
  assert.deepEqual(uploadWrites, firstPaths, 'a concurrent publication blocks every later media write');
  assert.deepEqual([...uploadedObjects.values()], [[1], [2]], 'published bytes remain unchanged');
  publishAfterCheck = false;
  finalized = false;
  for (const fileCount of [0, -1, 1.5, 21, 512]) {
    const callsBefore = clientCalls;
    await assert.rejects(supabaseStoryRepository.publishStory({ ...upload, fileCount }), /Your Story is still here/);
    assert.equal(clientCalls, callsBefore, 'invalid segment counts fail before authorization or reservation');
  }
  await assert.rejects(supabaseStoryRepository.publishStory({ ...upload, readerId: 'other-reader' }), /Your Story is still here/);
  for (const byteLength of [0, STORY_MEDIA_MAX_BYTES + 1]) {
    uploadEvents.length = 0;
    await assert.rejects(supabaseStoryRepository.publishStory({ ...upload, async readFile() { return { byteLength }; } }), /Your Story is still here/);
    assert.equal(uploadEvents.some(([name]) => name === 'object'), false, 'bad sizes never reach Storage');
  }
  uploadEvents.length = 0;
  assert.deepEqual(await supabaseStoryRepository.publishStory({ ...upload, fileCount: 20 }), { storyId: hostedId, linkedBookshelfIds });
  assert.equal(uploadEvents.find(([name]) => name === 'publish_story_upload_to_bookshelves')[1].target_media_paths.length, 20,
    'the client accepts the twenty-segment boundary');

  let storyResult = { data: null, error: { code: '22P02' } };
  setClient({ from() { return { select() { return this; }, eq() { return this; }, is() { return this; }, async maybeSingle() { return storyResult; } }; } });
  assert.equal(await supabaseStoryRepository.getStory('malformed-id', reader), undefined);
  assert.equal(await supabaseStoryRepository.getStory('malformed-id', reader, 'shelf'), undefined);
  storyResult = { data: null, error: null };
  assert.equal(await supabaseStoryRepository.getStory('01234567-89ab-cdef-0123-456789abcdef', reader), undefined);
  storyResult = { data: null, error: { code: '500' } };
  await assert.rejects(supabaseStoryRepository.getStory('01234567-89ab-cdef-0123-456789abcdef', reader), /Could not load this Story/);

  let signingError = false;
  let signedCalls = 0;
  const signedStoryId = '20000000-0000-4000-8000-000000000123';
  const mediaPaths = [
    `00000000-0000-4000-8000-000000000010/${signedStoryId}/0000.mp4`,
    `00000000-0000-4000-8000-000000000010/${signedStoryId}/0001.mp4`,
  ];
  setClient({
    from() {
      return {
        select() { return this; }, eq() { return this; },
        async maybeSingle() { return { data: { ...cloudBook, id: signedStoryId, media_paths: mediaPaths }, error: null }; },
        async in(_column, userIds) {
          assert.deepEqual(userIds, ['reader-a']);
          return { data: [{ user_id: 'reader-a', display_name: 'Sample Reader', avatar_key: 'bird' }], error: null };
        },
      };
    },
    storage: { from(bucket) {
      assert.equal(bucket, 'story-media');
      return { async createSignedUrls(paths, ttl) {
        signedCalls++;
        assert.deepEqual(paths, mediaPaths);
        assert.equal(ttl, 300, 'private playback URLs expire in five minutes');
        return { data: paths.map((path, index) => ({ path, signedUrl: `https://media.example.com/test-${index}` })),
          error: signingError ? new Error('Synthetic private signing error') : null };
      } };
    } },
  });
  const playable = await supabaseStoryRepository.getStory(signedStoryId, reader);
  assert.deepEqual(playable.playbackSource,
    ['https://media.example.com/test-0', 'https://media.example.com/test-1']);
  assert.ok(playable.playbackExpiresAt > Date.now());
  assert.ok(playable.playbackExpiresAt <= Date.now() + 300_000);
  await supabaseStoryRepository.getStory(signedStoryId, reader);
  assert.equal(signedCalls, 2, 'opening the Player again signs fresh URLs');
  await playable.refreshPlayback();
  assert.equal(signedCalls, 3, 'the hosted Player can re-sign every segment without reopening the screen');
  signingError = true;
  await assert.rejects(playable.refreshPlayback(), /^Error: Could not open this Story media$/,
    'retry signing rechecks current Storage access and hides vendor errors');
  await assert.rejects(supabaseStoryRepository.getStory(signedStoryId, reader), /^Error: Could not open this Story media$/);

  process.env.EXPO_PUBLIC_MUX_UPLOAD = 'on';
  const muxCalls = [];
  let muxStoryPublished = false;
  const muxStory = {
    id: '20000000-0000-4000-8000-000000000124', created_by: 'reader-a', story_type: 'personal', title: 'Synthetic title',
    book_title: null, author: null, prompt: null, created_at: '2026-10-18T12:00:00.000Z', media_paths: null,
  };
  setClient({
    auth: { async getUser() { return { data: { user: { id: reader.id } }, error: null }; } },
    from(table) {
      return {
        select(columns) { this.columns = columns; return this; },
        eq() { return this; },
        async in(_column, ids) {
          if (table === 'stories') {
            assert.deepEqual(ids, [muxStory.id]);
            return { data: [{ id: muxStory.id, media_provider: 'mux' }], error: null };
          }
          assert.equal(table, 'profiles');
          assert.deepEqual(ids, ['reader-a']);
          return { data: [{ user_id: 'reader-a', display_name: 'Sample Reader', avatar_key: 'bird' }], error: null };
        },
        async maybeSingle() {
          return { data: muxStoryPublished ? { ...muxStory, media_provider: 'mux' } : null, error: null };
        },
      };
    },
    async rpc(name) {
      muxCalls.push(['rpc', name]);
      assert.equal(name, 'begin_story_upload');
      return { data: muxStory.id, error: null };
    },
    functions: { async invoke(name, options) {
      muxCalls.push(['function', name, options.body]);
      if (name === 'mux-upload-status') {
        muxStoryPublished = true;
        return { data: {
          status: 'ready', storyId: muxStory.id, linkedBookshelfIds: ['test-shelf-b', 'test-shelf-c'],
        }, error: null };
      }
      assert.equal(name, 'mux-playback-token');
      return { data: {
        source: 'https://stream.mux.com/test-playback.m3u8?token=synthetic-token',
        expiresAt: Date.now() + 45 * 60 * 1000,
      }, error: null };
    } },
  });
  globalThis.testMuxCreateUpload = async (input) => {
    muxCalls.push(['upload', input]);
    return { uploadId: 'test-upload-id', url: 'https://uploads.example.com/test', alreadyUploaded: false };
  };
  globalThis.fetch = async (url, options) => {
    muxCalls.push(['put', url, options]);
    assert.equal(url, 'https://uploads.example.com/test');
    assert.equal(options.method, 'PUT');
    return { ok: true };
  };
  const muxUpload = {
    ...upload, submissionId: 'mux-synthetic-submission', fileCount: 1, title: 'Synthetic title',
    async readFile() { return new Uint8Array([7]).buffer; },
  };
  const muxPublished = await supabaseStoryRepository.publishStory(muxUpload);
  assert.deepEqual(muxPublished, {
    storyId: muxStory.id, linkedBookshelfIds: ['test-shelf-b', 'test-shelf-c'],
  });
  assert.deepEqual(muxCalls.find(([type]) => type === 'upload')[1], {
    bookshelfId: 'test-shelf-b', bookshelfIds: ['test-shelf-b', 'test-shelf-c', 'test-shelf-d'],
    storyId: muxStory.id, storyTitle: 'Synthetic title',
  });
  assert.equal(muxCalls.filter(([type]) => type === 'put').length, 1);
  assert.equal(muxCalls.filter((call) => call[0] === 'function' && call[1] === 'mux-upload-status').length, 1);
  assert.equal(muxCalls.some((call) => call[1] === 'mux-upload-status'), true,
    'Mux publication waits for the signed ready status before returning');
  const muxPlayer = await supabaseStoryRepository.getStory(muxStory.id, reader);
  assert.match(muxPlayer.playbackSource, /^https:\/\/stream\.mux\.com\/test-playback\.m3u8\?token=/);
  assert.equal(muxPlayer.readerName, 'Sample Reader');
  assert.ok(muxPlayer.playbackExpiresAt > Date.now());

  const muxPollUpload = {
    ...muxUpload, submissionId: 'mux-synthetic-poll-submission',
  };
  globalThis.testMuxCreateUpload = async () => ({
    uploadId: 'test-upload-id', url: 'https://uploads.example.com/test', alreadyUploaded: true,
  });

  let muxStatusAttempts = 0;
  setClient({
    auth: { async getUser() { return { data: { user: { id: reader.id } }, error: null }; } },
    from() {
      return {
        select() { return this; }, eq() { return this; },
        async in() { return { data: [], error: null }; },
        async maybeSingle() { return { data: null, error: null }; },
      };
    },
    async rpc(name) {
      assert.equal(name, 'begin_story_upload');
      return { data: muxStory.id, error: null };
    },
    functions: { async invoke(name) {
      assert.equal(name, 'mux-upload-status');
      muxStatusAttempts += 1;
      if (muxStatusAttempts === 1) return { data: null, error: { message: 'Synthetic network blip' } };
      return { data: {
        status: 'ready', storyId: muxStory.id, linkedBookshelfIds: ['test-shelf-b', 'test-shelf-c'],
      }, error: null };
    } },
  });
  assert.deepEqual(await supabaseStoryRepository.publishStory(muxPollUpload), {
    storyId: muxStory.id, linkedBookshelfIds: ['test-shelf-b', 'test-shelf-c'],
  }, 'one transient mux-upload-status failure still reaches ready');
  assert.equal(muxStatusAttempts, 2, 'publish polling retries after a single transient failure');

  let erroredStatusAttempts = 0;
  setClient({
    auth: { async getUser() { return { data: { user: { id: reader.id } }, error: null }; } },
    from() {
      return {
        select() { return this; }, eq() { return this; },
        async in() { return { data: [], error: null }; },
        async maybeSingle() { return { data: null, error: null }; },
      };
    },
    async rpc(name) {
      assert.equal(name, 'begin_story_upload');
      return { data: muxStory.id, error: null };
    },
    functions: { async invoke(name) {
      assert.equal(name, 'mux-upload-status');
      erroredStatusAttempts += 1;
      return { data: { status: 'errored', storyId: muxStory.id }, error: null };
    } },
  });
  await assert.rejects(
    supabaseStoryRepository.publishStory({ ...muxPollUpload, submissionId: 'mux-synthetic-errored' }),
    /^Error: Your Story is still here\. Please try again\.$/,
    'errored mux status fails with the same user-facing copy',
  );
  assert.equal(erroredStatusAttempts, 1, 'errored status fails immediately without treating as success');

  let authStatusAttempts = 0;
  setClient({
    auth: { async getUser() { return { data: { user: { id: reader.id } }, error: null }; } },
    from() {
      return {
        select() { return this; }, eq() { return this; },
        async in() { return { data: [], error: null }; },
        async maybeSingle() { return { data: null, error: null }; },
      };
    },
    async rpc(name) {
      assert.equal(name, 'begin_story_upload');
      return { data: muxStory.id, error: null };
    },
    functions: { async invoke(name) {
      assert.equal(name, 'mux-upload-status');
      authStatusAttempts += 1;
      return {
        data: null,
        error: { name: 'FunctionsHttpError', context: new Response(JSON.stringify({ error: 'Sign-in required' }), { status: 401 }) },
      };
    } },
  });
  await assert.rejects(
    supabaseStoryRepository.publishStory({ ...muxPollUpload, submissionId: 'mux-synthetic-auth' }),
    /^Error: Your Story is still here\. Please try again\.$/,
    'auth mux-upload-status failures fail fast with the same user-facing copy',
  );
  assert.equal(authStatusAttempts, 1, '401 auth errors do not keep polling');

  let badRequestAttempts = 0;
  setClient({
    auth: { async getUser() { return { data: { user: { id: reader.id } }, error: null }; } },
    from() {
      return {
        select() { return this; }, eq() { return this; },
        async in() { return { data: [], error: null }; },
        async maybeSingle() { return { data: null, error: null }; },
      };
    },
    async rpc(name) {
      assert.equal(name, 'begin_story_upload');
      return { data: muxStory.id, error: null };
    },
    functions: { async invoke(name) {
      assert.equal(name, 'mux-upload-status');
      badRequestAttempts += 1;
      return {
        data: null,
        error: { name: 'FunctionsHttpError', context: new Response(JSON.stringify({ error: 'Upload unavailable' }), { status: 400 }) },
      };
    } },
  });
  await assert.rejects(
    supabaseStoryRepository.publishStory({ ...muxPollUpload, submissionId: 'mux-synthetic-400' }),
    /^Error: Your Story is still here\. Please try again\.$/,
    'permanent 4xx mux-upload-status failures fail fast',
  );
  assert.equal(badRequestAttempts, 1, '400 client errors do not keep polling');

  let gatewayAttempts = 0;
  const realDateNowFor502 = Date.now;
  const realSetTimeoutFor502 = globalThis.setTimeout;
  let fakeNowFor502 = realDateNowFor502();
  Date.now = () => fakeNowFor502;
  globalThis.setTimeout = (fn, ms = 0) => {
    fakeNowFor502 += Number(ms) || 0;
    return realSetTimeoutFor502(fn, 0);
  };
  try {
    setClient({
      auth: { async getUser() { return { data: { user: { id: reader.id } }, error: null }; } },
      from() {
        return {
          select() { return this; }, eq() { return this; },
          async in() { return { data: [], error: null }; },
          async maybeSingle() { return { data: null, error: null }; },
        };
      },
      async rpc(name) {
        assert.equal(name, 'begin_story_upload');
        return { data: muxStory.id, error: null };
      },
      functions: { async invoke(name) {
        assert.equal(name, 'mux-upload-status');
        gatewayAttempts += 1;
        if (gatewayAttempts === 1) {
          return {
            data: null,
            error: { name: 'FunctionsHttpError', context: new Response(JSON.stringify({ error: 'Upload status is unavailable' }), { status: 502 }) },
          };
        }
        return { data: {
          status: 'ready', storyId: muxStory.id, linkedBookshelfIds: ['test-shelf-b', 'test-shelf-c'],
        }, error: null };
      } },
    });
    assert.deepEqual(await supabaseStoryRepository.publishStory({
      ...muxPollUpload, submissionId: 'mux-synthetic-502',
    }), {
      storyId: muxStory.id, linkedBookshelfIds: ['test-shelf-b', 'test-shelf-c'],
    }, '502 mux-upload-status failures remain transient and can reach ready');
    assert.equal(gatewayAttempts, 2, '502 retries once then succeeds');
  } finally {
    Date.now = realDateNowFor502;
    globalThis.setTimeout = realSetTimeoutFor502;
  }

  assert.equal(isPermanentMuxStatusInvokeError({
    context: new Response('{}', { status: 401 }),
  }), true, '401 is permanent');
  assert.equal(isPermanentMuxStatusInvokeError({
    context: new Response('{}', { status: 403 }),
  }), true, '403 is permanent');
  assert.equal(isPermanentMuxStatusInvokeError({
    context: new Response('{}', { status: 501 }),
  }), true, '501 is permanent');
  assert.equal(isPermanentMuxStatusInvokeError({
    context: new Response('{}', { status: 502 }),
  }), false, '502 stays transient');
  assert.equal(isPermanentMuxStatusInvokeError({
    name: 'FunctionsFetchError', message: 'Synthetic network blip',
  }), false, 'fetch errors stay transient');

  const realDateNow = Date.now;
  const realSetTimeout = globalThis.setTimeout;
  let fakeNow = realDateNow();
  Date.now = () => fakeNow;
  globalThis.setTimeout = (fn, ms = 0) => {
    fakeNow += Number(ms) || 0;
    return realSetTimeout(fn, 0);
  };
  let repeatedTransientAttempts = 0;
  try {
    setClient({
      auth: { async getUser() { return { data: { user: { id: reader.id } }, error: null }; } },
      from() {
        return {
          select() { return this; }, eq() { return this; },
          async in() { return { data: [], error: null }; },
          async maybeSingle() { return { data: null, error: null }; },
        };
      },
      async rpc(name) {
        assert.equal(name, 'begin_story_upload');
        return { data: muxStory.id, error: null };
      },
      functions: { async invoke(name) {
        assert.equal(name, 'mux-upload-status');
        repeatedTransientAttempts += 1;
        return { data: { status: 'not-a-status' }, error: null };
      } },
    });
    await assert.rejects(
      supabaseStoryRepository.publishStory({ ...muxPollUpload, submissionId: 'mux-synthetic-timeout' }),
      /^Error: Your Story is still here\. Please try again\.$/,
      'repeated transient mux-upload-status failures still time out with the same copy',
    );
    assert.ok(repeatedTransientAttempts > 1, 'transient failures keep polling until the deadline');
  } finally {
    Date.now = realDateNow;
    globalThis.setTimeout = realSetTimeout;
  }

  console.log('Supabase story mappers passed.');
} finally {
  if (originalMuxFlag === undefined) delete process.env.EXPO_PUBLIC_MUX_UPLOAD;
  else process.env.EXPO_PUBLIC_MUX_UPLOAD = originalMuxFlag;
  globalThis.fetch = originalFetch;
  delete globalThis.testMuxCreateUpload;
  delete globalThis.__DEV__;
  await rm(directory, { recursive: true, force: true });
}
