import assert from 'node:assert/strict';
import { Disk, boot as bootStore, json, key, now, privateNote, realParse, record, normalize, testParentViewer } from './storage-test-harness.mjs';

// Keep an event-loop turn for every media chunk without paying Node's minimum
// timer delay on every replay. test-media-integrity uses real timers to verify
// yielding. Positive delays and the other harness consumers stay on real timers.
function schedule(callback, delay, ...args) {
  return delay === 0 ? setImmediate(callback, ...args) : setTimeout(callback, delay, ...args);
}

// Storage crash scenarios exercise authorized edits/deletions. Keep their
// synthetic creator links explicit as application membership checks evolve.
function boot(disk) {
  const world = bootStore(disk, { schedule });
  for (const text of disk.data.values()) for (const story of disk.records(text)) {
    if (typeof story.readerId === 'string' && story.readerId !== 'unknown-reader' &&
      !world.fixtureRelationships.some(link => link.personId === story.readerId && link.bookshelfId === story.bookshelfId)) {
      world.fixtureRelationships.push({ personId: story.readerId, bookshelfId: story.bookshelfId, status: 'active' });
    }
  }
  return world;
}

function worldTombstones(disk, platform) {
  const name = platform === 'native' ? 'document/stories/tombstones.json' : `${key}.tombstones`;
  try { const values = realParse(disk.data.get(name) ?? '[]'); return Array.isArray(values) ? values : []; }
  catch { return []; }
}

function scenarios(platform) {
  const manifest = platform === 'native' ? 'document/stories/manifest.json' : key;
  const backup = platform === 'native' ? 'document/stories/manifest.corrupt-123.json' : `${key}.corrupt-123`;
  const stage = backup + '.tmp';
  const path = name => platform === 'native' ? `document/stories/${name}.json` : `${key}.${name}`;
  const one = record('one', platform, { note: 'Keep this unrelated note' });
  const two = record('two', platform);
  const older = record('older', platform, { note: 'Keep older note' });
  const unique = record('unique', platform);
  const removed = record('remove', platform, { state: 'draft', note: privateNote });
  const softRemoved = record('soft-remove', platform);
  const softRemovedAt = new Date(now - 86400000).toISOString();
  const oldTakeAt = new Date(now - 30 * 86400000).toISOString();
  const pendingDraft = record('pending-marker', 'native', {
    state: 'draft', createdAt: oldTakeAt, updatedAt: oldTakeAt, media: null,
  });
  const pendingTake = {
    draftId: pendingDraft.id, readerId: pendingDraft.readerId, bookshelfId: pendingDraft.bookshelfId,
    cacheFileName: 'pending-marker.mov', durationMs: 60000, createdAt: oldTakeAt,
  };
  const alreadyImportedPath = `stories/local-pending-already-imported-take.mp4`;
  const alreadyImportedDraft = record('pending-already-imported', 'native', {
    state: 'draft', createdAt: oldTakeAt, updatedAt: new Date(now).toISOString(),
    media: { kind: 'file', relativePath: alreadyImportedPath },
  });
  const alreadyImportedTake = {
    draftId: alreadyImportedDraft.id, readerId: alreadyImportedDraft.readerId, bookshelfId: alreadyImportedDraft.bookshelfId,
    cacheFileName: 'pending-already-imported.mov', importPath: alreadyImportedPath,
    durationMs: 60000, createdAt: oldTakeAt,
  };
  const unknown = { id: 'future-record', media: { relativePath: 'stories/future.mp4' }, unknown: { keep: true } };
  const seed = (stories = [one, two], extras = []) => {
    const entries = [[manifest, json(stories)], ...extras];
    if (platform === 'native') {
      for (const story of [one, two, older, unique, removed]) entries.push([`document/${story.media.relativePath}`, `video-${story.id}`]);
      entries.push(['document/stories/future.mp4', 'future-media']);
    }
    return entries;
  };
  const final = async (world, disk, expected, absent = []) => {
    await world.repo.retryLoad();
    assert.equal(world.repo.useLocalStories().loadError, false);
    const current = realParse(disk.data.get(manifest));
    for (const id of expected) assert.ok(current.stories.some(story => story.id === id), `Expected live ${id}`);
    for (const id of absent) assert.ok(!current.stories.some(story => story.id === id), `Removed ${id}`);
    const liveOne = current.stories.find(story => story.id === one.id);
    if (liveOne) {
      const { mediaChecksums: _checksums, ...metadata } = normalize(liveOne);
      assert.deepEqual(metadata, one);
    }
  };
  return [
    {
      name: 'manifest save', seed: seed(),
      run: world => world.core.persistManifest(world.store, [one, { ...two, note: 'Saved update' }]),
      final: async (world, disk) => { await final(world, disk, [one.id, two.id]); assert.equal(realParse(disk.data.get(manifest)).stories.find(story => story.id === two.id).note, 'Saved update'); },
    },
    {
      name: 'manifest save with unique interrupted stage', seed: seed([one, two], [[manifest + '.tmp', json([one, two, unique])]]),
      run: world => world.core.persistManifest(world.store, [one, two]),
      final: (world, disk) => final(world, disk, [one.id, two.id]),
    },
    ...['envelope', 'array', 'resolved', 'stage only', 'unique stage', 'duplicate stage', 'malformed stage'].map(kind => ({
      name: `backup migration ${kind}`,
      seed: seed([one, two], [[kind === 'stage only' ? stage : backup, kind === 'array' ? JSON.stringify([removed, older, unknown]) : json([removed, older, unknown])],
        ...(kind === 'resolved' ? [[path('backups-resolved'), JSON.stringify([backup.split('/').at(-1)])]] : []),
        ...(kind.endsWith('stage') ? [[stage, kind === 'malformed stage' ? '{broken' : json(kind === 'unique stage' ? [unique] : [removed, older, unknown])]] : []),
      ]),
      run: world => world.core.loadManifest(world.store),
      final: async (world, disk) => {
        await final(world, disk, [one.id, two.id]);
        const copies = [...disk.data.values()].flatMap(text => disk.records(text));
        assert.ok(copies.some(story => story.id === removed.id && story.note === undefined));
        assert.ok(copies.some(story => story.id === older.id && story.note === undefined));
        assert.equal(realParse(disk.data.get(manifest)).stories.find(story => story.id === one.id).note, one.note);
      },
    })),
    {
      name: 'backup migration with only a live manifest stage',
      seed: seed([one, two], [[backup, json([older])], [manifest + '.tmp', json([one, two])]]).filter(([name]) => name !== manifest),
      run: world => world.core.loadManifest(world.store),
      final: (world, disk) => final(world, disk, [one.id, two.id]),
    },
    {
      name: 'unreadable backup quarantine', seed: seed([one, two], [[backup, '{broken']]),
      run: world => world.core.loadManifest(world.store),
      final: async (world, disk) => {
        await final(world, disk, [one.id, two.id]);
        assert.equal(disk.data.has(backup), false);
        const badPrefix = platform === 'native' ? backup + '.bad-' : backup + '.json.bad-';
        const marker = [...disk.data].find(([name, text]) => {
          if (!name.startsWith(badPrefix)) return false;
          try { const value = realParse(text); return value.quarantined === true && value.reason === 'parse-failed'; }
          catch { return false; }
        });
        assert.ok(marker);
        assert.deepEqual({ quarantined: realParse(marker[1]).quarantined, reason: realParse(marker[1]).reason }, { quarantined: true, reason: 'parse-failed' });
        assert.equal(marker[1].includes('{broken'), false);
        assert.equal(world.repo.useLocalStories().needsCheck, false);
        const loaded = await world.core.loadManifest(world.store);
        const noOrphanClips = { ...world.store, listClipPaths: () => [] };
        assert.equal((await world.core.restoreFromNewestBackup(noOrphanClips, loaded.records, now, one.bookshelfId)).restored, 0);
      },
    },
    {
      name: 'restore', seed: seed([one], [[backup, json([older, unique, unknown])]]),
      run: async world => { const loaded = await world.core.loadManifest(world.store); await world.core.restoreFromNewestBackup(world.store, loaded.records, now, one.bookshelfId); },
      final: async (world, disk) => {
        await final(world, disk, [one.id, older.id, unique.id]);
        assert.ok(realParse(disk.data.get(manifest)).stories.some(story => story.id === unknown.id));
        const failedParseMarker = (await world.store.listCorruptBackups(true)).find(item => {
          try { const value = realParse(item.json); return value.quarantined === true && value.reason === 'parse-failed'; }
          catch { return false; }
        });
        assert.equal(world.store.corruptBackupExists(), !!failedParseMarker);
        assert.equal(world.store.sweepDisabled(), !!failedParseMarker);
        assert.equal(realParse(disk.data.get(manifest)).stories.find(story => story.id === older.id).note, undefined);
      },
    },
    {
      name: 'Repair protection', seed: seed([one, two], [[path('tombstones'), '{broken'], [path('protected-clips'), '{broken'], [backup, json([older])]]),
      run: async world => { const loaded = await world.core.loadManifest(world.store); await world.store.repairProtection(loaded.records); },
      final: async (world, disk) => { await final(world, disk, [one.id, two.id]); assert.equal(world.store.needsCheck(), false); assert.ok(world.store.tombstones().includes(older.id)); },
    },
    {
      name: 'removal journal replay without notes',
      seed: seed([one, two], [[backup, json([{ ...removed, note: undefined }, { ...older, note: undefined }])],
        [manifest, JSON.stringify({ version: 2, stories: [one, two], pendingStoryRemovals: [{ id: removed.id, paths: platform === 'native' ? [removed.media.relativePath] : [] }] })],
      ]), removed: [removed.id],
      run: world => world.core.loadManifest(world.store),
      final: async (world, disk) => {
        await final(world, disk, [one.id, two.id], [removed.id]);
        assert.ok(world.store.tombstones().includes(removed.id));
        assert.equal(Object.hasOwn(realParse(disk.data.get(manifest)), 'pendingStoryRemovals'), false);
        if (platform === 'native') assert.equal(disk.data.has(`document/${removed.media.relativePath}`), false);
      },
    },
    {
      name: 'soft delete marker then manifest',
      seed: seed([one, two, softRemoved], platform === 'native' ? [[`document/${softRemoved.media.relativePath}`, `video-${softRemoved.id}`]] : []),
      markerCommitCount: disk => {
        const marker = path('story-removals');
        const index = disk.log.findIndex(entry => platform === 'native'
          ? entry.op === 'rename' && entry.path === `${marker}.tmp`
          : entry.op === 'set' && entry.path === marker);
        return index < 0 ? 0 : index + 1;
      },
      assertMarkerOnlyCrash: disk => {
        const marker = path('story-removals');
        const current = realParse(disk.data.get(manifest));
        assert.ok(JSON.parse(disk.data.get(marker)).some(entry => entry.id === softRemoved.id),
          'a crash after marker commit retains the independent removal marker');
        assert.equal(current.stories.find(story => story.id === softRemoved.id)?.removedAt, undefined,
          'the marker-commit kill point precedes the manifest removedAt save');
        assert.equal(worldTombstones(disk, platform).includes(softRemoved.id), false,
          'a crash between marker and manifest never tombstones the Story id');
      },
      run: async world => {
        await world.repo.hydrateLocalStories();
        await world.repo.deleteStory(softRemoved.id, { id: softRemoved.readerId, role: 'reader' });
      },
      afterCrash: async (world, disk) => {
        const recordAfterCrash = realParse(await world.store.readManifest()).stories.find(story => story.id === softRemoved.id);
        const markers = world.store.removalMarkers();
        const marked = markers.some(marker => marker.id === softRemoved.id);
        const removed = !!recordAfterCrash?.removedAt;
        assert.equal(world.store.tombstones().includes(softRemoved.id), false, 'soft delete never tombstones the Story id');
        if (marked || removed) {
          assert.equal(world.repo.localStoryRepository.getStory(softRemoved.id, { id: softRemoved.readerId, role: 'reader' }), undefined,
            'a marker or removedAt keeps the Story out of live views after relaunch');
          assert.ok(world.repo.localStoryRepository.listDeletedStories({ id: softRemoved.readerId, role: 'reader' })
            .some(story => story.id === softRemoved.id), 'a marked Story remains recoverable in Recently Deleted');
        } else {
          assert.ok(recordAfterCrash && !recordAfterCrash.removedAt, 'an unmarked interrupted delete leaves a fully live record');
          assert.ok(world.repo.localStoryRepository.getStory(softRemoved.id, { id: softRemoved.readerId, role: 'reader' }));
        }
        void disk;
      },
      final: async (world, disk) => {
        const current = realParse(disk.data.get(manifest));
        const recordAfter = current.stories.find(story => story.id === softRemoved.id);
        assert.ok(recordAfter?.removedAt, 'soft delete commits removedAt after its marker');
        assert.ok(world.store.removalMarkers().some(marker => marker.id === softRemoved.id));
        assert.equal(world.store.tombstones().includes(softRemoved.id), false);
        assert.equal(world.repo.localStoryRepository.getStory(softRemoved.id, { id: softRemoved.readerId, role: 'reader' }), undefined);
      },
    },
    {
      name: 'restore manifest then marker clear',
      seed: seed([one, two, { ...softRemoved, removedAt: softRemovedAt }], [
        ...(platform === 'native' ? [[`document/${softRemoved.media.relativePath}`, `video-${softRemoved.id}`]] : []),
        [path('story-removals'), JSON.stringify([{ id: softRemoved.id, removedAt: softRemovedAt }])],
      ]),
      markerCommitCount: disk => {
        const marker = path('story-removals');
        const entries = disk.log.map((entry, index) => ({ entry, index })).filter(({ entry }) => platform === 'native'
          ? entry.op === 'rename' && entry.path === `${marker}.tmp`
          : entry.op === 'set' && entry.path === marker);
        return entries.length ? entries.at(-1).index + 1 : 0;
      },
      assertMarkerOnlyCrash: disk => {
        const marker = path('story-removals');
        const current = realParse(disk.data.get(manifest));
        assert.equal(current.stories.find(story => story.id === softRemoved.id)?.removedAt, undefined,
          'a crash after Restore clears the manifest removal time first');
        assert.equal(JSON.parse(disk.data.get(marker)).some(entry => entry.id === softRemoved.id), false,
          'the Restore marker-clear commit leaves the Story unmarked');
        assert.equal(worldTombstones(disk, platform).includes(softRemoved.id), false);
      },
      run: async world => {
        await world.repo.hydrateLocalStories();
        const current = realParse(await world.store.readManifest()).stories.find(story => story.id === softRemoved.id);
        if (current?.removedAt) await world.repo.restoreDeletedStory(softRemoved.id, { id: softRemoved.readerId, role: 'reader' });
      },
      afterCrash: async world => {
        const recordAfterCrash = realParse(await world.store.readManifest()).stories.find(story => story.id === softRemoved.id);
        const marked = world.store.removalMarkers().some(marker => marker.id === softRemoved.id);
        assert.equal(world.store.tombstones().includes(softRemoved.id), false, 'Restore never tombstones the Story id');
        if (marked || recordAfterCrash?.removedAt) {
          assert.equal(world.repo.localStoryRepository.getStory(softRemoved.id, { id: softRemoved.readerId, role: 'reader' }), undefined,
            'an uncleared marker keeps the Story recoverable as removed');
          assert.ok(world.repo.localStoryRepository.listDeletedStories({ id: softRemoved.readerId, role: 'reader' })
            .some(story => story.id === softRemoved.id));
        } else {
          assert.ok(recordAfterCrash && !recordAfterCrash.removedAt, 'a cleared marker leaves a fully live manifest');
          assert.ok(world.repo.localStoryRepository.getStory(softRemoved.id, { id: softRemoved.readerId, role: 'reader' }));
        }
      },
      final: async (world, disk) => {
        const current = realParse(disk.data.get(manifest));
        const recordAfter = current.stories.find(story => story.id === softRemoved.id);
        assert.ok(recordAfter && !recordAfter.removedAt, 'Restore clears removedAt before clearing the marker');
        assert.equal(world.store.removalMarkers().some(marker => marker.id === softRemoved.id), false);
        assert.ok(world.repo.localStoryRepository.getStory(softRemoved.id, { id: softRemoved.readerId, role: 'reader' }));
      },
    },
    ...['non-array', 'one-invalid-entry'].map(kind => {
      const rawRemovalValue = kind === 'non-array'
        ? '{ "not": "an array" }'
        : `[ { "id": "${removed.id}", "paths": ${JSON.stringify(platform === 'native' ? [removed.media.relativePath] : [])} }, { "id": 7, "paths": [] } ]`;
      const rawManifest = `{"version":2,"stories":[${JSON.stringify(one)}],"pendingStoryRemovals" : ${rawRemovalValue}}`;
      return {
        name: `Repair malformed removal log ${kind}`,
        seed: seed([one], [[backup, json([removed])], [manifest, rawManifest]]), removed: kind === 'one-invalid-entry' ? [removed.id] : [],
        run: async world => {
          await world.repo.hydrateLocalStories();
          if (world.repo.useLocalStories().needsCheck) {
            assert.equal(await world.store.readManifest(), rawManifest);
            await world.repo.repairProtection();
          }
        },
        final: async (world, disk) => {
          await final(world, disk, [one.id], [removed.id]);
          const current = realParse(disk.data.get(manifest));
          assert.equal(Object.hasOwn(current, 'pendingStoryRemovals'), false);
          assert.ok(world.store.tombstones().includes(removed.id));
          const quarantine = [...disk.data].find(([name, text]) => name.includes('pending-story-removals.bad-') && text === rawRemovalValue);
          assert.ok(quarantine);
          assert.equal(quarantine[1], rawRemovalValue);
          assert.equal(world.repo.useLocalStories().needsCheck, false);
          const loaded = await world.core.loadManifest(world.store);
          const noOrphanClips = { ...world.store, listClipPaths: () => [] };
          assert.equal((await world.core.restoreFromNewestBackup(noOrphanClips, loaded.records, now, one.bookshelfId)).restored, 0);
        },
      };
    }),
    ...['discard', 'delete'].map(kind => ({
      name: kind, seed: seed([one, two, { ...removed, state: kind === 'discard' ? 'draft' : 'finished' }], [[backup, json([removed, older])]]),
      removed: kind === 'discard' ? [removed.id] : [],
      run: async world => {
        await world.repo.hydrateLocalStories();
        if (kind === 'discard' && world.repo.getActiveDraft(removed.readerId, removed.bookshelfId)) await world.repo.discardDraft(removed.id);
        else if (kind === 'delete' && world.repo.localStoryRepository.getStory(removed.id, testParentViewer)) {
          await world.repo.deleteStory(removed.id, { id: removed.readerId, role: 'reader' });
        }
        else await world.core.loadManifest(world.store);
      },
      final: async (world, disk) => {
        await world.repo.retryLoad();
        assert.equal(world.repo.useLocalStories().loadError, false);
        const current = realParse(disk.data.get(manifest));
        assert.ok(current.stories.some(story => story.id === one.id));
        assert.ok(current.stories.some(story => story.id === two.id));
        const removedRecord = current.stories.find(story => story.id === removed.id);
        if (kind === 'discard') {
          assert.equal(removedRecord, undefined);
          assert.ok(![...disk.data.values()].join('').includes(privateNote));
          assert.ok(world.store.tombstones().includes(removed.id));
          if (platform === 'native') assert.equal(disk.data.has(`document/${removed.media.relativePath}`), false);
        } else {
          assert.ok(removedRecord, 'a deleted Story remains recoverable during its retention period');
          assert.equal(removedRecord.note, privateNote);
          assert.ok(!removedRecord.removedAt || Number.isFinite(Date.parse(removedRecord.removedAt)));
          if (removedRecord.removedAt) assert.equal(world.repo.localStoryRepository.getStory(removed.id, testParentViewer), undefined);
          else assert.ok(world.repo.localStoryRepository.getStory(removed.id, testParentViewer));
          assert.equal(world.store.tombstones().includes(removed.id), false);
          if (platform === 'native') assert.equal(disk.data.get(`document/${removed.media.relativePath}`), `video-${removed.id}`);
        }
      },
    })),
    {
      name: 'expiry and dedupe', seed: seed([one, two,
        { ...removed, createdAt: oldTakeAt, updatedAt: oldTakeAt },
        { ...older, state: 'draft', readerId: two.readerId, updatedAt: new Date(now - 20 * 60 * 1000).toISOString() },
        { ...unique, state: 'draft', readerId: two.readerId, updatedAt: new Date(now - 15 * 60 * 1000).toISOString() },
      ], [[backup, json([removed, older])]]), removed: [removed.id, older.id],
      run: async world => { const loaded = await world.core.loadManifest(world.store); await world.core.cleanupManifest(world.store, loaded.records.filter(world.core.validManifestRecord), [], now); },
      final: async (world, disk) => {
        await final(world, disk, [one.id, two.id, unique.id], [removed.id, older.id]);
        assert.ok(world.store.tombstones().includes(removed.id));
        if (platform === 'native') {
          assert.ok(world.store.tombstones().includes(removed.media.relativePath));
          assert.equal(disk.data.has(`document/${removed.media.relativePath}`), false);
          assert.ok(world.store.tombstones().includes(older.media.relativePath));
          assert.equal(disk.data.has(`document/${older.media.relativePath}`), false);
        }
        assert.ok(world.store.tombstones().includes(older.id));
      },
    },
    ...(platform === 'native' ? [
      ...['draft', 'finished', 'replacement'].map(mode => {
        const replacement = mode === 'replacement';
        const first = 'stories/local-missing-media-first.mp4';
        const missing = 'stories/local-missing-media-missing.mp4';
        const priorPaths = ['stories/local-missing-media-prior1.mp4', 'stories/local-missing-media-prior2.mp4'];
        const prior = { kind: 'segments', relativePaths: priorPaths };
        const draft = record('missing-media', platform, {
          state: mode === 'finished' ? 'finished' : 'draft', createdAt: new Date(now - 86400000).toISOString(),
          updatedAt: new Date(now - 11 * 60 * 1000).toISOString(), durationMs: 9000,
          media: { kind: 'segments', relativePaths: [first, missing] },
          ...(replacement ? { previousMedia: prior, previousDurationMs: 4000 } : {}),
        });
        const pendingPath = 'stories/local-missing-media-pending.mp4';
        const pending = { draftId: draft.id, readerId: draft.readerId, bookshelfId: draft.bookshelfId,
          cacheFileName: 'replacement.mov', importPath: pendingPath, createdAt: draft.createdAt, durationMs: 2000 };
        return {
          name: replacement ? 'restore prior take after missing replacement segment' : `partial ${mode} segment needs-check`,
          discardedClips: replacement ? [first] : [],
          ...(replacement ? { takeLifecycle: { id: draft.id, earlierPaths: priorPaths } } : {}),
          seed: [[manifest, json([draft, one])], [`document/${first}`, 'surviving-new-segment'],
            [`document/${one.media.relativePath}`, 'unrelated-video'],
            ...(replacement ? [...priorPaths.map(path => [`document/${path}`, 'intact-previous-' + path]),
              [path('pending-take'), JSON.stringify(pending)], ['cache/Camera/replacement.mov', 'pending-camera-segment'],
              [`document/${pendingPath}`, 'pending-import'], [`document/${pendingPath}.tmp`, 'pending-import']] : [])],
          run: async (world, disk) => {
            const before = realParse(disk.data.get(manifest)).stories.find(story => story.id === draft.id);
            await world.repo.retryLoad();
            if (!replacement && before.media?.relativePaths?.includes(missing)) assert.equal(world.repo.useLocalStories().needsCheck, true);
          },
          final: async (world, disk) => {
            await final(world, disk, [draft.id, one.id]);
            const current = realParse(disk.data.get(manifest)).stories.find(story => story.id === draft.id);
            assert.deepEqual(current.media, replacement ? prior : { kind: 'segments', relativePaths: [first] });
            assert.equal(current.previousMedia, undefined);
            assert.equal(current.durationMs, replacement ? 4000 : undefined);
            assert.equal(world.store.tombstones().includes(draft.id), false);
            if (replacement) {
              for (const path of priorPaths) assert.equal(disk.data.get(`document/${path}`), 'intact-previous-' + path);
              assert.equal(disk.data.has(`document/${first}`), false, 'journal replay removes the switched-out clip even after Repair');
              assert.equal(disk.data.has('cache/Camera/replacement.mov'), false);
              assert.equal(disk.data.has(`document/${pendingPath}`), false);
              assert.equal(world.store.readPendingTake(), null);
              assert.equal(world.repo.useLocalStories().pendingTake, null);
            } else {
              assert.equal(disk.data.get(`document/${first}`), 'surviving-new-segment');
              assert.equal(world.store.tombstones().includes(first), false, 'partial Story survivors are never tombstoned');
            }
          },
        };
      }),
      ...['draft', 'finished'].map(state => {
        const first = 'stories/local-backup-partial-first.mp4';
        const missing = 'stories/local-backup-partial-missing.mp4';
        const last = 'stories/local-backup-partial-last.mp4';
        const backedUp = record('backup-partial', platform, { state, durationMs: 9000,
          media: { kind: 'segments', relativePaths: [first, missing, last] } });
        return {
          name: `restore partial segmented ${state} keeps survivors`,
          seed: [[manifest, json([one])], [backup, json([backedUp])],
            [`document/${one.media.relativePath}`, 'unrelated-video'],
            [`document/${first}`, 'first-surviving-segment'], [`document/${last}`, 'last-surviving-segment']],
          run: async world => {
            const loaded = await world.core.loadManifest(world.store);
            await world.core.restoreFromNewestBackup(world.store, loaded.records, now, one.bookshelfId);
          },
          final: async (world, disk) => {
            await final(world, disk, [one.id, backedUp.id]);
            const current = realParse(disk.data.get(manifest)).stories.find(story => story.id === backedUp.id);
            assert.equal(current.state, state);
            assert.deepEqual(current.media, { kind: 'segments', relativePaths: [first, last] });
            assert.equal(current.durationMs, undefined);
            assert.equal(world.store.tombstones().includes(backedUp.id), false);
            for (const path of [first, last]) assert.equal(world.store.tombstones().includes(path), false);
            assert.equal(disk.data.get(`document/${first}`), 'first-surviving-segment');
            assert.equal(disk.data.get(`document/${last}`), 'last-surviving-segment');
          },
        };
      }),
      {
        name: 'finished replacement expiry retains only the previous take',
        discardedClips: ['stories/local-expiring-replacement-take.mp4'],
        seed: [[manifest, json([record('expiring-replacement', platform, {
          state: 'draft', createdAt: oldTakeAt, updatedAt: oldTakeAt,
          previousMedia: { kind: 'file', relativePath: 'stories/local-expiring-replacement-prior.mp4' },
          previousState: 'finished', replacementStartedAt: oldTakeAt,
        }), one])],
        ['document/stories/local-expiring-replacement-take.mp4', 'expired-new-take'],
        ['document/stories/local-expiring-replacement-prior.mp4', 'intact-prior-take'],
        [`document/${one.media.relativePath}`, 'unrelated-video']],
        takeLifecycle: { id: 'local-expiring-replacement', earlierPaths: ['stories/local-expiring-replacement-prior.mp4'] },
        run: async world => {
          const loaded = await world.core.loadManifest(world.store);
          await world.core.cleanupManifest(world.store, loaded.records.filter(world.core.validManifestRecord), [], now);
        },
        final: async (world, disk) => {
          await final(world, disk, [one.id, 'local-expiring-replacement']);
          assert.equal(disk.data.get('document/stories/local-expiring-replacement-prior.mp4'), 'intact-prior-take');
          assert.equal(disk.data.has('document/stories/local-expiring-replacement-take.mp4'), false);
          const current = realParse(disk.data.get(manifest)).stories.find(story => story.id === 'local-expiring-replacement');
          assert.equal(current.state, 'finished');
          assert.deepEqual(current.media, { kind: 'file', relativePath: 'stories/local-expiring-replacement-prior.mp4' });
          assert.equal(current.previousMedia, undefined);
          assert.equal(world.store.protectedClipPaths().includes('stories/local-expiring-replacement-prior.mp4'), false);
        },
      },
      {
        name: 'mixed switch-back and partial finished Story needs-check',
        discardedClips: ['stories/local-mixed-new.mp4'],
        takeLifecycle: { id: 'local-mixed', earlierPaths: ['stories/local-mixed-prior.mp4'] },
        seed: [[manifest, json([
          record('mixed', platform, { state: 'draft', durationMs: 9000,
            media: { kind: 'segments', relativePaths: ['stories/local-mixed-new.mp4', 'stories/local-mixed-missing.mp4'] },
            previousMedia: { kind: 'file', relativePath: 'stories/local-mixed-prior.mp4' }, previousDurationMs: 4000 }),
          record('mixed-partial', platform, {
            media: { kind: 'segments', relativePaths: ['stories/local-mixed-partial-survivor.mp4', 'stories/local-mixed-partial-missing.mp4'] } }), one,
        ])], ['document/stories/local-mixed-new.mp4', 'switched-out-video'],
        ['document/stories/local-mixed-prior.mp4', 'intact-earlier-take'],
        ['document/stories/local-mixed-partial-survivor.mp4', 'partial-surviving-video'],
        [`document/${one.media.relativePath}`, 'unrelated-video']],
        run: world => world.repo.retryLoad(),
        final: async (world, disk) => {
          // A needs-check block may defer deletion, but never its tombstone/intent.
          const state = realParse(disk.data.get(manifest));
          assert.ok(world.store.tombstones().includes('stories/local-mixed-new.mp4'));
          if (world.repo.useLocalStories().needsCheck) {
            assert.ok(state.pendingStoryRemovals.some(entry => entry.mediaOnly && entry.paths.includes('stories/local-mixed-new.mp4')));
            await world.repo.repairProtection();
          }
          await final(world, disk, [one.id, 'local-mixed', 'local-mixed-partial']);
          assert.equal(disk.data.has('document/stories/local-mixed-new.mp4'), false);
          assert.equal(disk.data.get('document/stories/local-mixed-prior.mp4'), 'intact-earlier-take');
          assert.equal(disk.data.get('document/stories/local-mixed-partial-survivor.mp4'), 'partial-surviving-video');
          assert.equal(world.store.tombstones().includes('local-mixed'), false);
        },
      },
      ...['file', 'segments'].flatMap(kind => ['discard', 'delete switched-back', 'delete finished with previous', 'finish newer'].map(action => {
        const earlierPaths = ['stories/local-release-prior1.mp4', ...(kind === 'segments' ? ['stories/local-release-prior2.mp4'] : [])];
        const currentPaths = ['stories/local-release-new1.mp4', 'stories/local-release-new2.mp4'];
        const draft = record('release', platform, {
          state: action === 'delete finished with previous' ? 'finished' : 'draft',
          durationMs: 9000, previousDurationMs: 4000,
          media: { kind: 'segments', relativePaths: currentPaths },
          previousMedia: kind === 'file' ? { kind, relativePath: earlierPaths[0] } : { kind, relativePaths: earlierPaths },
        });
        return {
          name: `${action} re-recorded ${kind} take`,
          removed: action === 'finish newer' ? [] : [draft.id],
          discardedClips: action === 'finish newer' ? earlierPaths : [],
          takeLifecycle: { id: draft.id, earlierPaths },
          seed: [[manifest, json([draft, one])], [backup, json([{ ...draft, note: undefined, title: undefined }])],
            ...earlierPaths.map(path => [`document/${path}`, 'intact-earlier-take']),
            ...currentPaths.map(path => [`document/${path}`, 'newer-take']), [`document/${one.media.relativePath}`, 'unrelated-video']],
          run: async (world, disk) => {
            await world.repo.hydrateLocalStories();
            const active = world.repo.getActiveDraft(draft.readerId, draft.bookshelfId);
            const saved = world.repo.localStoryRepository.getStory(draft.id, testParentViewer);
            if (action === 'discard') {
              if (active) await world.repo.discardDraft(draft.id);
            } else if (action === 'delete switched-back') {
              if (active) {
                await world.repo.discardDraftReplacement(draft.id);
                await world.repo.finishDraft(draft.id);
              }
              if (active || saved) await world.repo.deleteStory(draft.id, { id: draft.readerId, role: 'reader' });
            } else if (action === 'delete finished with previous') {
              if (saved) await world.repo.deleteStory(draft.id, { id: draft.readerId, role: 'reader' });
            } else if (active) await world.repo.finishDraft(draft.id);
            if (action.startsWith('delete ')) {
              disk.clockOffsetMs = 31 * 86400000;
              await world.repo.cleanupExpiredDrafts();
            }
          },
          final: async (world, disk) => {
            await final(world, disk, action === 'finish newer' ? [one.id, draft.id] : [one.id], action === 'finish newer' ? [] : [draft.id]);
            await world.repo.cleanupExpiredDrafts();
            const storyClips = normalize(world.store.listClipPaths()).filter(path => path.startsWith(`stories/${draft.id}-`));
            assert.deepEqual(storyClips.sort(), action === 'finish newer' ? currentPaths : [], 'B: no leaked Story clips or orphans after restart/removal');
            assert.equal(world.store.protectedClipPaths().some(path => path.startsWith(`stories/${draft.id}-`)), false, 'B: no protected earlier take leaks');
            for (const path of earlierPaths) assert.equal(disk.data.has(`document/${path}`), false, 'B: the earlier take is released');
            if (action === 'finish newer') {
              const saved = world.repo.localStoryRepository.getStory(draft.id, testParentViewer);
              assert.ok(saved?.playbackSource, 'the newer take remains playable after save');
              assert.equal(realParse(disk.data.get(manifest)).stories.find(story => story.id === draft.id).previousMedia, undefined);
              assert.equal(world.store.tombstones().includes(draft.id), false, 'clip release never tombstones the live Story');
            } else assert.ok(world.store.tombstones().includes(draft.id));
          },
        };
      })),
      ...['file', 'segments'].flatMap(kind => [false, true].map(replaceExistingMedia => {
        const first = 'stories/local-segments-first.mp4';
        const second = 'stories/local-segments-second.mp4';
        const draft = record('segments', platform, {
          state: 'draft', note: privateNote, durationMs: kind === 'file' ? 4000 : 10000,
          media: kind === 'file' ? { kind, relativePath: first } : { kind, relativePaths: [first, second] },
        });
        const source = 'cache/Camera/next-segment.mov';
        const payload = 'synthetic-next-segment';
        const paths = media => media?.kind === 'file' ? [media.relativePath] : media?.relativePaths ?? [];
        return {
          name: `${replaceExistingMedia ? 'replaceExistingMedia' : 'segment save'} after ${kind}`,
          ...(replaceExistingMedia ? { takeLifecycle: { id: draft.id, earlierPaths: paths(draft.media) } } : {}),
          seed: [[manifest, JSON.stringify({ version: 3, stories: [draft, one] })],
            [`document/${first}`, 'synthetic-first-segment'],
            ...(kind === 'segments' ? [[`document/${second}`, 'synthetic-second-segment']] : []),
            [`document/${one.media.relativePath}`, 'unrelated-video']],
          run: async (world, disk) => {
            await world.repo.hydrateLocalStories();
            // A retry after a kill must finish the same save, never append it twice.
            if (world.repo.useLocalStories().pendingTakeNeedsCheck && world.store.readPendingTake()) await world.repo.retryPendingTake();
            const current = world.repo.getActiveDraft(draft.readerId, draft.bookshelfId);
            if (paths(current?.media).some(path => disk.data.get(`document/${path}`) === payload)) return;
            if (!disk.data.has(source)) disk.op('capture', source, () => disk.data.set(source, payload));
            await world.repo.rememberPendingRecording(draft.id, source, 6000, { replaceExistingMedia });
            await world.repo.retryPendingTake();
          },
          final: async (world, disk) => {
            await final(world, disk, [draft.id, one.id]);
            const current = world.repo.getActiveDraft(draft.readerId, draft.bookshelfId);
            const currentPaths = paths(current.media);
            assert.equal(current.durationMs, (replaceExistingMedia ? 0 : draft.durationMs) + 6000, 'segment duration counted once');
            assert.equal(currentPaths.length, replaceExistingMedia ? 1 : paths(draft.media).length + 1);
            assert.equal(disk.data.get(`document/${currentPaths.at(-1)}`), payload);
            assert.deepEqual(current.previousMedia && normalize(current.previousMedia), replaceExistingMedia ? draft.media : undefined);
            assert.equal(current.previousDurationMs, replaceExistingMedia ? draft.durationMs : undefined);
            assert.equal(current.note, privateNote);
            for (const path of [...currentPaths, ...paths(current.previousMedia)]) assert.ok(disk.data.has(`document/${path}`));
            assert.equal(world.store.readPendingTake(), null);
          },
        };
      })),
      {
        name: 'pending take marker startup import',
        seed: [
          [manifest, json([pendingDraft])],
          ['document/stories/pending-take.json', JSON.stringify(pendingTake)],
          [`cache/Camera/${pendingTake.cacheFileName}`, 'pending-video'],
        ],
        run: world => world.repo.hydrateLocalStories(),
        final: async (world, disk) => {
          await final(world, disk, [pendingDraft.id]);
          const stored = realParse(disk.data.get(manifest)).stories;
          const saved = stored.filter(story => story.id === pendingDraft.id);
          assert.equal(saved.length, 1, 'Startup imports one Story for the pending take');
          assert.equal(saved[0].state, 'draft');
          assert.equal(saved[0].createdAt, oldTakeAt, 'The original take date survives recovery');
          assert.equal(saved[0].media?.kind, 'file');
          assert.match(saved[0].media.relativePath, /^stories\/local-pending-marker-.+\.mp4$/);
          assert.equal(disk.data.get(`document/${saved[0].media.relativePath}`), 'pending-video');
          assert.equal(disk.data.has(`cache/Camera/${pendingTake.cacheFileName}`), false);
          assert.equal(disk.data.has('document/stories/pending-take.json'), false);
          assert.equal(disk.data.has('document/stories/pending-take.json.tmp'), false);
          assert.equal(disk.data.has(`document/${saved[0].media.relativePath}.tmp`), false);
        },
      },
      {
        name: 'pending take already imported cleanup',
        seed: () => [
          [manifest, json([{ ...alreadyImportedDraft, updatedAt: new Date().toISOString() }])],
          [`document/${alreadyImportedPath}`, 'already-imported-video'],
          [`document/${alreadyImportedPath}.tmp`, 'stale-temporary-video'],
          ['document/stories/pending-take.json', JSON.stringify(alreadyImportedTake)],
          ['document/stories/pending-take.json.tmp', JSON.stringify(alreadyImportedTake)],
        ],
        run: world => world.repo.hydrateLocalStories(),
        final: async (world, disk) => {
          await final(world, disk, [alreadyImportedDraft.id]);
          const stored = realParse(disk.data.get(manifest)).stories;
          assert.equal(stored.filter(story => story.id === alreadyImportedDraft.id).length, 1,
            'Startup does not duplicate a take already in the manifest');
          assert.equal(disk.data.get(`document/${alreadyImportedPath}`), 'already-imported-video');
          assert.equal(disk.data.has(`document/${alreadyImportedPath}.tmp`), false);
          assert.equal(disk.data.has('document/stories/pending-take.json'), false);
          assert.equal(disk.data.has('document/stories/pending-take.json.tmp'), false);
        },
      },
    ] : []),
    {
      name: 'start fresh keeping files', seed: seed([one, two], [[backup, json([older, unique])]]),
      run: world => world.core.startFresh(world.store, [one, two]),
      final: async (world, disk) => { await final(world, disk, [one.id, two.id]); assert.equal(world.store.corruptBackupExists(), false); },
    },
    {
      name: 'quarantine manifest', seed: seed([one, two], [[manifest, JSON.stringify({ version: 99, stories: [one, two] })]]),
      run: world => world.core.loadManifest(world.store),
      final: async (world, disk) => { await final(world, disk, []); assert.equal(world.store.corruptBackupExists(), true); },
    },
    {
      name: 'sweep', seed: seed([one, two, unknown]),
      run: async world => { const loaded = await world.core.loadManifest(world.store); await world.core.cleanupManifest(world.store, loaded.records.filter(world.core.validManifestRecord), loaded.records.filter(story => !world.core.validManifestRecord(story)), now); },
      final: async (world, disk) => {
        await final(world, disk, [one.id, two.id]);
        if (platform === 'native') {
          assert.equal(disk.data.has('document/stories/future.mp4'), true);
          // Repair conservatively protects unowned files after an unreadable
          // deletion list. A completed sweep must respect that keep-files decision.
          assert.ok(!disk.data.has(`document/${older.media.relativePath}`) || world.store.protectedClipPaths().includes(older.media.relativePath));
        }
      },
    },
  ];
}

// Each boot has its own repository snapshot, while both tabs share localStorage.
{
  const edited = record('cross-tab-edited', 'web', { note: 'Original note' });
  const untouched = record('cross-tab-untouched', 'web');
  const removed = record('cross-tab-removed', 'web');
  const added = record('cross-tab-added', 'web');
  const unknown = { id: 'future-cross-tab', format: 4 };
  const disk = new Disk('web', [[key, json([edited, untouched, removed])]]);
  const firstTab = boot(disk), secondTab = boot(disk);
  await firstTab.repo.hydrateLocalStories();
  await secondTab.repo.hydrateLocalStories();
  const concurrent = [
    { ...edited, note: 'Note saved in the second tab' },
    { ...untouched, title: 'Title saved in the second tab' },
    added, unknown,
  ];
  // Write after mutate's initial refresh check, immediately before persist.
  const protectedClipPaths = firstTab.store.protectedClipPaths;
  let secondWrite;
  firstTab.store.protectedClipPaths = function () {
    this.protectedClipPaths = protectedClipPaths;
    secondWrite = secondTab.store.writeManifest(json(concurrent));
    return protectedClipPaths.call(this);
  };
  await firstTab.repo.updateStoryTitle(edited, 'Title saved in the first tab', { id: edited.readerId, role: 'reader' });
  assert.ok(secondWrite, 'the second tab writes during the first tab mutation');
  await secondWrite;
  const saved = realParse(disk.data.get(key)).stories;
  const updated = saved.find(story => story.id === edited.id);
  assert.equal(updated.title, 'Title saved in the first tab');
  assert.equal(updated.note, concurrent[0].note, 'a local edit preserves concurrent fields on the same Story');
  for (const story of concurrent.slice(1)) assert.deepEqual(saved.find(current => current.id === story.id), story,
    'unchanged Stories, new Stories and unknown records retain the second tab write');
  assert.equal(saved.some(story => story.id === removed.id), false, 'a stale save cannot resurrect another tab deletion');
}

{
  const shared = 'stories/local-cross-tab-release-shared.mp4';
  const stale = 'stories/local-cross-tab-release-stale.mp4';
  const concurrentPath = 'stories/local-cross-tab-release-concurrent.mp4';
  const draft = record('cross-tab-release', 'web', {
    state: 'draft', media: { kind: 'file', relativePath: 'stories/local-cross-tab-release-current.mp4' },
    previousMedia: { kind: 'segments', relativePaths: [shared, stale] },
  });
  const disk = new Disk('web', [[key, json([draft])]]);
  const firstTab = boot(disk), secondTab = boot(disk);
  // Web normally has sample media; expose clips to observe release decisions.
  const deleted = [];
  const clips = new Set([...firstTab.core.fileReferences([draft]), concurrentPath]);
  firstTab.store.listClipPaths = () => [...clips];
  firstTab.store.resolveClipUri = path => clips.has(path) ? `blob:${path}` : undefined;
  firstTab.store.deleteClip = path => { deleted.push(path); clips.delete(path); };
  const fresh = { ...draft, media: { kind: 'segments', relativePaths: [draft.media.relativePath, concurrentPath] },
    previousMedia: { kind: 'file', relativePath: shared } };
  const readManifest = firstTab.store.readManifest;
  firstTab.store.readManifest = async function () {
    this.readManifest = readManifest;
    await secondTab.store.writeManifest(json([fresh]));
    return readManifest.call(this);
  };
  // The second tab changes the record just as persist reads its removal source.
  await firstTab.core.persistManifest(firstTab.store, [{ ...draft, state: 'finished', previousMedia: undefined }], [], undefined, [draft]);
  assert.deepEqual(deleted, [shared], 'only paths in both the caller snapshot and fresh record can be released');
  assert.ok(firstTab.store.tombstones().includes(shared), 'the shared superseded path is tombstoned');
  for (const path of [stale, concurrentPath, draft.media.relativePath, draft.id]) {
    assert.equal(firstTab.store.tombstones().includes(path), false, 'concurrent, absent and retained media stay outside deletion history');
  }
}
{
  const original = record('cas-version', 'web');
  const disk = new Disk('web', [[key, json([original])]]);
  const firstTab = boot(disk), secondTab = boot(disk);
  assert.equal(firstTab.core.manifestRevision(await firstTab.store.readManifest()), 0, 'legacy manifests start at revision zero');
  await secondTab.store.writeManifest(json([{ ...original, note: 'Concurrent note' }]), 0);
  assert.equal(realParse(disk.data.get(key)).revision, 1);
  await assert.rejects(firstTab.store.writeManifest(json([original]), 0), /Story storage changed/);
  assert.equal(realParse(disk.data.get(key)).stories[0].note, 'Concurrent note', 'a stale CAS never overwrites current data');
  assert.equal(disk.data.has(`${key}.tmp`), false);

  // Simulate another tab committing between stage verification and live CAS.
  const op = disk.op.bind(disk);
  let interleaved = false;
  disk.op = (operation, path, run, extra) => {
    const result = op(operation, path, run, extra);
    if (!interleaved && operation === 'get' && path === `${key}.tmp` && disk.data.has(path)) {
      interleaved = true;
      disk.data.set(key, JSON.stringify({ version: 3, revision: 2, stories: [{ ...original, note: 'During staging' }] }));
    }
    return result;
  };
  await assert.rejects(firstTab.store.writeManifest(json([original]), 1), /Story storage changed/);
  assert.equal(interleaved, true);
  assert.equal(realParse(disk.data.get(key)).stories[0].note, 'During staging');
  assert.equal(disk.data.has(`${key}.tmp`), false, 'a rejected CAS cannot leave a stale recovery stage');
}

{
  const original = record('cas-media', 'web', { media: { kind: 'file', relativePath: 'stories/local-cas-media-old.mp4' } });
  const concurrent = { ...original, media: { kind: 'file', relativePath: 'stories/local-cas-media-concurrent.mp4' }, note: 'Other tab note' };
  const replacement = { ...original, media: { kind: 'file', relativePath: 'stories/local-cas-media-replacement.mp4' } };
  const added = record('cas-added', 'web');
  const disk = new Disk('web', [[key, json([original])]]);
  const firstTab = boot(disk), secondTab = boot(disk);
  const clips = new Set([original, concurrent, replacement].map(story => story.media.relativePath));
  const deleted = [];
  for (const tab of [firstTab, secondTab]) {
    tab.store.listClipPaths = () => [...clips];
    tab.store.resolveClipUri = path => clips.has(path) ? `blob:${path}` : undefined;
    tab.store.deleteClip = path => { deleted.push(path); clips.delete(path); };
  }
  const write = firstTab.store.writeManifest;
  let writes = 0;
  firstTab.store.writeManifest = async function (value, expectedRevision) {
    if (++writes === 1) await secondTab.core.persistManifest(secondTab.store, [concurrent, added], [], undefined, [original]);
    return write.call(this, value, expectedRevision);
  };
  const committed = await firstTab.core.persistManifest(firstTab.store, [replacement], [], undefined, [original]);
  assert.ok(writes >= 2, 'a CAS conflict retries against a freshly read manifest');
  const saved = realParse(disk.data.get(key));
  assert.equal(saved.stories.find(story => story.id === original.id).note, concurrent.note);
  assert.equal(saved.stories.find(story => story.id === original.id).media.relativePath, replacement.media.relativePath);
  assert.ok(committed.some(story => story.id === added.id), 'the caller receives the rebased records');
  assert.deepEqual(deleted.sort(), [original.media.relativePath, concurrent.media.relativePath].sort(),
    'both superseded takes are journaled and released instead of orphaned');
  assert.deepEqual([...clips], [replacement.media.relativePath]);
}

for (const duringWrite of [false, true]) {
  const old = new Date(now - 30 * 86400000).toISOString();
  const expired = record('cas-cleanup', 'web', { state: 'draft', createdAt: old, updatedAt: old });
  const current = { ...expired, updatedAt: new Date(now).toISOString(), note: 'Keep working in another tab' };
  const added = record('cas-cleanup-added', 'web');
  const unknown = { id: 'future-cleanup', format: 9 };
  const disk = new Disk('web', [[key, json(duringWrite ? [expired] : [current, added, unknown])]]);
  const firstTab = boot(disk), secondTab = boot(disk);
  if (duringWrite) {
    const append = firstTab.store.appendTombstones;
    firstTab.store.appendTombstones = async function (values, snapshot) {
      this.appendTombstones = append;
      await secondTab.store.writeManifest(json([current, added, unknown]));
      return append.call(this, values, snapshot);
    };
  }
  const removals = [];
  const kept = await firstTab.core.cleanupManifest(firstTab.store, [expired], [], now, false, record => removals.push(record.id));
  assert.ok(kept.some(story => story.id === current.id), 'cleanup re-evaluates expiry from current records');
  assert.deepEqual(realParse(disk.data.get(key)).stories, [current, added, unknown], 'cleanup preserves fresh and unknown records');
  assert.equal(firstTab.store.tombstones().includes(expired.id), false, 'a conflicted expiry must not tombstone a live draft');
  assert.deepEqual(removals, []);
}
console.info('Web cross-tab tests passed: version CAS, staging conflicts, media replacement rebase, and fresh cleanup.');

let crashCount = 0;
for (const platform of ['native', 'web']) {
  for (const flow of scenarios(platform).filter(flow => !process.env.STORAGE_CRASH_FILTER || flow.name.includes(process.env.STORAGE_CRASH_FILTER))) {
    const seed = () => typeof flow.seed === 'function' ? flow.seed() : flow.seed;
    const complete = new Disk(platform, seed(), flow.removed, flow.discardedClips, flow.takeLifecycle);
    const initial = boot(complete);
    await flow.run(initial, complete);
    const operations = complete.count;
    complete.assertSafe(`${platform} ${flow.name}: complete`);
    await flow.final(initial, complete);
    complete.assertBackupsNoteFree(`${platform} ${flow.name}: complete`);
    const markerCommitCount = flow.markerCommitCount?.(complete) ?? 0;
    for (let nth = 1; nth <= operations; nth++) {
      const disk = new Disk(platform, seed(), flow.removed, flow.discardedClips, flow.takeLifecycle);
      const world = boot(disk);
      disk.killAt = nth;
      try { await flow.run(world, disk); } catch (error) { assert.ok(disk.dead, `${platform} ${flow.name}, kill ${nth}: unexpected error ${error?.stack ?? error}`); }
      const label = `${platform} ${flow.name}, kill ${nth}/${operations}`;
      assert.ok(disk.dead, `${label}: kill reached`);
      assert.equal(disk.count, nth, `${label}: no IO after kill`);
      disk.assertSafe(label);
      if (nth === markerCommitCount) flow.assertMarkerOnlyCrash?.(disk);
      disk.resume();
      const fresh = boot(disk);
      await assert.doesNotReject(fresh.repo.hydrateLocalStories(), `${label}: startup must not throw`);
      assert.equal(fresh.repo.useLocalStories().loadError, false, `${label}: startup must stay usable`);
      disk.assertSafe(`${label}: reload`);
      if (flow.afterCrash) await flow.afterCrash(fresh, disk);
      try {
        // Interrupted protection writes are deliberately flagged on startup.
        // Exercise the application's Repair action before retrying deletion or
        // restore; those actions correctly stay blocked while lists are unreadable.
        if (fresh.repo.useLocalStories().needsCheck) {
          await fresh.repo.repairProtection();
          assert.equal(fresh.repo.useLocalStories().needsCheck, false, `${label}: Repair completed`);
        }
        await flow.run(fresh, disk);
        await flow.final(fresh, disk);
      } catch (error) { throw new Error(`${label}: retry/final; keys: ${[...disk.data.keys()].join(', ')}`, { cause: error }); }
      disk.assertSafe(`${label}: retry`);
      disk.assertBackupsNoteFree(`${label}: retry`);
      assert.ok(![...world.logs, ...fresh.logs].some(log => log.includes(privateNote)), 'Private notes must not be logged');
      crashCount++;
    }
    console.info(`Crash storage: ${platform}, ${flow.name}: ${operations} kill points passed`);
  }
  // Persistent unreadable inputs must be flagged or quarantined, including
  // corrupt JSON with a valid temporary manifest and invalid marker envelopes.
  for (const name of ['manifest', 'manifest-temp', 'protection', 'tombstones', 'backup', 'notice', 'sweep', 'camera', 'pending']) {
    if (['camera', 'pending'].includes(name) && platform !== 'native') continue;
    const manifest = platform === 'native' ? 'document/stories/manifest.json' : key;
    const path = name === 'manifest' ? manifest : name === 'manifest-temp' ? manifest + '.tmp' : platform === 'native' ? `document/stories/${{
      protection: 'protected-clips.json', tombstones: 'tombstones.json', backup: 'manifest.corrupt-123.json', notice: 'notice-dismissed.json', sweep: 'sweep-disabled.json', camera: 'camera-cache-needs-check.json', pending: 'pending-take.json',
    }[name]}` : `${key}.${{ protection: 'protected-clips', tombstones: 'tombstones', backup: 'corrupt-123', notice: 'notice-dismissed', sweep: 'sweep-disabled' }[name]}`;
    const story = record('one', platform);
    const disk = new Disk(platform, [[manifest, json([story])], [path, ['manifest', 'manifest-temp', 'backup'].includes(name) ? json([story]) : '[]'],
      ...(platform === 'native' ? [[`document/${story.media.relativePath}`, 'video']] : [])]);
    disk.faults.add(path);
    const world = boot(disk);
    await assert.doesNotReject(world.repo.hydrateLocalStories());
    assert.equal(world.repo.useLocalStories().loadError, false, `${platform}: unreadable ${name}`);
    if (['manifest', 'protection', 'tombstones'].includes(name)) assert.equal(world.repo.useLocalStories().needsCheck, true);
    if (['camera', 'pending'].includes(name)) assert.equal(world.repo.useLocalStories().pendingTakeNeedsCheck, true);
    if (name === 'backup') {
      const retained = [...disk.data].find(([stored]) => stored === path || stored.startsWith(path + '.bad-'));
      assert.ok(retained);
      assert.equal(retained[1], json([story]), `${platform}: unreadable backup bytes are retained verbatim`);
      assert.equal([...disk.data.values()].some(text => text.includes('parse-failed')), false);
    }
  }
  if (platform === 'native') {
    const manifest = 'document/stories/manifest.json';
    const stage = manifest + '.tmp';
    const one = record('one', platform), unique = record('unreadable', platform, { note: 'Retain the unreadable stage note' });
    const disk = new Disk(platform, [[manifest, json([one])], [stage, json([unique])],
      [`document/${one.media.relativePath}`, 'one-video'], [`document/${unique.media.relativePath}`, 'unique-video']]);
    disk.faults.add(stage);
    const world = boot(disk);
    await assert.doesNotReject(world.repo.hydrateLocalStories());
    assert.equal(world.repo.useLocalStories().loadError, false);
    disk.assertSafe('Native unreadable manifest stage preserves its unique Story and media');
    assert.equal(world.store.corruptBackupExists(true), true);
    assert.equal(world.store.sweepDisabled(), true);
    const pending = new Disk(platform, [[manifest, json([one])],
      ['document/stories/pending-take.json.bad-17', '{broken'],
      ['document/stories/pending-take.json.bad-recovery-local-test', '{broken'],
      [`document/${one.media.relativePath}`, 'one-video']]);
    const pendingWorld = boot(pending);
    await assert.doesNotReject(pendingWorld.repo.hydrateLocalStories());
    assert.equal(pendingWorld.repo.useLocalStories().pendingTakeNeedsCheck, true);
    assert.equal(pending.data.get('document/stories/pending-take.json.bad-17'), '{broken');
    assert.equal(pending.data.get('document/stories/pending-take.json.bad-recovery-local-test'), '{broken');
    assert.equal([...pending.data.values()].some(text => text.includes('parse-failed')), false);
  }
  const manifest = platform === 'native' ? 'document/stories/manifest.json' : key;
  const story = record('one', platform);
  const seed = [[manifest, json([story])], ...(platform === 'native' ? [[`document/${story.media.relativePath}`, 'video']] : [])];
  const disk = new Disk(platform, seed);
  const world = boot(disk);
  // A same-length, parseable but incorrect read-back must fail before promotion.
  disk.rewrite.set(manifest + '.tmp', json([]));
  await assert.rejects(world.store.writeManifest(json([story, record('two', platform)])));
  assert.equal(disk.data.get(manifest), json([story]));
  disk.assertSafe(`${platform}: invalid read-back`);
  await assert.rejects(world.store.writeManifest('{broken'));
  assert.equal(disk.data.get(manifest), json([story]));
  // A parseable but incorrect migration stage cannot replace the old backup.
  const backup = platform === 'native' ? 'document/stories/manifest.corrupt-123.json' : `${key}.corrupt-123`;
  const legacy = json([{ ...story, note: privateNote }]);
  const migration = new Disk(platform, [...seed, [backup, legacy]]);
  const migrating = boot(migration);
  migration.rewrite.set(backup + '.tmp', json([]));
  await migrating.store.migrateBackups();
  assert.equal(migration.data.get(backup), legacy);
  migration.assertSafe(`${platform}: invalid migration read-back`);
  migration.rewrite.clear();
  await migrating.repo.hydrateLocalStories();
  assert.equal(migrating.repo.useLocalStories().loadError, false);
  migration.assertSafe(`${platform}: retried migration read-back`);
  migration.assertBackupsNoteFree(`${platform}: retried migration read-back`);
  for (const invalid of [null, {}, 1, 'unexpected']) {
    const marker = platform === 'native' ? 'document/stories/backups-resolved.json' : `${key}.backups-resolved`;
    const badMarkers = new Disk(platform, [...seed, [marker, JSON.stringify(invalid)]]);
    const fresh = boot(badMarkers);
    await assert.doesNotReject(fresh.repo.hydrateLocalStories());
    assert.equal(fresh.repo.useLocalStories().loadError, false);
  }
  // Verify that the oracle detects the unsafe truncate/delete patterns itself.
  const unsafe = new Disk(platform, seed);
  unsafe.unlink(manifest);
  assert.ok(unsafe.violations.some(message => message.startsWith('I1:')));
  assert.ok(unsafe.violations.some(message => message.startsWith('I2:')));
}
console.info(`Storage crash tests passed: ${crashCount} kills, native + web; startup, I1/I2/I3, take lifecycle A/B, tombstone-first release, retries and unrelated Stories checked`);
