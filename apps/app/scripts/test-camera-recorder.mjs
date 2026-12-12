import assert from 'node:assert/strict';
import { boot, normalize } from './storage-test-harness.mjs';
import { setup, readerId, bookshelfId, shelf, prior, priorPath, mediaPaths, nodes, byId, settle } from './camera-test-harness.mjs';

const storageCheckCopy = "We couldn’t check your phone’s storage. Please try recording again.";
const showsCopy = (session, copy) => nodes(session.tree).some(node => node.props?.children === copy);

for (const freeBytes of [undefined, Number.NaN, 'throw', 199_999_999]) {
  const session = await setup();
  if (freeBytes === 'throw') session.settings.throwFree = true; else session.settings.freeBytes = freeBytes;
  await session.press('start-recording');
  assert.equal(session.captures.length, 0);
  assert.ok(showsCopy(session, freeBytes === 199_999_999
    ? 'Your phone is too full to record right now. Free up some space and try again.' : storageCheckCopy));
  await session.close();
}

// A storage-limited first render must reach the native call, even though the
// async start handler still belongs to the initial 30-minute UI render.
const initial = await setup({ freeBytes: 200_000_000 + 2 * 34_056_000 });
await initial.start();
assert.equal(initial.captures[0].maxDuration, 120);
assert.equal(initial.captures[0].maxFileSize, 2 * 34_056_000);
assert.equal(initial.captures[0].codec, 'avc1');
await initial.finish(); await initial.close();

const limited = await setup({ freeBytes: 200_000_000 + 2 * 34_056_000 });
await limited.start();
limited.settings.fileBytes = 1.5 * 34_056_000;
await limited.pause();
assert.equal(limited.captures.length, 1, 'fallback pause waits for Resume');
const firstPath = mediaPaths(limited.draft.media)[0];
await limited.press('resume-recording');
assert.equal(limited.captures[1].maxFileSize, 0.5 * 34_056_000, 'saved bytes reduce the next segment cap');
assert.equal(limited.captures[1].maxDuration, 30, 'byte budget also caps duration');
await limited.finish();
assert.equal(limited.draft.media.kind, 'segments');
assert.equal(limited.draft.media.relativePaths[0], firstPath);
assert.equal(limited.draft.durationMs, 1001);
assert.deepEqual(limited.bytes, ['synthetic-camera-segment-1', 'synthetic-camera-segment-2']);
await limited.close();

const switched = await setup();
await switched.start(); await switched.clock.advance(2000); await switched.press('switch-camera'); await switched.waitForCapture(2);
assert.equal(switched.captures.length, 2, 'camera switch saves then resumes a new segment');
assert.equal(nodes(switched.tree).find(node => node.type === 'CameraView').props.facing, 'back');
await switched.clock.advance(1000); await switched.finish();
assert.equal(switched.draft.durationMs, 3000);
assert.equal(switched.draft.media.relativePaths.length, 2);
await switched.close();

for (const freeBytes of [199_999_999, undefined, Number.NaN, 'throw', 200_000_000 + 34_056_000 / 4]) {
  const session = await setup(); await session.start(); await session.pause();
  if (freeBytes === 'throw') session.settings.throwFree = true; else session.settings.freeBytes = freeBytes;
  await session.press('resume-recording');
  if (typeof freeBytes === 'number' && freeBytes > 200_000_000) {
    assert.equal(session.captures[1].maxDuration, 15, 'fresh free space caps the resumed duration');
    assert.equal(session.captures[1].maxFileSize, 34_056_000 / 4);
    await session.finish();
  } else {
    assert.equal(session.captures.length, 1, 'no native capture below the reserve or with unknown free space');
    assert.deepEqual(session.saved, [{ interrupted: true }]);
    assert.deepEqual(session.bytes, ['synthetic-camera-segment-1'], 'saved segment survives low storage');
    assert.ok(showsCopy(session, freeBytes === 199_999_999
      ? 'Your phone is too full to keep recording.' : storageCheckCopy), 'unknown storage has neutral copy');
  }
  assert.ok(session.settings.freeReads >= 3, 'free space is queried between segments');
  await session.close();
}

for (const fileBytes of [undefined, Number.NaN, 0, 'throw']) {
  const session = await setup(); await session.start();
  if (fileBytes === 'throw') session.settings.throwSize = true; else session.settings.fileBytes = fileBytes;
  await session.pause(); await session.press('resume-recording');
  assert.equal(session.captures.length, 1, 'unreadable size stops further capture');
  assert.deepEqual(session.saved, [{ interrupted: true }]);
  assert.deepEqual(session.bytes, ['synthetic-camera-segment-1'], 'unreadable size preserves the saved segment');
  assert.ok(showsCopy(session, storageCheckCopy), 'unreadable size never claims the phone is full');
  await session.close();
}

for (const nativePause of [false, true]) for (const event of ['background', 'permissionLost']) {
  const session = await setup({ nativePause }); await session.start(); await session.pause();
  await session[event]();
  assert.deepEqual(session.saved, [{ interrupted: true }], `${event} while ${nativePause ? 'natively' : 'segment'} paused finishes safely`);
  assert.equal(session.captures.length, 1);
  assert.equal(session.draft.durationMs, 1000, 'pause time never becomes recorded duration');
  assert.deepEqual(session.bytes, ['synthetic-camera-segment-1']);
  await session.close();
}

// A failed camera restart should open the saved part, including on a re-record.
{
  const session = await setup({ reuse: true });
  session.settings.failCapture = 2;
  await session.start();
  await session.clock.advance(1000);
  await session.press('switch-camera');
  await session.waitForSave();
  assert.deepEqual(session.saved, [{ interrupted: true }]);
  assert.deepEqual(session.bytes, ['synthetic-camera-segment-1']);
  assert.deepEqual(normalize(session.draft.previousMedia), prior.media);
  await session.close();
}

// Mux and Storage reject a Story with 21 segments. Keep the last segment
// recording and only limit controls that would require another segment.
for (const nativePause of [false, true]) {
  const session = await setup({ nativePause });
  await session.start();
  for (let i = 2; i <= 20; i++) {
    await session.clock.advance(1000);
    await session.press('switch-camera');
    await session.waitForCapture(i);
  }
  assert.equal(byId(session.tree, 'switch-camera').props.disabled, true);
  assert.equal(byId(session.tree, 'pause-recording').props.disabled, !nativePause);
  if (nativePause) {
    await session.pause();
    await session.press('resume-recording');
  }
  await session.finish();
  assert.equal(session.captures.length, 20);
  assert.equal(session.draft.media.relativePaths.length, 20);
  await session.close();
}

// Interruption during a fallback save must not install a waiter after the
// lifecycle event has already tried to wake it.
for (const event of ['background', 'permissionLost']) {
  const session = await setup(); await session.start();
  const release = session.holdSave(); await session.pause();
  await session[event](); release(); await session.waitForSave();
  assert.deepEqual(session.saved, [{ interrupted: true }], `${event} during save does not hang`);
  await session.close();
}

for (const reuse of [false, true]) for (const leaveDuring of ['paused', 'recording', 'saving']) {
  const session = await setup({ route: true, reuse });
  if (reuse) {
    const recordAgain = session.press('record-again', true);
    await session.answer();
    await recordAgain;
  }
  await session.mountRouteCamera(); await session.start();
  await session.pause();
  if (reuse) {
    assert.deepEqual(normalize(session.draft.previousMedia), prior.media, 'replaceExistingMedia preserves the prior take');
    assert.equal(session.draft.previousDurationMs, 7000);
    assert.equal(session.draft.durationMs, 1000, 'first replacement segment resets duration');
    await session.press('resume-recording'); await session.pause();
    assert.equal(session.draft.media.relativePaths.length, 2, 'later segments append to the replacement');
    assert.deepEqual(normalize(session.draft.previousMedia), prior.media);
  }
  let releaseSave;
  if (leaveDuring !== 'paused') {
    await session.press('resume-recording');
    await session.clock.advance(1000);
    if (leaveDuring === 'saving') { releaseSave = session.holdSave(); await session.press('pause-recording'); }
  }
  await session.leave(); assert.equal(session.dialogs.at(-1)[0], "You’re still recording");
  await session.answer(0); assert.equal(session.dispatches.length, 0, 'Keep Recording cancels leaving');
  await session.leave(); await session.answer(); assert.equal(session.dialogs.at(-1)[0], 'Discard this Story?');
  await session.answer(0); assert.equal(session.dispatches.length, 0, 'Cancel discard retains saved footage');
  const discardedPaths = mediaPaths(session.draft.media);
  await session.leave(); await session.answer(); await session.answer();
  if (releaseSave) {
    assert.equal(session.dispatches.length, 0, 'leave waits for the pending segment save before discarding');
    releaseSave(); await session.waitForDispatch(1);
  }
  await session.waitForDispatch(1);
  assert.deepEqual(session.dispatches, [{ type: 'GO_BACK' }], 'navigation waits for durable discard');
  assert.ok(discardedPaths.every(path => !session.disk.data.has(`document/${path}`)), 'discard removes saved attempt segments');
  if (reuse) {
    assert.deepEqual(normalize(session.draft.media), prior.media);
    assert.equal(session.draft.durationMs, 7000);
    assert.equal(session.disk.data.get(`document/${priorPath}`), 'synthetic-prior-take');
  } else assert.equal(session.draft, undefined, 'normal leave discards all saved footage after both confirmations');
  const remainingVideos = [...session.disk.data.keys()].filter(path => /\.mp4$/.test(path));
  assert.deepEqual(remainingVideos, reuse ? [`document/${priorPath}`] : [], 'the final in-flight segment is also discarded');
  await session.close();
}

for (const reuse of [false, true]) {
  const session = await setup({ reuse }); await session.start(); await session.pause();
  const draftId = session.draft.id, paths = mediaPaths(session.draft.media);
  session.kill(); session.disk.resume();
  const restarted = boot(session.disk); await restarted.repo.hydrateLocalStories();
  const recovered = restarted.repo.getActiveDraft(readerId, bookshelfId);
  assert.equal(recovered.id, draftId, 'process kill between segment saves retains the draft');
  assert.deepEqual(mediaPaths(normalize(recovered.media)), paths);
  assert.equal(recovered.durationMs, 1000);
  if (reuse) assert.deepEqual(normalize(recovered.previousMedia), prior.media);
  assert.ok(paths.every(path => session.disk.data.has(`document/${path}`)));
  session.disk.assertBackupsNoteFree('camera process kill');
}

// An interrupted upload pins both the destination and the server's old bytes.
// Replacing the take must use a new server submission, even after a process kill.
{
  const original = { ...prior, reservedBookshelfId: bookshelfId };
  const session = await setup({ reuse: true, priorRecord: original });
  await session.start();
  assert.equal(session.draft.reservedBookshelfId, bookshelfId, 'starting a retake does not invalidate a retry');
  await session.pause();
  const replacement = session.draft;
  assert.match(replacement.submissionId, /^local-[a-z0-9-]+$/);
  assert.notEqual(replacement.submissionId, original.id);
  assert.equal(replacement.reservedBookshelfId, undefined);
  await session.press('resume-recording');
  await session.finish();
  assert.equal(session.draft.submissionId, replacement.submissionId, 'segments share the new submission');
  session.kill(); session.disk.resume();
  const restarted = boot(session.disk);
  await restarted.repo.hydrateLocalStories();
  const current = restarted.repo.getActiveDraft(readerId, bookshelfId);
  assert.equal(current.submissionId, replacement.submissionId);
  await assert.rejects(restarted.repo.saveDraftReservedBookshelf(prior.id, readerId, bookshelfId, original), /Recording changed/);
  await assert.rejects(restarted.repo.discardDraft(prior.id, original), /Recording changed/);
  assert.ok(mediaPaths(current.media).every(path => session.disk.data.has(`document/${path}`)), 'late upload cannot delete the retake');
  await restarted.repo.saveDraftReservedBookshelf(prior.id, readerId, 'bookshelf-second', current);
  await restarted.repo.discardDraftReplacement(prior.id);
  const restored = restarted.repo.getActiveDraft(readerId, bookshelfId);
  assert.equal(restored.submissionId, undefined, 'the first take retries with its original draft id');
  assert.equal(restored.reservedBookshelfId, bookshelfId);
  assert.deepEqual(normalize(restored.media), prior.media);
}

// Exercise route normalization through the screen, including picker rules.
for (const [param, picker, selected] of [
  [[bookshelfId, 'ignored'], false, bookshelfId], [['  ' + bookshelfId + '  '], false, bookshelfId],
  [[], false, bookshelfId], [['  '], false, bookshelfId], [42, false, bookshelfId], [undefined, false, bookshelfId], [['missing', bookshelfId], false],
]) {
  const session = await setup({ route: true, params: { bookshelfId: param }, shelves: [shelf, { id: 'bookshelf-second', name: 'Second Test Bookshelf' }] });
  assert.equal(!!byId(session.routeTree, 'bookshelf-picker'), picker);
  const cameraNode = nodes(session.routeTree).find(node => node.type === 'CameraRecorder');
  assert.equal(cameraNode?.props.bookshelfId, selected);
  if (!param || Array.isArray(param) && !param[0]?.trim()) {
    assert.deepEqual(Array.from(cameraNode.props.initialBookshelfIds), [], 'general entry defers recipients until review');
  }
  await session.close();
}

const secondShelf = { id: 'bookshelf-second', name: 'Second Test Bookshelf' };
const thirdShelf = { id: 'bookshelf-third', name: 'Third Test Bookshelf' };
// A recovered take may belong to a different shelf than the first one on the
// general Record route. Its replacement must not target another active draft.
{
  const recovered = { ...prior, recovered: true, bookshelfId: secondShelf.id };
  const session = await setup({ route: true, reuse: true, priorRecord: recovered, params: { draftId: recovered.id }, shelves: [shelf, secondShelf] });
  const active = await session.world.repo.createDraft(readerId, secondShelf.id);
  await session.world.repo.saveDraftClip(active.id, { sampleKey: 'sample-recording' }, 12000);
  const recordAgain = session.press('record-again', true);
  await session.answer();
  await recordAgain;
  const camera = nodes(session.routeTree).find(node => node.type === 'CameraRecorder');
  assert.equal(camera.props.bookshelfId, secondShelf.id);
  assert.equal(camera.props.replacementDraftId, recovered.id);
  await session.mountRouteCamera();
  await session.start();
  await session.finish();
  assert.equal(session.world.repo.getActiveDraft(readerId, secondShelf.id).media.kind, 'sample');
  const updated = session.world.repo.listRecoveredRecordings().find(item => item.id === recovered.id);
  assert.notEqual(updated.media.relativePath, priorPath);
  assert.deepEqual(normalize(updated.previousMedia), prior.media);
  await assert.rejects(session.world.repo.createDraft('other-reader', secondShelf.id, {
    reuseExistingDraft: true, replacementDraftId: recovered.id,
  }), /Draft unavailable/);
  await session.close();
}

const multiShelfReview = await setup({
  route: true,
  reuse: true,
  params: { bookshelfId },
  shelves: [shelf, secondShelf, thirdShelf],
});
let picker = nodes(multiShelfReview.routeTree).find(node => node.type === 'BookshelfPicker');
assert.deepEqual(Array.from(picker.props.selectedBookshelfIds), [bookshelfId], 'the starting Bookshelf is pre-checked on review');
await picker.props.onToggle(secondShelf.id);
await settle();
picker = nodes(multiShelfReview.routeTree).find(node => node.type === 'BookshelfPicker');
await picker.props.onToggle(bookshelfId);
await settle();
picker = nodes(multiShelfReview.routeTree).find(node => node.type === 'BookshelfPicker');
assert.deepEqual(Array.from(picker.props.selectedBookshelfIds), [secondShelf.id],
  'the starting Bookshelf can be unchecked while another remains selected');
await picker.props.onToggle(secondShelf.id);
await settle();
picker = nodes(multiShelfReview.routeTree).find(node => node.type === 'BookshelfPicker');
assert.deepEqual(Array.from(picker.props.selectedBookshelfIds), [], 'the last selected Bookshelf can be cleared');
assert.equal(byId(multiShelfReview.routeTree, 'finish-story').props.disabled, true, 'empty picks disable publication');
assert.deepEqual(
  JSON.parse(await multiShelfReview.world.store.readManifest()).stories.find(story => story.id === prior.id).selectedBookshelfIds,
  [],
  'each picker toggle is persisted on the local draft',
);
await picker.props.onToggle(secondShelf.id);
await settle();
await multiShelfReview.press('finish-story', true);
const publishedWithoutStart = JSON.parse(await multiShelfReview.world.store.readManifest()).stories
  .find(story => story.id === prior.id);
assert.equal(publishedWithoutStart.bookshelfId, secondShelf.id, 'the remaining selected Bookshelf becomes primary');
assert.deepEqual(publishedWithoutStart.bookshelfIds, [secondShelf.id]);
await multiShelfReview.close();

const single = await setup({ route: true, params: { bookshelfId: [] } });
assert.equal(nodes(single.routeTree).find(node => node.type === 'CameraRecorder').props.bookshelfId, bookshelfId, 'invalid param skips picker for one shelf');
await single.close();
const singleReview = await setup({ route: true, reuse: true });
const singlePicker = nodes(singleReview.routeTree).find(node => node.type === 'BookshelfPicker');
assert.ok(singlePicker, 'a single-shelf review still shows the picker');
assert.deepEqual(Array.from(singlePicker.props.selectedBookshelfIds), [bookshelfId]);
await singleReview.close();

console.info('Mocked camera: native limits, segment budgets, pause/switch, lifecycle, leave/discard, replacement, process restart and route params passed.');
