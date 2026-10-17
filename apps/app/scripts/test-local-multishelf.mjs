import assert from 'node:assert/strict';
import { Disk, boot, realParse } from './storage-test-harness.mjs';

const readerId = 'person-grandma';
const sourceBookshelfId = 'bookshelf-bitsy';
const targetBookshelfIds = [sourceBookshelfId, 'bookshelf-sample-b', 'bookshelf-wren'];
const world = boot(new Disk('web', []));
world.fixtureRelationships.push(...targetBookshelfIds.map(bookshelfId => ({
  personId: readerId,
  bookshelfId,
  status: 'active',
})));

await world.repo.hydrateLocalStories();
const draft = await world.repo.createDraft(readerId, sourceBookshelfId);
await world.repo.saveDraftClip(draft.id, { sampleKey: 'sample-recording' }, 12000);

await assert.rejects(
  world.repo.finishDraft(draft.id, readerId, {
    bookshelfIds: [...targetBookshelfIds, 'bookshelf-not-a-member'],
    primaryBookshelfId: sourceBookshelfId,
  }),
  /not active on every selected Bookshelf/,
  'local publication rejects a target Bookshelf without active Reader membership',
);
assert.equal(world.repo.getActiveDraft(readerId, sourceBookshelfId)?.id, draft.id,
  'a rejected target keeps the recording available for review');

const pickedBookshelfIds = [...targetBookshelfIds, 'bookshelf-wren'];
const pickedOptions = { bookshelfIds: pickedBookshelfIds, primaryBookshelfId: sourceBookshelfId };
const publishedBookshelfIds = await world.repo.finishDraft(draft.id, readerId, pickedOptions);
const retriedBookshelfIds = await world.repo.finishDraft(draft.id, readerId, pickedOptions);
assert.deepEqual(Array.from(publishedBookshelfIds), targetBookshelfIds, 'local publication returns only the selected linked Bookshelves');
assert.deepEqual(Array.from(retriedBookshelfIds), targetBookshelfIds, 'local retries return the same linked Bookshelves');

const reader = { id: readerId, role: 'reader' };
for (const bookshelfId of targetBookshelfIds) {
  const stories = world.repo.localStoryRepository.listStories(bookshelfId, reader);
  assert.deepEqual(Array.from(stories, story => story.id), [draft.id], `one Story appears on ${bookshelfId}`);
  assert.equal(world.repo.localStoryRepository.getStory(draft.id, reader, bookshelfId)?.id, draft.id);
}
const saved = realParse(await world.store.readManifest()).stories.filter(story => story.id === draft.id);
assert.equal(saved.length, 1, 'a retry keeps one local Story record');
assert.deepEqual(saved[0].bookshelfIds, targetBookshelfIds, 'shelf ids are de-duplicated in the saved Story');
assert.equal(saved[0].bookshelfId, sourceBookshelfId, 'the selected starting Bookshelf is the primary Bookshelf');

const secondDraft = await world.repo.createDraft(readerId, sourceBookshelfId);
await world.repo.saveDraftClip(secondDraft.id, { sampleKey: 'sample-recording' }, 12000);
const selectionWithoutStart = ['bookshelf-sample-b', 'bookshelf-wren'];
const withoutStartOptions = { bookshelfIds: selectionWithoutStart, primaryBookshelfId: 'bookshelf-sample-b' };
assert.deepEqual(Array.from(await world.repo.finishDraft(secondDraft.id, readerId, withoutStartOptions)), selectionWithoutStart);
assert.deepEqual(Array.from(await world.repo.finishDraft(secondDraft.id, readerId, withoutStartOptions)), selectionWithoutStart);
const withoutStart = realParse(await world.store.readManifest()).stories.find(story => story.id === secondDraft.id);
assert.equal(withoutStart.bookshelfId, 'bookshelf-sample-b', 'a Story can reserve on the primary when the starting Bookshelf is omitted');
assert.deepEqual(withoutStart.bookshelfIds, selectionWithoutStart, 'the local Story keeps exactly the selected Bookshelves');
assert.equal(world.repo.localStoryRepository.listStories(sourceBookshelfId, reader).some(story => story.id === secondDraft.id), false);
for (const bookshelfId of selectionWithoutStart) {
  assert.deepEqual(Array.from(world.repo.localStoryRepository.listStories(bookshelfId, reader), story => story.id).sort(),
    [draft.id, secondDraft.id].sort(), `the Story without its starting Bookshelf appears on ${bookshelfId}`);
}

console.log('Local three-Bookshelf publication and retry idempotency passed.');
