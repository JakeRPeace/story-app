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
  world.repo.finishDraft(draft.id, readerId, { bookshelfIds: [...targetBookshelfIds, 'bookshelf-not-a-member'] }),
  /not active on every selected Bookshelf/,
  'local publication rejects a target Bookshelf without active Reader membership',
);
assert.equal(world.repo.getActiveDraft(readerId, sourceBookshelfId)?.id, draft.id,
  'a rejected target keeps the recording available for review');

const pickedBookshelfIds = [...targetBookshelfIds, 'bookshelf-wren'];
await world.repo.finishDraft(draft.id, readerId, { bookshelfIds: pickedBookshelfIds });
await world.repo.finishDraft(draft.id, readerId, { bookshelfIds: pickedBookshelfIds });

const reader = { id: readerId, role: 'reader' };
for (const bookshelfId of targetBookshelfIds) {
  const stories = world.repo.localStoryRepository.listStories(bookshelfId, reader);
  assert.deepEqual(Array.from(stories, story => story.id), [draft.id], `one Story appears on ${bookshelfId}`);
  assert.equal(world.repo.localStoryRepository.getStory(draft.id, reader, bookshelfId)?.id, draft.id);
}
const saved = realParse(await world.store.readManifest()).stories.filter(story => story.id === draft.id);
assert.equal(saved.length, 1, 'a retry keeps one local Story record');
assert.deepEqual(saved[0].bookshelfIds, targetBookshelfIds, 'shelf ids are de-duplicated in the saved Story');

console.log('Local three-Bookshelf publication and retry idempotency passed.');
