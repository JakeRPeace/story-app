import assert from 'node:assert/strict';
import { Disk, boot, realParse, normalize } from './storage-test-harness.mjs';

const disk = new Disk('web', []);
const readerId = 'reader-story-selection';
const bookshelfId = 'shelf-a';

const firstLaunch = boot(disk);
await firstLaunch.repo.hydrateLocalStories();

const curated = await firstLaunch.repo.createDraft(readerId, bookshelfId, {
  selectedBookshelfIds: [bookshelfId],
  storySelection: {
    type: 'book-reading',
    book: {
      title: 'The Tale of Peter Rabbit',
      author: 'Beatrix Potter',
      source: 'curated',
      bookId: 'book-peter-rabbit',
    },
  },
});
let saved = realParse(await firstLaunch.store.readManifest()).stories.find((record) => record.id === curated.id);
assert.equal(saved.storySelection.type, 'book-reading');
assert.equal(saved.storySelection.book.title, 'The Tale of Peter Rabbit');
assert.equal(saved.storySelection.book.source, 'curated');
assert.equal(saved.storySelection.book.bookId, 'book-peter-rabbit');
assert.equal(saved.title, undefined, 'Story title stays at review (DRIFT-16)');

// Leave and reopen: same Disk, fresh module state.
const relaunched = boot(disk);
await relaunched.repo.hydrateLocalStories();
const recoveredCurated = relaunched.repo.getActiveDraft(readerId, bookshelfId);
assert.ok(recoveredCurated, 'the draft is restored from the same disk');
assert.deepEqual(normalize(recoveredCurated.storySelection), {
  type: 'book-reading',
  book: {
    title: 'The Tale of Peter Rabbit',
    author: 'Beatrix Potter',
    source: 'curated',
    bookId: 'book-peter-rabbit',
  },
}, 'curated book selection survives relaunch');

// Switching to a manual book updates the same empty draft instead of replacing it.
const manual = await relaunched.repo.createDraft(readerId, bookshelfId, {
  storySelection: {
    type: 'book-reading',
    book: {
      title: 'Synthetic Public Domain Book',
      author: 'Sample Author',
      source: 'manual',
    },
  },
});
assert.equal(manual.id, recoveredCurated.id, 'empty drafts with selection are reused');
assert.equal(manual.storySelection.book.source, 'manual');
assert.equal(manual.storySelection.book.title, 'Synthetic Public Domain Book');
assert.equal(manual.storySelection.book.bookId, undefined);

await relaunched.repo.saveDraftStorySelection(manual.id, readerId, {
  type: 'personal',
  prompt: 'A story about when you were little',
});
saved = realParse(await relaunched.store.readManifest()).stories.find((record) => record.id === manual.id);
assert.deepEqual(normalize(saved.storySelection), {
  type: 'personal',
  prompt: 'A story about when you were little',
});
assert.equal(saved.title, undefined, 'personal prompt does not invent a review title');

const afterPrompt = boot(disk);
await afterPrompt.repo.hydrateLocalStories();
const recoveredPersonal = afterPrompt.repo.getActiveDraft(readerId, bookshelfId);
assert.deepEqual(normalize(recoveredPersonal.storySelection), {
  type: 'personal',
  prompt: 'A story about when you were little',
}, 'personal prompt survives relaunch');

await afterPrompt.repo.saveDraftStorySelection(recoveredPersonal.id, readerId, { type: 'personal' });
const noPrompt = afterPrompt.repo.getActiveDraft(readerId, bookshelfId);
assert.deepEqual(normalize(noPrompt.storySelection), { type: 'personal' }, 'no-prompt personal selection is durable');

// createDraft without a new selection keeps the saved choice while recording starts.
const reused = await afterPrompt.repo.createDraft(readerId, bookshelfId, {
  selectedBookshelfIds: [bookshelfId],
});
assert.equal(reused.id, noPrompt.id);
assert.deepEqual(normalize(reused.storySelection), { type: 'personal' });

// Recovery backups keep draft metadata but strip Book/prompt content like titles.
const liveManifest = await afterPrompt.store.readManifest();
const backupJson = afterPrompt.core.backupWithoutStoryContent(liveManifest);
const backupRecord = realParse(backupJson).stories.find((record) => record.id === reused.id);
assert.ok(backupRecord);
assert.equal(Object.hasOwn(backupRecord, 'storySelection'), false, 'storySelection is omitted from recovery backups');
assert.equal(Object.hasOwn(backupRecord, 'title'), false);

console.log('Story selection persistence across leave/reopen passed.');
