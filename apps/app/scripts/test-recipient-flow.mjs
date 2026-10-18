import assert from 'node:assert/strict';
import { Disk, boot, realParse } from './storage-test-harness.mjs';

const disk = new Disk('web', []);
let world = boot(disk);
await world.repo.hydrateLocalStories();
const parent = { id: 'person-parent', role: 'parent' };
const shelf = 'bookshelf-bitsy';
world.fixtureBookshelves.push({ id: 'shelf-owned-b', ownerId: parent.id });
world.fixtureRelationships.push({ personId: parent.id, bookshelfId: 'shelf-invited', status: 'active' });
const draft = await world.repo.createDraft(parent.id, shelf, { selectedBookshelfIds: [] });
assert.equal(world.repo.getActiveDraft(parent.id)?.id, draft.id, 'general entry finds an owned draft regardless of its storage shelf');
await world.repo.saveDraftClip(draft.id, { sampleKey: 'sample-recording' }, 12000);
assert.deepEqual(realParse(await world.store.readManifest()).stories[0].selectedBookshelfIds, []);
await assert.rejects(world.repo.finishDraft(draft.id, parent.id), /At least one/);
await world.repo.saveDraftBookshelfSelection(draft.id, parent.id, [shelf, 'shelf-owned-b', 'shelf-invited']);
await world.repo.saveDraftBookshelfSelection(draft.id, parent.id, []);
world = boot(disk);
await world.repo.hydrateLocalStories();
assert.deepEqual(Array.from(world.repo.getActiveDraft(parent.id, shelf).selectedBookshelfIds), [], 'cleared picks survive relaunch');
world.fixtureBookshelves.push({ id: 'shelf-owned-b', ownerId: parent.id });
world.fixtureRelationships.push({ personId: parent.id, bookshelfId: 'shelf-invited', status: 'active' });
const ids = [shelf, 'shelf-owned-b', 'shelf-invited'];
const options = { bookshelfIds: ids, primaryBookshelfId: shelf };
assert.deepEqual(Array.from(await world.repo.finishDraft(draft.id, parent.id, options)), ids);
assert.deepEqual(Array.from(await world.repo.finishDraft(draft.id, parent.id, options)), ids);
assert.equal(realParse(await world.store.readManifest()).stories.filter(s => s.id === draft.id).length, 1);
for (const id of ids) assert.equal(world.repo.localStoryRepository.getStory(draft.id, parent, id)?.id, draft.id);
for (const invalidRole of ['unknown', undefined]) {
  const invalid = { id: parent.id, role: invalidRole };
  assert.equal(world.repo.localStoryRepository.listBookshelves(invalid).length, 0);
  assert.equal(world.repo.localStoryRepository.listStories(shelf, invalid).length, 0);
  assert.equal(world.repo.localStoryRepository.getStory(draft.id, invalid, shelf), undefined);
}
const parentStory = { id: draft.id, readerId: parent.id };
await world.repo.updateStoryTitle(parentStory, 'Synthetic Parent title', parent);
await world.repo.updateStoryNote(parentStory, 'Synthetic Parent note', parent);
assert.equal(world.repo.localStoryRepository.getStory(draft.id, { id: 'other-parent', role: 'parent' }, shelf), undefined);
assert.equal(world.repo.localStoryRepository.listStories(shelf, { id: 'other-parent', role: 'parent' }).length, 0);
world.fixtureRelationships.push({ personId: 'other-reader', bookshelfId: shelf, status: 'active' });
assert.equal(world.repo.localStoryRepository.getStory(draft.id, { id: 'other-reader', role: 'parent' }, shelf), undefined, 'forged Parent role cannot reveal another Reader Story');
for (const [personId, status] of [['pending-reader', 'pending'], ['removed-reader', 'removed'], ['other-parent', undefined]]) {
  if (status) world.fixtureRelationships.push({ personId, bookshelfId: shelf, status });
  const denied = await world.repo.createDraft(personId, shelf);
  await world.repo.saveDraftClip(denied.id, { sampleKey: 'sample-recording' }, 1000);
  await assert.rejects(world.repo.finishDraft(denied.id, personId), /not active on every selected Bookshelf/);
}
const old = await world.repo.createDraft(parent.id, shelf);
await world.repo.saveDraftClip(old.id, { sampleKey: 'sample-recording' }, 1000);
assert.deepEqual(Array.from(await world.repo.finishDraft(old.id, parent.id)), [shelf], 'legacy drafts retain starting shelf default');

// A removed recorder cannot bypass screen visibility by calling the local editor.
const editingReader = { id: 'synthetic-edit-reader', role: 'reader' };
const membership = { personId: editingReader.id, bookshelfId: shelf, status: 'active' };
world.fixtureRelationships.push(membership);
const editable = await world.repo.createDraft(editingReader.id, shelf);
await world.repo.saveDraftClip(editable.id, { sampleKey: 'sample-recording' }, 1000);
await world.repo.finishDraft(editable.id, editingReader.id);
const target = { id: editable.id, readerId: editingReader.id };
await world.repo.updateStoryTitle(target, 'Allowed before removal', editingReader);
membership.status = 'removed';
await assert.rejects(world.repo.updateStoryTitle(target, 'Forbidden after removal', editingReader), /unavailable/);
await assert.rejects(world.repo.updateStoryNote(target, 'Forbidden after removal', editingReader), /unavailable/);
membership.status = 'active';
await world.repo.updateStoryTitle(target, 'Allowed after reinvitation', editingReader);
await world.repo.updateStoryNote(target, 'Allowed after reinvitation', editingReader);
console.log('Recipient Parent/mixed-role publication, denial, empty picks, legacy draft and retry tests passed.');
