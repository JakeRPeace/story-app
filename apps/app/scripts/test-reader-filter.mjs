import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'reader-filter-'));

try {
  const familySource = await readFile(new URL('../src/fixtures/family.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'family.mjs'), ts.transpileModule(familySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);
  await writeFile(join(directory, 'sample-media.mjs'), 'export const sampleMediaByStoryId = {}, sampleClipByKey = {};');
  const summarySource = await readFile(new URL('../src/data/story-summary.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'story-summary.mjs'), ts.transpileModule(summarySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);
  const titlePermissionsSource = await readFile(new URL('../src/data/story-title-permissions.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'story-title-permissions.mjs'), ts.transpileModule(titlePermissionsSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);

  const viewerSource = await readFile(new URL('../src/auth/story-viewer.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'story-viewer.mjs'), ts.transpileModule(viewerSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);

  const repositorySource = await readFile(new URL('../src/data/story-repository.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'story-repository.mjs'), ts.transpileModule(repositorySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
    .replaceAll("'@/fixtures/family'", "'./family.mjs'")
    .replaceAll("'@/fixtures/sample-media'", "'./sample-media.mjs'")
    .replaceAll("'./story-summary'", "'./story-summary.mjs'")
    .replaceAll("'./story-title-permissions'", "'./story-title-permissions.mjs'"));

  // The local repository's read path is exercised with an empty storage adapter;
  // its sample Stories still come from the real fixture repository above.
  const localRepositorySource = await readFile(new URL('../src/data/local-story-repository.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'local-story-repository.mjs'), ts.transpileModule(localRepositorySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
    .replaceAll("'@react-native-async-storage/async-storage'", "'./async-storage.mjs'")
    .replaceAll("'react'", "'./react.mjs'")
    .replaceAll("'@/fixtures/family'", "'./family.mjs'")
    .replaceAll("'@/fixtures/sample-media'", "'./sample-media.mjs'")
    .replaceAll("'./story-repository'", "'./story-repository.mjs'")
    .replaceAll("'./story-summary'", "'./story-summary.mjs'")
    .replaceAll("'./local-store'", "'./local-store.mjs'")
    .replaceAll("'./draft-expiry-notice'", "'./draft-expiry-notice.mjs'")
    .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'"));

  await writeFile(join(directory, 'async-storage.mjs'), 'export default {};');
  await writeFile(join(directory, 'react.mjs'), 'export const useSyncExternalStore = (_, get) => get();');
  await writeFile(join(directory, 'local-store.mjs'), 'export const localStore = { subscribe() {} };');
  await writeFile(join(directory, 'draft-expiry-notice.mjs'), 'export const clearDraftReminder = async () => {};');
  await writeFile(join(directory, 'local-manifest-core.mjs'), `
export const checkProtection = async () => ({}), cleanupManifest = async () => [], fileReferences = () => new Set();
export const loadManifest = async () => ({ records: [] }), persistManifest = async () => {};
export const recoverMissingMedia = async (_, records) => records;
export const repairPendingStoryRemovals = async () => ({}), sanitizeStoryNote = value => value, sanitizeStoryTitle = value => value;
export const sanitizeDraftStorySelection = value => value, draftStorySelectionEqual = (left, right) => JSON.stringify(left) === JSON.stringify(right);
export const validManifestRecord = () => true, restoreFromNewestBackup = async () => ({}), startFresh = async () => {};
export const DRAFT_RETENTION_DAYS = 14;
export class NeedsCheckError extends Error {}
`);

  const family = await import(pathToFileURL(join(directory, 'family.mjs')));
  const { resolveStoryViewer } = await import(pathToFileURL(join(directory, 'story-viewer.mjs')));
  const { fixtureStoryRepository, resolveRecordingBookshelf } = await import(pathToFileURL(join(directory, 'story-repository.mjs')));
  const { localStoryRepository, createSnapshot } = await import(pathToFileURL(join(directory, 'local-story-repository.mjs')));
  const grandma = { id: 'person-grandma', role: 'reader' };
  const auntSarah = { id: 'person-aunt-sarah', role: 'reader' };
  const signedOutViewer = resolveStoryViewer(null);
  assert.equal(signedOutViewer, null, 'local signed-out sessions have no Story viewer');
  const parentSession = {
    identity: { id: 'person-parent', role: 'parent', displayName: 'Sample Parent' },
  };
  const parent = resolveStoryViewer(parentSession);
  assert.deepEqual(parent, { id: 'person-parent', role: 'parent' }, 'explicit dev Parent sign-in resolves to the Parent viewer');
  const bookshelfId = 'bookshelf-bitsy';
  for (const repository of [fixtureStoryRepository, localStoryRepository]) {
    for (const role of ['unknown', undefined]) {
      const invalidViewer = { id: parent.id, role };
      assert.equal(repository.listBookshelves(invalidViewer).length, 0);
      assert.equal(repository.listStories(bookshelfId, invalidViewer).length, 0);
      assert.equal(repository.getStory(family.stories[0].id, invalidViewer, bookshelfId), undefined);
    }
  }

  // Place Aunt Sarah's fixture Story between Grandma's two so next navigation
  // proves it skips another Reader's Story rather than stopping early.
  family.stories.find((story) => story.id === 'story-velveteen-rabbit').createdAt = '2026-09-22T16:00:00Z';

  const repositories = [fixtureStoryRepository, localStoryRepository];
  for (const repository of repositories) {
    assert.deepEqual(signedOutViewer ? repository.listStories(bookshelfId, signedOutViewer) : [], [], 'signed-out screens expose an empty Story list');
    assert.equal(signedOutViewer ? repository.getStory('story-peter-rabbit', signedOutViewer) : undefined, undefined, 'signed-out Story routes cannot open a Story');
    const grandmaStories = repository.listStories(bookshelfId, grandma);
    const auntStories = repository.listStories(bookshelfId, auntSarah);
    const parentStories = repository.listStories(bookshelfId, parent);

    assert.deepEqual(grandmaStories.map((story) => story.id), [
      'story-when-grandma-was-little',
      'story-peter-rabbit',
    ]);
    assert.deepEqual(auntStories.map((story) => story.id), ['story-velveteen-rabbit']);
    assert.deepEqual(parentStories.map((story) => story.id), [
      'story-when-grandma-was-little',
      'story-velveteen-rabbit',
      'story-peter-rabbit',
    ]);

    assert.equal(repository.getStory('story-velveteen-rabbit', grandma), undefined);
    assert.equal(repository.getStory('story-peter-rabbit', auntSarah), undefined);
    assert.equal(repository.getStory('story-velveteen-rabbit', parent).id, 'story-velveteen-rabbit');

    assert.equal(
      repository.getNextStory(bookshelfId, 'story-when-grandma-was-little', grandma)?.id,
      'story-peter-rabbit',
      'Grandma skips Aunt Sarah’s intervening Story',
    );
    assert.equal(repository.getNextStory(bookshelfId, 'story-velveteen-rabbit', auntSarah), undefined);
    assert.equal(
      repository.getNextStory(bookshelfId, 'story-when-grandma-was-little', parent)?.id,
      'story-velveteen-rabbit',
    );
  }

  const localRecord = (id, readerId, createdAt) => ({
    id,
    readerId,
    bookshelfId,
    state: 'finished',
    createdAt,
    updatedAt: createdAt,
    media: null,
  });
  const localRecordsRepository = createSnapshot([
    localRecord('local-grandma-story', grandma.id, '2026-09-21T16:00:00Z'),
    localRecord('local-aunt-sarah-story', auntSarah.id, '2026-09-16T16:00:00Z'),
  ], false).repository;
  assert.deepEqual(
    localRecordsRepository.listStories(bookshelfId, grandma).map((story) => story.id),
    ['story-when-grandma-was-little', 'local-grandma-story', 'story-peter-rabbit'],
  );
  assert.deepEqual(
    localRecordsRepository.listStories(bookshelfId, auntSarah).map((story) => story.id),
    ['story-velveteen-rabbit', 'local-aunt-sarah-story'],
  );
  assert.equal(localRecordsRepository.getStory('local-aunt-sarah-story', grandma), undefined);
  assert.equal(localRecordsRepository.getStory('local-grandma-story', grandma).id, 'local-grandma-story');
  assert.equal(
    localRecordsRepository.getNextStory(bookshelfId, 'story-velveteen-rabbit', auntSarah)?.id,
    'local-aunt-sarah-story',
  );
  assert.equal(
    localRecordsRepository.getNextStory(bookshelfId, 'story-when-grandma-was-little', parent)?.id,
    'story-velveteen-rabbit',
  );

  
  // Unknown roles fail closed — never treat missing/mystery roles as Parent.
  assert.equal(
    fixtureStoryRepository.getStory('story-peter-rabbit', /** @type {any} */ ({ id: 'x', role: undefined })),
    undefined,
  );
  assert.deepEqual(
    fixtureStoryRepository.listStories(bookshelfId, /** @type {any} */ ({ id: 'x', role: 'mystery' })),
    [],
  );

  // Your Library and the record picker use role-scoped Bookshelf access.
  const grandmaBookshelves = fixtureStoryRepository.listBookshelves(grandma);
  const auntBookshelves = fixtureStoryRepository.listBookshelves(auntSarah);
  const parentBookshelves = fixtureStoryRepository.listBookshelves(parent);
  assert.deepEqual(grandmaBookshelves.map(({ id, storyCount }) => [id, storyCount]), [
    ['bookshelf-bitsy', 2],
    ['bookshelf-sample-b', 1],
    ['bookshelf-wren', 0],
  ]);
  assert.deepEqual(auntBookshelves.map(({ id, storyCount }) => [id, storyCount]), [['bookshelf-bitsy', 1]]);
  assert.deepEqual(parentBookshelves.map(({ id, storyCount, readerCount }) => [id, storyCount, readerCount]), [
    ['bookshelf-bitsy', 3, 2],
    ['bookshelf-sample-b', 1, 1],
    ['bookshelf-wren', 0, 1],
  ]);
  assert.deepEqual(resolveRecordingBookshelf(grandmaBookshelves), {
    kind: 'pick', bookshelves: grandmaBookshelves,
  });
  assert.equal(resolveRecordingBookshelf(auntBookshelves).bookshelf.id, 'bookshelf-bitsy');
  assert.equal(resolveRecordingBookshelf(grandmaBookshelves, 'bookshelf-sample-b').bookshelf.id, 'bookshelf-sample-b');
  assert.equal(resolveRecordingBookshelf(auntBookshelves, 'bookshelf-sample-b').kind, 'unavailable');
  assert.equal(fixtureStoryRepository.getBookshelf('bookshelf-sample-b', auntSarah), undefined);

  // A Story shared across shelves still gets an Up Next Story from its origin.
  assert.deepEqual(
    fixtureStoryRepository.listStories('bookshelf-sample-b', grandma).map(story => story.id),
    ['story-peter-rabbit'],
  );
  assert.equal(fixtureStoryRepository.getNextStory('bookshelf-sample-b', 'story-peter-rabbit', grandma), undefined);
  assert.equal(fixtureStoryRepository.getStory('story-velveteen-rabbit', parent, 'bookshelf-sample-b'), undefined);

  family.bookshelves.find(shelf => shelf.id === 'bookshelf-wren').ownerId = grandma.id;
  family.stories.find(story => story.id === 'story-velveteen-rabbit').bookshelfIds.push('bookshelf-wren');
  const mixedShelves = fixtureStoryRepository.listBookshelves(grandma);
  assert.equal(mixedShelves.find(shelf => shelf.id === 'bookshelf-wren').viewerRole, 'parent');
  assert.equal(mixedShelves.find(shelf => shelf.id === bookshelfId).viewerRole, 'reader');
  assert.ok(fixtureStoryRepository.getStory('story-velveteen-rabbit', grandma, 'bookshelf-wren'), 'mixed account sees all Stories on its owned shelf');
  assert.equal(fixtureStoryRepository.getStory('story-velveteen-rabbit', { ...grandma, role: 'parent' }, bookshelfId), undefined, 'a global Parent label never overrides Reader filtering');
  assert.equal(fixtureStoryRepository.listBookshelves({ id: 'unrelated-parent', role: 'parent' }).length, 0);
  assert.equal(fixtureStoryRepository.listStories(bookshelfId, { id: 'unrelated-parent', role: 'parent' }).length, 0);

  console.log('Reader Story visibility and Bookshelf-scoped Library/recording picker tests passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
