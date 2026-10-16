import assert from 'node:assert/strict';
import { Disk, boot, json, normalize, testParentViewer } from './storage-test-harness.mjs';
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

const day = 86400000, minute = 60000;
const expiryMatrix = [
  { name: 'finished replacement stays until 14 days from its start', state: 'finished', startedAgo: 14 * day - 1, outcome: 'keep' },
  { name: 'finished replacement expires at exactly 14 days', state: 'finished', startedAgo: 14 * day, outcome: 'revert' },
  { name: 'later edits do not reset a finished replacement clock', state: 'finished', startedAgo: 15 * day, outcome: 'revert' },
  { name: 'legacy finished replacement uses its last write', state: 'finished', legacy: true, startedAgo: 14 * day, outcome: 'revert' },
  { name: 'finished replacement release replays after deletion waits', state: 'finished', startedAgo: 15 * day, deferDeletion: true, outcome: 'revert' },
  { name: 'never-finished re-record stays until creation expiry', state: 'draft', createdAgo: 14 * day - 1, outcome: 'keep' },
  { name: 'never-finished re-record expires both takes from creation', state: 'draft', createdAgo: 14 * day, outcome: 'remove' },
  { name: 'draft release replays after deletion waits', state: 'draft', deferDeletion: true, outcome: 'remove' },
  ...['draft', 'finished'].map(state => ({
    name: `${state} replacement keeps the 10-minute guard`, state, startedAgo: 15 * day,
    updatedAgo: 10 * minute, outcome: 'keep',
  })),
  ...['draft', 'finished'].map(state => ({
    name: `${state} replacement expires beyond the 10-minute guard`, state, startedAgo: 15 * day,
    updatedAgo: 10 * minute + 1, outcome: state === 'finished' ? 'revert' : 'remove',
  })),
  ...['draft', 'finished'].map(state => ({
    name: `${state} replacement never expires with a pending take`, state, startedAgo: 15 * day, pending: true, outcome: 'keep',
  })),
  ...['recovered', 'restoredAt'].map(recovery => ({
    name: `unknown Reader ${recovery} draft stays exempt`, state: 'draft', recovery, outcome: 'keep',
  })),
];

for (const row of expiryMatrix) for (const kind of ['file', 'segments']) {
  const label = `Expiry: ${row.name}, earlier ${kind}`;
  const now = Date.now(), timestamp = ago => new Date(now - ago).toISOString();
  const earlier = {
    ...prior, state: row.state, createdAt: timestamp(row.createdAgo ?? 30 * day), updatedAt: timestamp(0),
    readerId: row.recovery ? 'unknown-reader' : prior.readerId,
    ...(row.recovery === 'recovered' ? { recovered: true } : {}),
    ...(row.recovery === 'restoredAt' ? { restoredAt: timestamp(30 * day) } : {}),
    media: kind === 'file' ? prior.media
      : { kind: 'segments', relativePaths: ['stories/local-camera-prior1.mp4', 'stories/local-camera-prior2.mp4'] },
  };
  const earlierPaths = mediaPaths(earlier.media);
  const disk = new Disk('native', [[manifest, json([earlier])],
    ...earlierPaths.map(path => [`document/${path}`, 'synthetic-prior-take'])],
  row.outcome === 'remove' ? [earlier.id] : [], [], { id: earlier.id, earlierPaths });
  let world = boot(disk);
  try {
    await world.repo.hydrateLocalStories();
    const startedAt = timestamp(row.startedAgo ?? day);
    // Import through both real repository paths; appending a second segment must
    // preserve the first segment's replacement clock and the original state.
    for (const index of [1, 2]) {
      const cacheFileName = `expiry-${index}.mp4`;
      disk.data.set(`cache/Camera/${cacheFileName}`, `replacement-segment-${index}`);
      await world.store.writePendingTake({ draftId: earlier.id, readerId: earlier.readerId, bookshelfId: earlier.bookshelfId,
        cacheFileName, durationMs: 2000, createdAt: index === 1 ? startedAt : timestamp(0),
        ...(index === 1 ? { replaceExistingMedia: true } : {}) });
      if (index === 1) await world.repo.retryPendingTake();
      else await world.repo.retryLoad();
    }
    const imported = JSON.parse(disk.data.get(manifest)).stories[0];
    assert.deepEqual(imported.previousMedia, earlier.media, label);
    assert.equal(imported.previousState, row.state, label);
    assert.equal(imported.replacementStartedAt, startedAt, `${label}: appending does not reset expiry`);
    assert.equal(imported.createdAt, earlier.createdAt, `${label}: re-recording does not reset draft creation`);
    const replacement = {
      ...imported, updatedAt: timestamp(row.updatedAgo ?? 11 * minute),
      ...(row.legacy ? { state: 'finished', previousState: undefined, replacementStartedAt: undefined, updatedAt: startedAt } : {}),
    };
    await world.core.persistManifest(world.store, [replacement]);
    const newPaths = mediaPaths(replacement.media);
    if (row.pending) {
      disk.data.set('cache/Camera/expiry-pending.mp4', 'pending-segment');
      await world.store.writePendingTake({ draftId: earlier.id, readerId: earlier.readerId, bookshelfId: earlier.bookshelfId,
        cacheFileName: 'expiry-pending.mp4', durationMs: 1000, createdAt: startedAt });
    }
    const deleteClip = world.store.deleteClip;
    if (row.deferDeletion) world.store.deleteClip = () => {};
    const clean = () => world.core.cleanupManifest(world.store, [replacement], [], now, false);
    const kept = await clean();
    const current = JSON.parse(disk.data.get(manifest)).stories.find(record => record.id === earlier.id);
    if (row.outcome === 'remove') {
      assert.equal(current, undefined, `${label}: the expired draft is removed`);
      assert.ok(world.store.tombstones().includes(earlier.id), label);
    } else {
      assert.ok(current, `${label}: the Story retains its record`);
      assert.equal(world.store.tombstones().includes(earlier.id), false, `${label}: the Story id is never tombstoned`);
      if (row.outcome === 'revert') {
        assert.equal(current.state, 'finished', label);
        assert.deepEqual(current.media, earlier.media, label);
        assert.equal(current.durationMs, earlier.durationMs, label);
        for (const field of ['previousMedia', 'previousDurationMs', 'previousState', 'replacementStartedAt']) {
          assert.equal(current[field], undefined, `${label}: ${field} is cleared`);
        }
      } else assert.deepEqual(current, normalize(replacement), `${label}: both takes keep their owner`);
      for (const path of earlierPaths) {
        assert.equal(disk.data.get(`document/${path}`), 'synthetic-prior-take', label);
        assert.ok(world.core.fileReferences([current]).has(path), label);
        assert.ok(world.store.resolveClipUri(path), label);
        assert.equal(world.store.tombstones().includes(path), false, label);
      }
    }
    const released = row.outcome === 'remove' ? [...earlierPaths, ...newPaths] : row.outcome === 'revert' ? newPaths : [];
    for (const path of released) {
      assert.ok(world.store.tombstones().includes(path), `${label}: released clips have tombstones`);
      assert.equal(disk.data.has(`document/${path}`), !!row.deferDeletion, label);
    }
    if (row.outcome === 'keep') for (const path of newPaths) {
      assert.ok(world.store.resolveClipUri(path), label);
      assert.equal(world.store.tombstones().includes(path), false, label);
    }
    if (row.pending) {
      assert.ok(world.store.readPendingTake(), `${label}: pending take remains`);
      assert.equal(disk.data.get('cache/Camera/expiry-pending.mp4'), 'pending-segment', label);
    } else if (row.outcome !== 'keep') {
      if (row.deferDeletion) {
        const removals = JSON.parse(disk.data.get(manifest)).pendingStoryRemovals;
        assert.ok(removals.some(entry => entry.id === earlier.id && !!entry.mediaOnly === (row.outcome === 'revert')), label);
        world.store.deleteClip = deleteClip;
      }
      world = boot(disk);
      await world.repo.hydrateLocalStories();
      assert.equal(world.repo.useLocalStories().loadError, false, label);
      for (const path of released) assert.equal(disk.data.has(`document/${path}`), false, `${label}: restart completes clip release`);
      assert.equal(world.store.listClipPaths().length, row.outcome === 'revert' ? earlierPaths.length : 0, label);
      if (row.outcome === 'revert') {
        assert.ok(world.repo.localStoryRepository.getStory(earlier.id, testParentViewer)?.playbackSource, `${label}: earlier finished Story stays playable after restart`);
      }
    }
    assert.deepEqual(normalize(kept), current ? [current] : [], label);
    assert.equal(world.store.protectedClipPaths().length, 0, `${label}: no permanent clip protection`);
    disk.assertSafe(label);
  } catch (error) { throw new Error(label, { cause: error }); }
  caseCount++;
}

console.info(`Take lifecycle matrix passed: ${caseCount} cases; earlier takes survive abandonment, expiry reverts finished Stories or releases both draft takes, guarded/recovered drafts stay owned.`);
