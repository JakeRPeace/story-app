import assert from 'node:assert/strict';
import { boot, normalize, testParentViewer } from './storage-test-harness.mjs';
import { setup, prior, manifest, mediaPaths } from './camera-test-harness.mjs';

// One matrix exercises the actual camera/route events and repository transitions.
// A keeps the earlier take playable and owned; B releases every superseded clip
// before removing the Story and checking that its final sweep leaves no orphans.
const matrix = [
  { rule: 'A', name: 'crash', event: async context => {
    await context.session.start(); await context.session.pause();
    await restart(context);
  } },
  { rule: 'A', name: 'missing new clip', event: async context => {
    const { session } = context;
    await session.start(); await session.pause();
    await session.press('resume-recording'); await session.pause();
    session.disk.data.delete(`document/${mediaPaths(session.draft.media).at(-1)}`);
    await restart(context);
    assert.deepEqual(normalize(context.world.repo.getActiveDraft(prior.readerId, prior.bookshelfId).media), context.earlier.media);
  } },
  { rule: 'A', name: 'leave', event: async ({ session }) => {
    await session.start(); await session.pause();
    await session.leave(); await session.answer(); await session.answer();
    assert.deepEqual(session.dispatches, ['GO_BACK']);
  } },
  { rule: 'A', name: 'cancel', cancelConfirmation: true, event: async ({ session }) => {
    assert.equal(session.draft.previousMedia, undefined, 'cancelling Record Again keeps the saved take');
  } },
  { rule: 'A', name: 'countdown exit', event: async ({ session }) => {
    await session.press('start-recording'); await session.clock.advance(1000);
    await session.leave(); await session.answer(); await session.answer();
    assert.equal(session.captures.length, 0, 'countdown exit never starts the camera');
  } },
  ...['permissionLost', 'background'].map(event => ({ rule: 'A', name: event, event: async ({ session }) => {
    await session.start(); await session.pause();
    await session[event]();
  } })),
  { rule: 'B', name: 'discard re-recorded draft', event: async context => {
    await recordReplacement(context);
    await context.session.press('discard-story', true); await context.session.answer();
  } },
  { rule: 'B', name: 'deleteStory after switched-back take', event: async context => {
    await context.session.start(); await context.session.pause();
    await context.session.leave(); await context.session.answer(); await context.session.answer();
    assert.deepEqual(normalize(context.session.draft.media), context.earlier.media);
    await context.world.repo.finishDraft(prior.id);
    await context.world.repo.deleteStory(prior.id);
  } },
  { rule: 'B', name: 'delete finished Story with previous take', event: async context => {
    await recordReplacement(context);
    // Older/recovered manifests may already contain a finished record with both takes.
    await context.world.core.persistManifest(context.world.store, [{ ...context.session.draft, state: 'finished' }]);
    await restart(context);
    await context.world.repo.deleteStory(prior.id);
  } },
  { rule: 'B', name: 'successful newer-take save', event: async context => {
    await recordReplacement(context);
    const savedPaths = mediaPaths(context.session.draft.media);
    await context.session.press('finish-story', true);
    for (const path of mediaPaths(context.earlier.media)) assert.equal(context.session.disk.data.has(`document/${path}`), false, 'successful save releases the earlier take');
    const saved = context.world.repo.localStoryRepository.getStory(prior.id, testParentViewer);
    assert.ok(saved?.playbackSource, 'the successfully saved newer take is playable');
    assert.deepEqual(normalize(context.world.store.listClipPaths()), savedPaths, 'only the newer take remains until Story deletion');
    await context.world.repo.deleteStory(prior.id);
  } },
  { rule: 'B', name: 'discard plain draft', plain: true, event: async context => {
    await recordReplacement(context);
    context.id = context.session.draft.id;
    await context.session.press('discard-story', true); await context.session.answer();
  } },
  { rule: 'Recovery', name: 'finished segmented Story missing one segment', kinds: ['segments'], finished: true, event: async context => {
    assert.equal(context.earlier.previousMedia, undefined);
    context.session.disk.data.delete(`document/${mediaPaths(context.earlier.media).at(-1)}`);
    await restart(context);
  } },
];

async function restart(context) {
  context.session.kill(); context.killed = true; context.session.disk.resume();
  context.world = boot(context.session.disk);
  await context.world.repo.hydrateLocalStories();
  assert.equal(context.world.repo.useLocalStories().loadError, false);
}

async function recordReplacement({ session }) {
  await session.start(); await session.pause();
  await session.press('resume-recording'); await session.pause();
  await session.finish();
}

let caseCount = 0;
for (const row of matrix) for (const kind of row.kinds ?? ['file', 'segments']) {
  const earlier = { ...prior, ...(row.finished ? { state: 'finished' } : {}), media: kind === 'file' ? prior.media
    : { kind: 'segments', relativePaths: ['stories/local-camera-prior1.mp4', 'stories/local-camera-prior2.mp4'] } };
  const session = await setup({ reuse: !row.plain, priorRecord: earlier, route: !row.finished });
  const context = { session, world: session.world, earlier, id: prior.id, killed: false };
  if (!row.plain && !row.finished) {
    await session.press('record-again', true);
    await session.answer(row.cancelConfirmation ? 0 : 1);
  }
  if (!row.cancelConfirmation && !row.finished) await session.mountRouteCamera();
  const label = `${row.rule}: ${row.name}, earlier ${kind}`;
  try {
    await row.event(context);
    await context.world.repo.cleanupExpiredDrafts();
    const records = JSON.parse(session.disk.data.get(manifest)).stories;
    if (row.rule === 'A') {
      const current = records.find(record => record.id === earlier.id);
      assert.ok(current, `${label}: the earlier take retains its record`);
      const referenced = context.world.core.fileReferences([current]);
      for (const path of mediaPaths(earlier.media)) {
        assert.equal(session.disk.data.get(`document/${path}`), 'synthetic-prior-take', label);
        assert.ok(referenced.has(path), `${label}: earlier take is referenced`);
        assert.ok(context.world.store.resolveClipUri(path), `${label}: earlier take is playable`);
        assert.equal(context.world.store.protectedClipPaths().includes(path), false, `${label}: no permanent clip protection`);
      }
      assert.ok(context.world.repo.getDraftPlaybackSource(earlier.id), `${label}: the draft is playable`);
    } else if (row.rule === 'Recovery') {
      const current = records.find(record => record.id === earlier.id);
      const surviving = mediaPaths(earlier.media).slice(0, -1);
      assert.equal(current?.state, 'finished', `${label}: the finished Story remains`);
      assert.equal(current.previousMedia, undefined, `${label}: no earlier take to fall back to`);
      assert.deepEqual(current.media, { kind: 'segments', relativePaths: surviving });
      assert.equal(context.world.repo.useLocalStories().needsCheck, true, `${label}: needs-check survives cleanup`);
      assert.ok(context.world.repo.localStoryRepository.getStory(earlier.id, testParentViewer)?.playbackSource);
      assert.equal(context.world.store.tombstones().includes(earlier.id), false);
      for (const path of surviving) {
        assert.equal(session.disk.data.get(`document/${path}`), 'synthetic-prior-take', `${label}: survivor bytes remain`);
        assert.equal(context.world.store.tombstones().includes(path), false, `${label}: survivors are never tombstoned`);
        assert.ok(context.world.store.resolveClipUri(path), `${label}: survivors remain playable`);
      }
      const restarted = boot(session.disk);
      await restarted.repo.hydrateLocalStories();
      assert.equal(restarted.repo.useLocalStories().needsCheck, true, `${label}: needs-check survives another restart`);
      assert.deepEqual(JSON.parse(session.disk.data.get(manifest)).stories.find(record => record.id === earlier.id).media, current.media);
      assert.ok(restarted.repo.localStoryRepository.getStory(earlier.id, testParentViewer)?.playbackSource);
      for (const path of surviving) assert.equal(session.disk.data.get(`document/${path}`), 'synthetic-prior-take');
    } else {
      assert.ok(!records.some(record => record.id === context.id), `${label}: removal committed`);
      assert.equal(context.world.store.listClipPaths().length, 0, `${label}: zero clips and no orphans after sweep`);
      assert.equal(context.world.store.protectedClipPaths().length, 0, `${label}: no leaked protected clips`);
      const restarted = boot(session.disk);
      await restarted.repo.hydrateLocalStories();
      assert.equal(restarted.store.listClipPaths().length, 0, `${label}: restart cannot resurrect removed clips`);
    }
  } catch (error) { throw new Error(label, { cause: error }); }
  caseCount++;
  if (!context.killed) await session.close();
}

console.info(`Take lifecycle matrix passed: ${caseCount} cases; A retains playable earlier takes, B releases all Story clips, finished partial Stories keep survivors with needs-check.`);
