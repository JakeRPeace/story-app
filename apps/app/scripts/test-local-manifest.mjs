import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const withoutChecksums = records => records.map(({ mediaChecksums, ...record }) => record);
const directory = await mkdtemp(join(tmpdir(), 'local-manifest-'));
const testParentViewer = { id: 'person-parent', role: 'parent' };
try {
  for (const name of ['media-sha256', 'story-backup-exclusion', 'sweep-policy', 'draft-expiry-notice', 'story-summary', 'local-manifest-core', 'local-store', 'local-store.web', 'local-story-repository']) {
    const source = await readFile(new URL(`../src/data/${name}.ts`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    await writeFile(join(directory, `${name}.mjs`), outputText
      .replaceAll("'./media-sha256'", "'./media-sha256.mjs'")
      .replaceAll("'./story-backup-exclusion'", "'./story-backup-exclusion.mjs'")
      .replaceAll("'expo'", "'./expo.mjs'")
      .replaceAll("'./sweep-policy'", "'./sweep-policy.mjs'")
      .replaceAll("'./draft-expiry-notice'", "'./draft-expiry-notice.mjs'")
      .replaceAll("'./story-summary'", "'./story-summary.mjs'")
      .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'")
      .replaceAll("'./local-store'", "'./local-store.mjs'")
      .replaceAll("'@react-native-async-storage/async-storage'", "'./async-storage.mjs'")
      .replaceAll("'@/fixtures/family'", "'./family.mjs'")
      .replace(/'(react|@\/fixtures\/sample-media|\.\/story-repository)'/g, "'./fixtures.mjs'")
      .replaceAll("'expo-file-system'", "'./filesystem.mjs'"));
  }
  const familySource = await readFile(new URL('../src/fixtures/family.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'family.mjs'), ts.transpileModule(familySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText + `
// Storage fixtures also have explicit contextual authorization.
bookshelves.push({ id: 'bookshelf-test', childId: 'child-bitsy', ownerId: 'person-parent' });
readerRelationships.push({ personId: 'reader-test', bookshelfId: 'bookshelf-test', status: 'active' });
`);
  await writeFile(join(directory, 'fixtures.mjs'), `
export const useSyncExternalStore = (_, get) => get();
export const sampleClipByKey = { 'sample-recording': 1 };
export const PERSONAL_STORY_FALLBACK_TITLE = 'Story', READER_FALLBACK_NAME = 'Reader';
export const canEditStoryTitle = (story, viewer) => Boolean(story && viewer && viewer.role === 'reader' && viewer.id && story.readerId === viewer.id);
export const canEditStoryDetails = canEditStoryTitle;
export const isStoryVisibleToViewer = (readerId, viewer) => viewer.role === 'parent' || (viewer.role === 'reader' && readerId === viewer.id);
export const fixtureStoryRepository = { listStories: () => [], getStory: () => undefined };
`);
  await writeFile(join(directory, 'async-storage.mjs'), `
export const values = new Map();
export default {
  async getItem(key) { return values.get(key) ?? null; },
  async setItem(key, value) { values.set(key, value); },
  async removeItem(key) { values.delete(key); },
};
`);
  await writeFile(join(directory, 'expo.mjs'), 'export const requireOptionalNativeModule = () => null;');
  globalThis.__DEV__ = false;
  // Exercise the native store with iOS-style overwrite and interrupted moves.
  await writeFile(join(directory, 'filesystem.mjs'), `
export const files = new Map();
export const events = [];
export const moveFaults = {};
export const deleteFaults = new Set();
export const readFaults = new Set();
export const modificationTimes = new Map();
export const lastModifiedTimes = new Map();
export let wrongSize = false;
export function reset(bad) { files.clear(); events.length = 0; readFaults.clear(); deleteFaults.clear(); modificationTimes.clear(); lastModifiedTimes.clear(); wrongSize = bad; for (const key of Object.keys(moveFaults)) delete moveFaults[key]; }
export const Paths = { document: 'document', cache: { uri: 'cache' } };
export const FileMode = { ReadOnly: 'r' };
export class File {
  constructor(...parts) { this.uri = parts.map(part => part.uri ?? part).join('/'); }
  get name() { return this.uri.split('/').at(-1); }
  get exists() { return files.has(this.uri); }
  get size() { events.push('size:' + this.name); return Buffer.byteLength(files.get(this.uri) ?? ''); }
  get modificationTime() { return modificationTimes.has(this.uri) ? modificationTimes.get(this.uri) : 1770000000000; }
  get lastModified() { return lastModifiedTimes.has(this.uri) ? lastModifiedTimes.get(this.uri) : this.modificationTime; }
  textSync() { events.push('read:' + this.name); if (readFaults.has(this.uri)) throw new Error('File unreadable'); if (!this.exists) throw new Error('File missing'); return files.get(this.uri); }
  open() { let offset = 0; return { readBytes: length => { const bytes = Buffer.from(this.textSync()); const part = bytes.subarray(offset, offset + length); offset += part.length; return part; }, close() {} }; }
  async text() { return this.textSync(); }
  write(text) { if (moveFaults.manifestWrite && this.name === 'manifest.json.tmp') throw new Error('Manifest write failed'); if (moveFaults.pendingWrite && this.name === 'pending-take.json.tmp') throw new Error('Pending write failed'); if (moveFaults.recoveryWrite && this.name.startsWith('pending-take.json.bad-recovery-')) throw new Error('Recovery write failed'); if (moveFaults.tombstoneWrite && this.name === 'tombstones.json.tmp') throw new Error('Tombstone write failed'); if (moveFaults.removalMarkerWrite && this.name === 'story-removals.json.tmp') throw new Error('Story removal marker write failed'); if (moveFaults.cameraDismissalWrite && this.name === 'camera-cache-dismissed.json.tmp') throw new Error('Dismissal write failed'); files.set(this.uri, wrongSize && this.name.startsWith('manifest.corrupt-') ? 'x' : text); events.push('write:' + this.name); }
  writeSync(text) { this.write(text); }
  delete() { events.push('delete:' + this.name); if (deleteFaults.has(this.name)) throw new Error('Synthetic delete interrupted'); files.delete(this.uri); }
  async copy(target, options = {}) {
    events.push('copy:' + this.name);
    if (moveFaults.clipCopy) throw new Error('Clip copy interrupted');
    if (target.exists && !options.overwrite) throw new Error('Destination exists');
    if (!this.exists) throw new Error('Source missing');
    files.set(target.uri, moveFaults.destinationText ?? files.get(this.uri));
  }
  async move(target, options = {}) {
    events.push('move:' + this.name);
    if (target.exists) {
      if (!options.overwrite) throw new Error('Destination exists');
      target.delete();
    }
    if (moveFaults.interrupted) throw new Error('Move interrupted');
    if (moveFaults.clipPromotion && target.name.endsWith('.mp4')) {
      delete moveFaults.clipPromotion;
      throw new Error('Clip move interrupted');
    }
    files.set(target.uri, moveFaults.destinationText ?? files.get(this.uri));
    if (!moveFaults.leaveSource) files.delete(this.uri);
    this.uri = target.uri;
  }
}
export class Directory {
  constructor(parent, name) { this.uri = (parent.uri ?? parent) + (name ? '/' + name : ''); }
  get exists() { return true; }
  create() {}
  list() {
    const prefix = this.uri + '/';
    const names = [...new Set([...files.keys()].filter(path => path.startsWith(prefix)).map(path => path.slice(prefix.length).split('/')[0]))];
    return names.map(name => [...files.keys()].some(path => path.startsWith(prefix + name + '/')) ? new Directory(this, name) : new File(prefix + name));
  }
}
`);
  const { MANIFEST_VERSION, backupWithoutStoryContent, fileReferences, loadManifest, cleanupManifest, persistManifest, restoreFromNewestBackup, startFresh, validManifestRecord, validPendingTake, sanitizeStoryTitle, NeedsCheckError, PROTECTION_CHECK_MESSAGE } = await import(pathToFileURL(join(directory, 'local-manifest-core.mjs')));
  const { localStore: store } = await import(pathToFileURL(join(directory, 'local-store.mjs')));
  const repo = await import(pathToFileURL(join(directory, 'local-story-repository.mjs')));
  const { values: reminderValues } = await import(pathToFileURL(join(directory, 'async-storage.mjs')));
  const { files, events, moveFaults, deleteFaults, readFaults, modificationTimes, lastModifiedTimes, reset, Paths } = await import(pathToFileURL(join(directory, 'filesystem.mjs')));
  const manifest = 'document/stories/manifest.json';
  const protection = 'document/stories/protected-clips.json';
  const tombstones = 'document/stories/tombstones.json';
  const removalMarkers = 'document/stories/story-removals.json';
  const seed = (json, bad = false) => {
    reset(bad);
    if (json !== null) files.set(manifest, json);
    files.set('document/stories/one.mp4', 'clip');
    files.set('document/stories/two.mp4', 'clip');
  };
  seed('{broken');
  const recovered = await loadManifest(store);
  assert.equal(recovered.recoveryNotice, true);
  assert.deepEqual(recovered.records, []);
  assert.equal(store.corruptBackupExists(), true);
  const backup = [...files.keys()].find(path => path.includes('manifest.corrupt-'));
  const parseFailedMarker = JSON.parse(files.get(backup));
  assert.deepEqual({ quarantined: parseFailedMarker.quarantined, reason: parseFailedMarker.reason }, { quarantined: true, reason: 'parse-failed' });
  assert.equal(files.get(backup).includes('{broken'), false);
  assert.match(backup, /manifest\.corrupt-.*\.json\.bad-/);
  const verified = events.indexOf('read:' + backup.split('/').at(-1));
  assert.ok(verified >= 0 && verified < events.indexOf('delete:manifest.json'));
  assert.deepEqual(JSON.parse(files.get(manifest)), { version: MANIFEST_VERSION, stories: [] });
  const backupsBefore = await store.listCorruptBackups();
  assert.equal((await loadManifest(store)).recoveryNotice, true);
  const quarantinedBackups = await store.listCorruptBackups();
  assert.deepEqual(quarantinedBackups.map(backup => backup.json), backupsBefore.map(backup => backup.json));
  assert.equal(quarantinedBackups[0].name, backupsBefore[0].name); // A parse-failure marker is left out of migration.
  await cleanupManifest(store, [], [], Date.now());
  assert.equal(events.some(event => /delete:.*mp4/.test(event)), false);
  const record = { id: 'local-test', state: 'finished', media: null };
  await persistManifest(store, [record]);
  assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), withoutChecksums([record]));
  await store.dismissRecoveryNotice(await store.recoveryIncident());
  assert.equal((await loadManifest(store)).recoveryNotice, false);
  // A different backup is a new incident even after dismissal.
  files.set('document/stories/manifest.corrupt-9999999999999.json', 'older');
  assert.equal((await loadManifest(store)).recoveryNotice, true);

  await persistManifest(store, [{ media: { relativePath: 'stories/one.mp4' }, note: 'stories/two.mp4' }]);
  assert.equal(await store.manifestReferences('stories/one.mp4'), true);
  assert.equal(await store.manifestReferences('stories/one'), false);
  assert.equal(await store.manifestReferences('stories/two.mp4'), false);

  seed(null);
  assert.equal((await loadManifest(store)).recoveryNotice, true);
  assert.equal(store.sweepDisabled(), true);
  await cleanupManifest(store, [], [], Date.now());
  await loadManifest(store);
  assert.equal(store.sweepDisabled(), true);
  assert.equal(events.some(event => /delete:.*mp4/.test(event)), false);
  await store.dismissRecoveryNotice(await store.recoveryIncident());
  assert.equal((await loadManifest(store)).recoveryNotice, false);

  seed('{broken', true);
  assert.equal((await loadManifest(store)).needsCheck, true); // Startup flags a failed quarantine and keeps the original.
  assert.equal(files.get(manifest), '{broken');
  assert.equal(events.includes('delete:manifest.json'), false);
  assert.equal(events.includes('write:manifest.json.tmp'), false);
  assert.equal(events.some(event => /delete:.*mp4/.test(event)), false);
  const now = Date.now();
  const valid = {
    id: 'local-test', readerId: 'reader-test', bookshelfId: 'bookshelf-test', state: 'finished',
    createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
    media: { kind: 'file', relativePath: 'stories/local-test-take.mp4' },
  };
  const segmented = {
    ...valid,
    media: { kind: 'segments', relativePaths: ['stories/local-test-first.mp4', 'stories/local-test-second.mp4'] },
  };
  assert.equal(validManifestRecord(segmented), true);
  assert.equal(validManifestRecord({ ...segmented, media: { kind: 'segments', relativePaths: [] } }), false);
  assert.equal(validManifestRecord({ ...segmented, media: { kind: 'segments', relativePaths: ['stories/local-other-take.mp4'] } }), false);
  assert.deepEqual([...fileReferences([segmented])], segmented.media.relativePaths);
  assert.equal(sanitizeStoryTitle('QA Sample\tTitle'), 'QA Sample Title');
  assert.equal(sanitizeStoryTitle('QA Sample\nTitle'), 'QA Sample Title');
  const fresh = (clips = [], backups = [], json = JSON.stringify({ version: 1, stories: [] })) => {
    reset(false);
    if (json !== null) files.set(manifest, json);
    for (const path of clips) files.set('document/' + path, 'clip');
    for (const [name, records] of backups) files.set('document/stories/' + name, records);
    return { ...store };
  };
  const clean = async (mock, sweep = true, cleanupAt = now) => {
    const { records } = await loadManifest(mock);
    return cleanupManifest(mock, records.filter(validManifestRecord), records.filter(record => !validManifestRecord(record)), cleanupAt, sweep);
  };
  {
    const id = 'local-expired-reminder-cleanup';
    const expired = { ...valid, id, state: 'draft', media: null,
      createdAt: new Date(now - 15 * 86400000).toISOString(),
      updatedAt: new Date(now - 20 * 60 * 1000).toISOString() };
    const key = `familystory.draft-reminder-dismissed.${id}`;
    reminderValues.set(key, 'dismissed');
    fresh([], [], JSON.stringify({ version: 2, stories: [expired] }));
    await repo.retryLoad();
    assert.equal(reminderValues.has(key), false, 'expiring a draft also clears its dismissal key');
    assert.ok(store.tombstones().includes(id));
  }
  {
    const id = 'local-discarded-reminder-cleanup';
    const draft = { ...valid, id, state: 'draft', media: null };
    const key = `familystory.draft-reminder-dismissed.${id}`;
    reminderValues.set(key, 'dismissed');
    fresh([], [], JSON.stringify({ version: 2, stories: [draft] }));
    await repo.retryLoad();
    await repo.discardDraft(id);
    assert.equal(reminderValues.has(key), false, 'discarding a draft also clears its dismissal key');
  }
  const backupPath = 'document/stories/manifest.corrupt-123.json';
  const backupName = backupPath.split('/').at(-1);
  const backupJson = records => JSON.stringify({ version: 99, stories: records });
  {
    const oldDate = new Date(now - 30 * 86400000).toISOString();
    const recentDate = new Date(now - 5 * 60 * 1000).toISOString();
    const pastGuardDate = new Date(now - 11 * 60 * 1000).toISOString();
    const exactExpiryDate = new Date(now - 14 * 86400000).toISOString();
    const recentMediaDraft = { ...valid, id: 'local-recent-old-media-draft', state: 'draft', createdAt: oldDate, updatedAt: recentDate,
      media: { kind: 'file', relativePath: 'stories/local-recent-old-media-draft-take.mp4' } };
    const expiredMediaDraft = { ...valid, id: 'local-expired-media-draft', state: 'draft', createdAt: oldDate, updatedAt: pastGuardDate,
      media: { kind: 'file', relativePath: 'stories/local-expired-media-draft-take.mp4' } };
    const exactExpiryDraft = { ...valid, id: 'local-exact-expiry-draft', state: 'draft', createdAt: exactExpiryDate, updatedAt: pastGuardDate,
      media: { kind: 'file', relativePath: 'stories/local-exact-expiry-draft-take.mp4' } };
    assert.equal(validManifestRecord(expiredMediaDraft), true);
    const mock = fresh([recentMediaDraft.media.relativePath, expiredMediaDraft.media.relativePath, exactExpiryDraft.media.relativePath], [],
      JSON.stringify({ version: 2, stories: [recentMediaDraft, expiredMediaDraft, exactExpiryDraft] }));
    const kept = await clean(mock);
    assert.deepEqual(kept.map(record => record.id), [recentMediaDraft.id]);
    assert.ok(files.has(`document/${recentMediaDraft.media.relativePath}`), 'An old draft updated within ten minutes is kept');
    assert.equal(files.has(`document/${expiredMediaDraft.media.relativePath}`), false, 'An old draft beyond the guard expires');
    assert.equal(files.has(`document/${exactExpiryDraft.media.relativePath}`), false, 'A draft expires at the exact 14-day boundary');
    assert.ok(mock.tombstones().includes(expiredMediaDraft.id));
    assert.ok(mock.tombstones().includes(expiredMediaDraft.media.relativePath));
    assert.ok(mock.tombstones().includes(exactExpiryDraft.id));
    assert.ok(mock.tombstones().includes(exactExpiryDraft.media.relativePath));
    assert.equal(mock.tombstones().includes(recentMediaDraft.id), false);
    assert.equal(mock.tombstones().includes(recentMediaDraft.media.relativePath), false);
  }
  {
    const recentEmptyDraft = { ...valid, id: 'local-recent-empty-draft', state: 'draft',
      createdAt: new Date(now - 86400000).toISOString(), updatedAt: new Date(now - 5 * 60 * 1000).toISOString(), media: null };
    const abandonedEmptyDraft = { ...recentEmptyDraft, id: 'local-abandoned-empty-draft',
      readerId: 'reader-abandoned-empty',
      updatedAt: new Date(now - 11 * 60 * 1000).toISOString() };
    const expiredEmptyDraft = { ...abandonedEmptyDraft, id: 'local-expired-empty-draft',
      readerId: 'reader-expired-empty',
      createdAt: new Date(now - 14 * 86400000).toISOString() };
    const restoredEmptyDraft = { ...abandonedEmptyDraft, id: 'local-restored-empty-draft', recovered: true,
      restoredAt: new Date(now - 86400000).toISOString() };
    const restoredAtOnlyDraft = { ...expiredEmptyDraft, id: 'local-restored-at-only-draft',
      restoredAt: new Date(now - 30 * 86400000).toISOString() };
    const mock = fresh([], [], JSON.stringify({ version: 2, stories: [recentEmptyDraft, abandonedEmptyDraft,
      restoredEmptyDraft, restoredAtOnlyDraft, expiredEmptyDraft] }));
    const kept = await clean(mock);
    assert.deepEqual(kept.map(record => record.id), [recentEmptyDraft.id, abandonedEmptyDraft.id,
      restoredEmptyDraft.id, restoredAtOnlyDraft.id]);
    assert.ok(!mock.tombstones().includes(abandonedEmptyDraft.id), 'empty drafts remain until their 14-day expiry');
    assert.ok(mock.tombstones().includes(expiredEmptyDraft.id), 'empty drafts expire at 14 days');
    assert.ok(!mock.tombstones().includes(recentEmptyDraft.id), 'an empty draft inside the 10-minute guard is protected');
    assert.ok(!mock.tombstones().includes(restoredEmptyDraft.id), 'recovered drafts never expire');
    assert.ok(!mock.tombstones().includes(restoredAtOnlyDraft.id), 'restoredAt drafts never expire without the recovered flag');
    assert.ok(events.indexOf('write:tombstones.json.tmp') < events.indexOf('write:manifest.json.tmp'),
      'removal tombstones are durable before the manifest save');
  }
  {
    const newer = { ...valid, id: 'local-newer-media-draft', state: 'draft', createdAt: new Date(now - 86400000).toISOString(),
      updatedAt: new Date(now - 12 * 60 * 1000).toISOString(), media: { kind: 'file', relativePath: 'stories/local-newer-media-draft-take.mp4' } };
    const older = { ...newer, id: 'local-older-media-draft', updatedAt: new Date(now - 20 * 60 * 1000).toISOString(),
      media: { kind: 'file', relativePath: 'stories/local-older-media-draft-take.mp4' } };
    const mock = fresh([newer.media.relativePath, older.media.relativePath], [], JSON.stringify({ version: 2, stories: [older, newer] }));
    const kept = await clean(mock);
    assert.deepEqual(kept.map(record => record.id), [newer.id]);
    assert.ok(files.has(`document/${newer.media.relativePath}`));
    assert.equal(files.has(`document/${older.media.relativePath}`), false);
    assert.ok(mock.tombstones().includes(older.id));
    assert.ok(mock.tombstones().includes(older.media.relativePath));
  }
  {
    const missingDraft = { ...valid, id: 'local-missing-file-draft', state: 'draft', readerId: 'reader-missing',
      createdAt: new Date(now - 86400000).toISOString(), updatedAt: new Date(now - 11 * 60 * 1000).toISOString(),
      media: { kind: 'file', relativePath: 'stories/local-missing-file-draft-take.mp4' } };
    const recentMissingDraft = { ...missingDraft, id: 'local-recent-missing-file-draft', readerId: 'reader-recent-missing',
      createdAt: new Date(now - 30 * 86400000).toISOString(), updatedAt: new Date(now - 5 * 60 * 1000).toISOString(),
      media: { kind: 'file', relativePath: 'stories/local-recent-missing-file-draft-take.mp4' } };
    const restoredMissingDraft = { ...missingDraft, id: 'local-restored-missing-file-draft', readerId: 'reader-restored',
      recovered: true, restoredAt: new Date(now - 86400000).toISOString(),
      media: { kind: 'file', relativePath: 'stories/local-restored-missing-file-draft-take.mp4' } };
    const finishedMissingStory = { ...missingDraft, id: 'local-finished-missing-file-story', readerId: 'reader-finished',
      state: 'finished', media: { kind: 'file', relativePath: 'stories/local-finished-missing-file-story-take.mp4' } };
    const mock = fresh([], [], JSON.stringify({ version: 2, stories: [missingDraft, recentMissingDraft, restoredMissingDraft, finishedMissingStory] }));
    const kept = await clean(mock);
    assert.deepEqual(kept.map(record => record.id), [recentMissingDraft.id, restoredMissingDraft.id]);
    assert.equal(mock.tombstones().includes(recentMissingDraft.id), false);
    assert.equal(mock.tombstones().includes(restoredMissingDraft.id), false, 'missing media never drops a restored draft');
    assert.equal(kept.some(record => record.id === finishedMissingStory.id), false,
      'finished Stories with missing media are dropped');
  }
  for (const state of ['draft', 'finished']) {
    const existingPart = 'stories/local-missing-segment-draft-a1.mp4';
    const missingPart = 'stories/local-missing-segment-draft-a2.mp4';
    const unaccounted = 'stories/local-unaccounted-during-segment-cleanup.mp4';
    const segmentedDraft = { ...valid, id: 'local-missing-segment-draft', state, readerId: 'reader-segments',
      createdAt: new Date(now - 86400000).toISOString(), updatedAt: new Date(now - 11 * 60 * 1000).toISOString(),
      media: { kind: 'segments', relativePaths: [existingPart, missingPart] } };
    const mock = fresh([existingPart, unaccounted], [], JSON.stringify({ version: 2, stories: [segmentedDraft] }));
    await mock.disableSweep('keep-unaccounted');
    const kept = await clean(mock);
    assert.equal(kept.length, 1, `a partial segmented ${state} is kept`);
    assert.equal(kept[0].state, state);
    assert.deepEqual(kept[0].media, { kind: 'segments', relativePaths: [existingPart] });
    assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), withoutChecksums(JSON.parse(JSON.stringify(kept))));
    assert.equal(mock.tombstones().includes(segmentedDraft.id), false);
    assert.equal(mock.tombstones().includes(existingPart), false);
    assert.equal(files.has(`document/${existingPart}`), true, 'surviving segments are never deleted');
    assert.equal(files.has(`document/${unaccounted}`), true, 'unaccounted media is preserved while sweeping is disabled');
    assert.equal((await loadManifest(mock)).needsCheck, true, 'partial recovery durably flags the existing needs-check flow');
    await repo.retryLoad();
    assert.equal(repo.useLocalStories().needsCheck, true, 'the needs-check status survives relaunch');
    if (state === 'draft') assert.deepEqual(repo.getActiveDraft(segmentedDraft.readerId, segmentedDraft.bookshelfId).media, kept[0].media);
    else assert.ok(repo.localStoryRepository.getStory(segmentedDraft.id, testParentViewer), 'the finished Story remains available');
    await repo.repairProtection();
    assert.equal(repo.useLocalStories().needsCheck, false, 'the existing Repair action clears the check');
    await clean(mock);
    assert.equal(files.has(`document/${existingPart}`), true);
    assert.equal(events.includes('delete:' + existingPart.split('/').at(-1)), false);
  }
  for (const state of ['draft', 'finished']) for (const missingIndex of [-1, 0, 1, 2]) {
    const paths = ['stories/local-backup-segments-first.mp4', 'stories/local-backup-segments-middle.mp4', 'stories/local-backup-segments-last.mp4'];
    const surviving = paths.filter((_, index) => index !== missingIndex);
    const backedUp = { ...valid, id: 'local-backup-segments', state, durationMs: 9000,
      media: { kind: 'segments', relativePaths: paths } };
    const mock = fresh(surviving, [[backupName, backupJson([backedUp])]]);
    const result = await restoreFromNewestBackup(mock, [], now, valid.bookshelfId);
    assert.equal(result.restored, 1, `${state}: a segmented backup restores as one Story`);
    assert.equal(result.cleared, missingIndex === -1, `${state}: partial restore cannot report recovery complete`);
    const [restored] = JSON.parse(files.get(manifest)).stories;
    assert.equal(restored.state, state);
    assert.deepEqual(restored.media, { kind: 'segments', relativePaths: surviving }, `${state}: every segment is checked before restore returns`);
    assert.equal(restored.durationMs, missingIndex === -1 ? 9000 : undefined);
    assert.equal(restored.recovered, state === 'draft' ? true : undefined);
    assert.equal((await loadManifest(mock)).needsCheck, missingIndex !== -1);
    assert.equal(mock.tombstones().includes(backedUp.id), false);
    for (const path of surviving) {
      assert.equal(files.get(`document/${path}`), 'clip');
      assert.equal(mock.tombstones().includes(path), false, 'restored survivors are never tombstoned');
    }
    await repo.retryLoad();
    assert.equal(repo.useLocalStories().needsCheck, missingIndex !== -1);
    for (const path of surviving) assert.equal(files.get(`document/${path}`), 'clip', 'restored survivors persist across restart');
  }
  for (const state of ['draft', 'finished']) for (const previousKind of ['file', 'segments']) {
    const newPath = 'stories/local-backup-replacement-new.mp4';
    const previousPaths = ['stories/local-backup-replacement-prior1.mp4', ...(previousKind === 'segments' ? ['stories/local-backup-replacement-prior2.mp4'] : [])];
    const previousMedia = previousKind === 'file'
      ? { kind: 'file', relativePath: previousPaths[0] } : { kind: 'segments', relativePaths: previousPaths };
    const backedUp = { ...valid, id: 'local-backup-replacement', state, durationMs: 9000,
      media: { kind: 'segments', relativePaths: [newPath, 'stories/local-backup-replacement-missing.mp4'] },
      previousMedia, previousDurationMs: 4000 };
    const mock = fresh([newPath, ...previousPaths], [[backupName, backupJson([backedUp])]]);
    const result = await restoreFromNewestBackup(mock, [], now, valid.bookshelfId);
    assert.equal(result.restored, 1);
    const [restored] = JSON.parse(files.get(manifest)).stories;
    assert.equal(restored.state, state);
    assert.deepEqual(restored.media, previousMedia, `${state}: backup recovery switches back to the complete earlier take`);
    assert.equal(restored.durationMs, 4000);
    assert.equal(restored.previousMedia, undefined);
    assert.equal(mock.needsCheck(), false);
    assert.equal(mock.tombstones().includes(backedUp.id), false);
    assert.equal(mock.tombstones().includes(newPath), true);
    assert.equal(files.has(`document/${newPath}`), false, 'backup switch-back releases the failed replacement');
    for (const path of previousPaths) {
      assert.equal(files.get(`document/${path}`), 'clip');
      assert.equal(mock.tombstones().includes(path), false);
    }
  }
  for (const age of ['recent', 'expired', 'restored']) {
    const first = 'stories/local-partial-draft-first.mp4', last = 'stories/local-partial-draft-last.mp4';
    const draft = { ...valid, id: 'local-partial-draft', state: 'draft', durationMs: 9000,
      createdAt: new Date(now - 30 * 86400000).toISOString(),
      updatedAt: new Date(now - (age === 'recent' ? 5 : 11) * 60 * 1000).toISOString(),
      ...(age === 'restored' ? { recovered: true } : {}),
      media: { kind: 'segments', relativePaths: [first, 'stories/local-partial-draft-missing.mp4', last] } };
    const mock = fresh([first, last], [], JSON.stringify({ version: 3, stories: [draft] }));
    const kept = await clean(mock);
    assert.equal(kept.length, 1, `${age}: recovery runs before expiry or the recent-draft guard`);
    assert.deepEqual(kept[0].media, { kind: 'segments', relativePaths: [first, last] }, 'survivors keep their playback order');
    assert.equal(kept[0].durationMs, undefined, 'the incomplete take no longer claims the full duration');
    assert.equal(mock.needsCheck(), true);
    for (const path of [first, last]) assert.equal(files.get(`document/${path}`), 'clip');
  }
  for (const previousKind of ['file', 'segments']) for (const currentKind of ['file', 'segments']) for (const pendingImport of ['none', 'new', 'previous']) {
    const first = 'stories/local-rerecord-first.mp4';
    const missing = 'stories/local-rerecord-missing.mp4';
    const previousPaths = ['stories/local-rerecord-prior1.mp4', ...(previousKind === 'segments' ? ['stories/local-rerecord-prior2.mp4'] : [])];
    const previousMedia = previousKind === 'file'
      ? { kind: 'file', relativePath: previousPaths[0] }
      : { kind: 'segments', relativePaths: previousPaths };
    const draft = { ...valid, id: 'local-rerecord', state: 'draft', note: 'Keep this note', title: 'Keep this title',
      createdAt: new Date(now - 30 * 86400000).toISOString(), updatedAt: new Date(now - 11 * 60 * 1000).toISOString(),
      media: currentKind === 'file' ? { kind: 'file', relativePath: missing } : { kind: 'segments', relativePaths: [first, missing] },
      durationMs: 9000, previousMedia, previousDurationMs: 4000 };
    const mock = fresh([...(currentKind === 'segments' ? [first] : []), ...previousPaths], [], JSON.stringify({ version: 3, stories: [draft] }));
    for (const path of previousPaths) files.set(`document/${path}`, 'intact prior take ' + path);
    const before = previousPaths.map(path => files.get(`document/${path}`));
    const pendingPath = pendingImport === 'previous' ? previousPaths[0] : 'stories/local-rerecord-pending.mp4';
    const cachePath = 'cache/Camera/rerecord.mov';
    if (pendingImport !== 'none') {
      files.set(cachePath, 'unfinished replacement segment');
      if (pendingImport === 'new') {
        files.set(`document/${pendingPath}`, 'pending replacement');
        files.set(`document/${pendingPath}.tmp`, 'pending replacement');
      }
      await mock.writePendingTake({ draftId: draft.id, readerId: draft.readerId, bookshelfId: draft.bookshelfId,
        cacheFileName: 'rerecord.mov', importPath: pendingPath, durationMs: 2000, createdAt: draft.createdAt });
    }
    await repo.retryLoad();
    const restored = repo.getActiveDraft(draft.readerId, draft.bookshelfId);
    assert.deepEqual(restored.media, previousMedia, `${previousKind}/${currentKind}/${pendingImport}: the complete earlier take is restored before expiry or pending import`);
    assert.equal(restored.durationMs, draft.previousDurationMs);
    assert.equal(restored.previousMedia, undefined);
    assert.equal(restored.previousDurationMs, undefined);
    assert.equal(restored.note, draft.note);
    assert.equal(restored.title, draft.title);
    assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), withoutChecksums(JSON.parse(JSON.stringify([restored]))));
    assert.equal(mock.readPendingTake(), null);
    assert.equal(repo.useLocalStories().pendingTake, null);
    assert.equal(files.has(cachePath), false);
    assert.equal(files.has(`document/${first}`), false, 'only the broken replacement is discarded');
    assert.equal(mock.tombstones().includes(draft.id), false);
    for (const [index, path] of previousPaths.entries()) {
      assert.equal(files.get(`document/${path}`), before[index], 'earlier take bytes stay intact');
      assert.equal(events.includes('delete:' + path.split('/').at(-1)), false);
      assert.equal(mock.tombstones().includes(path), false);
    }
    await repo.retryLoad();
    assert.deepEqual(repo.getActiveDraft(draft.readerId, draft.bookshelfId).media, previousMedia);
  }
  // Finished replacement expiry retains the earlier take; discard removes media while Story delete keeps it restorable.
  for (const reason of ['expired', 'duplicate', 'missing file', 'finished missing segment', 'persist removal', 'persist removal with stale journal', 'discard', 'delete']) {
    const previousPaths = ['stories/local-preserve-prior-a1.mp4', 'stories/local-preserve-prior-a2.mp4'];
    const draft = { ...valid, id: 'local-preserve-prior', state: ['expired', 'finished missing segment', 'delete'].includes(reason) ? 'finished' : 'draft',
      createdAt: new Date(now - (reason === 'expired' ? 30 : 1) * 86400000).toISOString(),
      ...(reason === 'expired' ? { replacementStartedAt: new Date(now - 30 * 86400000).toISOString() } : {}),
      updatedAt: new Date(now - 20 * 60 * 1000).toISOString(),
      media: reason === 'finished missing segment'
        ? { kind: 'segments', relativePaths: ['stories/local-preserve-prior-new.mp4', 'stories/local-preserve-prior-missing.mp4'] }
        : { kind: 'file', relativePath: 'stories/local-preserve-prior-new.mp4' },
      previousMedia: { kind: 'segments', relativePaths: previousPaths } };
    const newer = { ...valid, id: 'local-preserve-newer', state: 'draft', updatedAt: new Date(now - 12 * 60 * 1000).toISOString(),
      media: { kind: 'file', relativePath: 'stories/local-preserve-newer-take.mp4' } };
    const deliberate = ['persist removal', 'persist removal with stale journal', 'discard'].includes(reason);
    // Incomplete previousMedia cannot be restored, but its surviving files remain referenced.
    const existing = reason.includes('missing') ? [previousPaths[0]] : previousPaths;
    const current = reason === 'missing file' ? [] : ['stories/local-preserve-prior-new.mp4'];
    const records = [draft, ...(reason === 'duplicate' ? [newer] : [])];
    const mock = fresh([...existing, ...current, ...(reason === 'duplicate' ? [newer.media.relativePath] : [])], [],
      JSON.stringify({ version: 3, stories: records,
        ...(reason.endsWith('stale journal') ? { pendingStoryRemovals: [{ id: draft.id, paths: previousPaths }] } : {}) }));
    if (reason.startsWith('persist removal')) await persistManifest(mock, []);
    else if (['discard', 'delete'].includes(reason)) {
      await repo.retryLoad();
      if (reason === 'discard') await repo.discardDraft(draft.id);
      else await repo.deleteStory(draft.id, { id: draft.readerId, role: 'reader' });
    }
    else assert.equal((await clean(mock)).some(record => record.id === draft.id), true, reason);
    await loadManifest(mock);
    await clean(mock);
    for (const path of existing) {
      assert.equal(files.get(`document/${path}`), deliberate ? undefined : 'clip',
        `${reason}: Story deletion retains media for restore; discard and committed removal delete it`);
      assert.equal(events.includes('delete:' + path.split('/').at(-1)), deliberate, `${reason}: only deliberate removal deletes earlier media`);
      if (!deliberate) {
        assert.equal(mock.tombstones().includes(path), false, `${reason}: no deletion intent for earlier media`);
        assert.ok(fileReferences(JSON.parse(files.get(manifest)).stories).has(path), `${reason}: the record still owns its earlier media`);
      }
      assert.equal(mock.protectedClipPaths().includes(path), false, `${reason}: earlier media needs no permanent protection`);
    }
  }
  {
    const earlier = 'stories/local-mixed-replacement-prior.mp4';
    const switchedOut = 'stories/local-mixed-replacement-new.mp4';
    const survivor = 'stories/local-mixed-partial-survivor.mp4';
    const replacement = { ...valid, id: 'local-mixed-replacement', state: 'draft',
      media: { kind: 'segments', relativePaths: [switchedOut, 'stories/local-mixed-replacement-missing.mp4'] },
      previousMedia: { kind: 'file', relativePath: earlier }, previousDurationMs: 4000 };
    const partial = { ...valid, id: 'local-mixed-partial', state: 'finished',
      media: { kind: 'segments', relativePaths: [survivor, 'stories/local-mixed-partial-missing.mp4'] } };
    const mock = fresh([earlier, switchedOut, survivor], [], JSON.stringify({ version: 3, stories: [replacement, partial] }));
    await repo.retryLoad();
    assert.equal(repo.useLocalStories().needsCheck, true);
    assert.deepEqual(repo.getActiveDraft(replacement.readerId, replacement.bookshelfId).media, replacement.previousMedia);
    assert.ok(mock.tombstones().includes(switchedOut), 'mixed recovery tombstones the switched-out clip before needs-check');
    assert.ok(JSON.parse(files.get(manifest)).pendingStoryRemovals.some(entry => entry.mediaOnly && entry.paths.includes(switchedOut)),
      'the switched-out clip has a durable deletion intent while needs-check blocks deletion');
    await repo.retryLoad();
    await repo.repairProtection();
    await repo.cleanupExpiredDrafts();
    assert.equal(files.has(`document/${switchedOut}`), false, 'Repair/restart finishes the committed clip removal');
    for (const path of [earlier, survivor]) assert.equal(files.get(`document/${path}`), 'clip');
    assert.equal(mock.tombstones().includes(replacement.id), false, 'a media-only removal never deletes the Story');
  }
  {
    const first = 'stories/local-restored-segment-take-a1.mp4';
    const second = 'stories/local-restored-segment-take-a2.mp4';
    const other = 'stories/local-restored-other-take-b1.mp4';
    fresh([first, second, other]);
    files.set(`document/${first}`, 'segment one');
    files.set(`document/${second}`, 'segment two');
    files.set(`document/${other}`, 'other take');
    modificationTimes.set(`document/${first}`, now - 6000);
    modificationTimes.set(`document/${second}`, now - 3000);
    modificationTimes.set(`document/${other}`, now - 2000);
    const mock = { ...store };
    const result = await restoreFromNewestBackup(mock, [], now, valid.bookshelfId);
    assert.equal(result.restored, 2, 'segments sharing an id count as one recovered draft');
    const restored = JSON.parse(files.get(manifest)).stories;
    assert.equal(restored.length, 2);
    const grouped = restored.find(record => record.id === 'local-restored-segment-take');
    assert.equal(grouped.readerId, 'unknown-reader');
    assert.deepEqual(grouped.media, { kind: 'segments', relativePaths: [first, second] });
    assert.equal(grouped.createdAt, new Date(now - 6000).toISOString());
    assert.equal(restored.find(record => record.id === 'local-restored-other-take').media.relativePath, other);
  }
  {
    const ordinaryDraft = { ...valid, id: 'local-ordinary-duplicate-draft', state: 'draft', readerId: 'reader-preserved',
      updatedAt: new Date(now - 12 * 60 * 1000).toISOString(),
      media: { kind: 'file', relativePath: 'stories/local-ordinary-duplicate-draft-take.mp4' } };
    const restoredDraft = { ...ordinaryDraft, id: 'local-restored-duplicate-draft', recovered: true,
      restoredAt: new Date(now - 86400000).toISOString(),
      media: { kind: 'file', relativePath: 'stories/local-restored-duplicate-draft-take.mp4' } };
    const finishedStory = { ...ordinaryDraft, id: 'local-finished-duplicate-story', state: 'finished',
      media: { kind: 'file', relativePath: 'stories/local-finished-duplicate-story-take.mp4' } };
    const mock = fresh([ordinaryDraft.media.relativePath, restoredDraft.media.relativePath, finishedStory.media.relativePath], [],
      JSON.stringify({ version: 2, stories: [ordinaryDraft, restoredDraft, finishedStory] }));
    const kept = await clean(mock);
    assert.deepEqual(new Set(kept.map(record => record.id)), new Set([ordinaryDraft.id, restoredDraft.id, finishedStory.id]));
    for (const record of [restoredDraft, finishedStory]) {
      assert.ok(files.has(`document/${record.media.relativePath}`), 'duplicate cleanup keeps restored and finished takes');
      assert.equal(mock.tombstones().includes(record.id), false);
      assert.equal(mock.tombstones().includes(record.media.relativePath), false);
    }
  }
  for (const malformed of [
    { label: 'non-array', raw: '{ "not": "an array" }', validCount: 0 },
    { label: 'one invalid entry', raw: '[ { "id": "local-removed", "paths": ["stories/local-removed-take.mp4"] }, { "id": 7, "paths": [] } ]', validCount: 1 },
  ]) {
    const removed = {
      ...valid, id: 'local-removed', state: 'finished', media: { kind: 'file', relativePath: 'stories/local-removed-take.mp4' },
    };
    const manifestJson = `{"version":1,"stories":[${JSON.stringify(valid)}],"pendingStoryRemovals" : ${malformed.raw}}`;
    fresh([valid.media.relativePath, removed.media.relativePath], [[backupName, backupJson([removed])]], manifestJson);
    await repo.retryLoad();
    assert.equal(repo.useLocalStories().loadError, false, `${malformed.label}: startup stays usable`);
    assert.equal(repo.useLocalStories().needsCheck, true, `${malformed.label}: needs-check is set`);
    assert.deepEqual(repo.useLocalStories().pendingStoryRemovalRepair, {
      validEntryIds: malformed.validCount ? [removed.id] : [], unreadableCount: 1,
    });
    assert.equal(await store.readManifest(), manifestJson, `${malformed.label}: startup preserves the raw journal bytes`);
    await assert.rejects(persistManifest(store, [valid]), NeedsCheckError);
    assert.equal(await store.readManifest(), manifestJson, `${malformed.label}: other writes cannot drop the raw journal`);
    assert.equal((await repo.restoreOlderStories(valid.bookshelfId)).restored, 0, `${malformed.label}: startup does not resurrect the deleted Story`);
    assert.equal(repo.localStoryRepository.getStory(removed.id, testParentViewer), undefined);

    await repo.repairProtection();
    assert.equal(repo.useLocalStories().needsCheck, false, `${malformed.label}: Repair clears needs-check`);
    assert.equal(Object.hasOwn(JSON.parse(await store.readManifest()), 'pendingStoryRemovals'), false);
    const quarantine = [...files].find(([name]) => name.includes('pending-story-removals.bad-'));
    assert.ok(quarantine, `${malformed.label}: raw journal is quarantined`);
    assert.equal(quarantine[1], malformed.raw, `${malformed.label}: quarantine retains the raw value bytes`);
    assert.ok(store.tombstones().includes(removed.id), `${malformed.label}: backup Story stays tombstoned`);
    assert.equal((await repo.restoreOlderStories(valid.bookshelfId)).restored, 0, `${malformed.label}: Repair does not permit resurrection`);
    assert.equal(repo.localStoryRepository.getStory(removed.id, testParentViewer), undefined);
  }
  {
    const keptPath = 'stories/local-start-fresh-kept.mp4';
    const removed = { ...valid, id: 'local-start-fresh-removal', media: { kind: 'file', relativePath: keptPath } };
    const rawRemovals = JSON.stringify([{ id: removed.id, paths: [keptPath] }, { id: 7, paths: [] }]);
    const cleanManifest = JSON.stringify({ version: 1, stories: [valid] });
    const corruptManifest = JSON.stringify({ version: 1, stories: [valid], pendingStoryRemovals: JSON.parse(rawRemovals) });
    fresh([valid.media.relativePath, keptPath], [[backupName, backupJson([removed])]], cleanManifest);
    await startFresh(store, [valid]);
    assert.ok(store.protectedClipPaths().includes(keptPath), 'Start fresh keeps the orphan clip protected');
    files.set(manifest, corruptManifest);
    await repo.retryLoad();
    assert.deepEqual(repo.useLocalStories().pendingStoryRemovalRepair, {
      validEntryIds: [removed.id], unreadableCount: 1,
    });

    await repo.repairProtection();
    assert.equal(repo.useLocalStories().needsCheck, false);
    assert.ok(files.has(`document/${keptPath}`), 'Repair never deletes a Start-fresh-kept clip named by a corrupt log entry');
    assert.ok(store.protectedClipPaths().includes(keptPath), 'Repair never unprotects a Start-fresh-kept clip');
  }
  {
    const mock = fresh(['stories/one.mp4', valid.media.relativePath], [[backupName, backupJson([valid])]]);
    await mock.disableSweep('test');
    await startFresh(mock, []);
    assert.deepEqual(new Set(mock.protectedClipPaths()), new Set(mock.listClipPaths()));
    assert.equal(mock.sweepDisabled(), false);
    assert.equal(mock.corruptBackupExists(), false);
    assert.ok(files.has(backupPath));
    await clean(mock); await clean(mock);
    assert.equal(mock.listClipPaths().length, 2);
    assert.equal((await loadManifest(mock)).recoveryPending, true);
    files.set('document/stories/new.mp4', 'clip');
    await clean(mock);
    assert.equal(files.has('document/stories/new.mp4'), false);
    // Protection blocks deletion, and still permits a later restore.
    assert.equal((await restoreFromNewestBackup(mock, [], now, 'bookshelf-test')).restored, 1);
    await clean(mock, false); await clean(mock);
    assert.equal(mock.listClipPaths().length, 2);
  }
  for (const backups of [[[backupName, '{broken']], []]) {
    const mock = fresh(['stories/one.mp4'], backups, null);
    await loadManifest(mock);
    assert.deepEqual(await restoreFromNewestBackup(mock, [], now, 'bookshelf-test'), { restored: 0, carried: 0, unresolvedClips: 1, cleared: false });
    await clean(mock); await clean(mock);
    assert.equal(mock.sweepDisabled(), true);
    assert.equal(mock.corruptBackupExists(), backups.length > 0);
    assert.ok(files.has('document/stories/one.mp4'));
  }
  {
    const mock = fresh(['stories/one.mp4'], [[backupName, '{broken']]);
    mock.writeProtectedClips = async () => { throw new Error('Protection failed'); };
    await mock.disableSweep('test');
    await assert.rejects(startFresh(mock, []), /Protection failed/);
    await clean(mock); await clean(mock);
    assert.equal(mock.corruptBackupExists(), true);
    assert.equal(mock.sweepDisabled(), true);
    assert.ok(files.has('document/stories/one.mp4'));
  }
  for (const action of ['start fresh', 'restore']) {
    const protectedPath = 'stories/protected.mp4';
    const unaccountedPath = 'stories/unaccounted.mp4';
    const mock = fresh([valid.media.relativePath, protectedPath], [[backupName, backupJson([valid])]]);
    await mock.writeProtectedClips([protectedPath]);
    await mock.disableSweep('test');
    const enableSweepCalls = [];
    mock.clearRecoveryFlags = async function(names, enableSweep) {
      enableSweepCalls.push(enableSweep);
      // Use the real native semantics: only the core decides whether sweeping is safe.
      await store.clearRecoveryFlags.call(this, names, enableSweep);
    };
    mock.writeProtectedClips = async function(paths) {
      await store.writeProtectedClips.call(this, paths);
      files.set('document/' + unaccountedPath, 'clip');
    };
    if (action === 'start fresh') {
      await persistManifest(mock, [valid]);
      await startFresh(mock, [valid]);
      assert.deepEqual(enableSweepCalls, [false]);
    } else {
      assert.deepEqual(await restoreFromNewestBackup(mock, [], now, valid.bookshelfId), { restored: 1, carried: 0, unresolvedClips: 2, cleared: false });
      assert.deepEqual(enableSweepCalls, []);
    }
    assert.ok(files.has('document/stories/sweep-disabled.json'));
    assert.equal(mock.sweepDisabled(), true);
    await clean(mock); await clean(mock);
    assert.ok(files.has('document/' + unaccountedPath));
    assert.equal(events.includes('delete:sweep-disabled.json'), false);
  }
  {
    const other = { ...valid, id: 'local-other', durationMs: 456, media: { kind: 'file', relativePath: 'stories/local-other-take.mp4' } };
    const invalid = { ...valid, id: 'local-invalid', state: 'future', media: { kind: 'file', relativePath: 'stories/local-invalid-take.mp4' } };
    const mock = fresh([valid.media.relativePath, other.media.relativePath, invalid.media.relativePath], [
      [backupName, backupJson([valid, { ...other, durationMs: 123 }])], ['manifest.corrupt-456.json', backupJson([other, invalid])],
    ]);
    await mock.disableSweep('test');
    assert.deepEqual(await restoreFromNewestBackup(mock, [], now, 'bookshelf-test'), { restored: 2, carried: 1, unresolvedClips: 0, cleared: true });
    assert.ok(JSON.parse(files.get(manifest)).stories.some(record => JSON.stringify(record) === JSON.stringify(invalid)));
    assert.equal(JSON.parse(files.get(manifest)).stories.find(record => record.id === other.id).durationMs, 456);
    await clean(mock, false); await clean(mock);
    assert.equal(mock.listClipPaths().length, 3);
    assert.equal(mock.sweepDisabled(), false);
    assert.equal(mock.corruptBackupExists(), false);
  }
  {
    const mock = fresh([valid.media.relativePath, 'stories/unmatched.mp4'], [[backupName, backupJson([valid])]]);
    assert.deepEqual(await restoreFromNewestBackup(mock, [], now, 'bookshelf-test'), { restored: 1, carried: 0, unresolvedClips: 1, cleared: false });
    await clean(mock, false); await clean(mock);
    assert.equal(mock.listClipPaths().length, 2);
    assert.equal(mock.sweepDisabled(), true);
    assert.equal(mock.corruptBackupExists(), true);
  }
  {
    const invalid = { ...valid, state: 'future' };
    const mock = fresh([valid.media.relativePath], [[backupName, backupJson([invalid])]]);
    assert.deepEqual(await restoreFromNewestBackup(mock, [], now, 'bookshelf-test'), { restored: 0, carried: 1, unresolvedClips: 0, cleared: false });
    await clean(mock); await clean(mock);
    assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), withoutChecksums([invalid]));
    assert.ok(files.has('document/' + valid.media.relativePath));
    assert.equal(mock.sweepDisabled(), true);
  }
  for (const recoveryFields of [{}, { recovered: true, restoredAt: new Date(now - 30 * 86400000).toISOString() }]) {
    const oldDraft = { ...valid, ...recoveryFields, state: 'draft', createdAt: new Date(now - 30 * 86400000).toISOString() };
    const mock = fresh([valid.media.relativePath], [[backupName, backupJson([oldDraft])]]);
    assert.equal((await restoreFromNewestBackup(mock, [], now, valid.bookshelfId)).restored, 1);
    const expected = { ...oldDraft, recovered: true, restoredAt: new Date(now).toISOString() };
    assert.deepEqual(withoutChecksums(await clean(mock, false)), withoutChecksums([expected]));
    // Recovered drafts survive relaunch and cleanup long after restoration.
    assert.deepEqual(withoutChecksums(await clean(mock)), withoutChecksums([expected]));
    assert.ok(files.has('document/' + valid.media.relativePath));
    assert.deepEqual(withoutChecksums(await clean(mock, true, now + 60 * 86400000)), withoutChecksums([expected]));
    assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), withoutChecksums([expected]));
    assert.ok(files.has('document/' + valid.media.relativePath));
    assert.equal(mock.tombstones().includes(oldDraft.id), false);
    assert.equal(mock.tombstones().includes(valid.media.relativePath), false);
  }
  {
    const mock = fresh([valid.media.relativePath], [], null);
    await loadManifest(mock);
    assert.equal(mock.sweepDisabled(), true);
    // A legacy caller's current Reader must never be adopted during rebuild.
    assert.deepEqual(await restoreFromNewestBackup(mock, [], now, 'bookshelf-rebuilt', 'reader-current'), { restored: 1, carried: 0, unresolvedClips: 0, cleared: true });
    const [rebuilt] = JSON.parse(files.get(manifest)).stories;
    assert.equal(rebuilt.readerId, 'unknown-reader');
    assert.equal(rebuilt.bookshelfId, 'bookshelf-rebuilt');
    assert.equal(rebuilt.state, 'draft');
    assert.equal(rebuilt.recovered, true);
    assert.equal(validManifestRecord(rebuilt), true);
    assert.equal(validManifestRecord({ ...rebuilt, recovered: 'yes' }), false);
    assert.equal(rebuilt.createdAt, new Date(1770000000000).toISOString());
    assert.equal(rebuilt.updatedAt, rebuilt.createdAt);
    assert.equal(rebuilt.restoredAt, new Date(now).toISOString());
    for (const restoredAt of [null, 123, false, '', 'invalid']) {
      assert.equal(validManifestRecord({ ...rebuilt, restoredAt }), false);
    }
    await clean(mock, false); await clean(mock);
    assert.ok(files.has('document/' + valid.media.relativePath));
    assert.deepEqual(await clean(mock, true, now + 60 * 86400000), [rebuilt]);
    assert.ok(files.has('document/' + valid.media.relativePath));
  }
  {
    const missing = { ...valid, media: { kind: 'file', relativePath: 'stories/local-test-missing.mp4' } };
    const mock = fresh([valid.media.relativePath], [[backupName, backupJson([missing])]]);
    assert.equal((await restoreFromNewestBackup(mock, [], now, 'bookshelf-test')).cleared, false);
    assert.equal(JSON.parse(files.get(manifest)).stories[0].readerId, valid.readerId);
    assert.deepEqual((await mock.listCorruptBackups()).map(backup => backup.name), [backupName]);
    await clean(mock, false); await clean(mock);
    assert.ok(files.has('document/' + valid.media.relativePath));
  }
  {
    const current = { ...valid, durationMs: 123 };
    const mock = fresh([valid.media.relativePath], [[backupName, backupJson([valid])]], JSON.stringify({ version: 1, stories: [current] }));
    assert.deepEqual(await restoreFromNewestBackup(mock, [current], now, 'bookshelf-test'), { restored: 0, carried: 0, unresolvedClips: 0, cleared: false });
    assert.equal(mock.corruptBackupExists(), true); // An unused backup is never resolved.
    await clean(mock, false); await clean(mock);
    assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), withoutChecksums([current]));
  }
  {
    const mock = fresh([valid.media.relativePath], [], backupJson([valid]).replace('99', '1'));
    files.set('document/stories/orphan.mp4', 'clip');
    await clean(mock, false);
    assert.ok(files.has('document/stories/orphan.mp4'));
    await clean(mock); await clean(mock);
    assert.equal(files.has('document/stories/orphan.mp4'), false);
    assert.equal(events.filter(event => event === 'write:manifest.json.tmp').length, 0);
  }

  seed(JSON.stringify({ version: 1, stories: [] }));
  files.set(backupPath, '{broken');
  await store.disableSweep('test');
  const expired = { ...valid, state: 'draft', createdAt: new Date(now - 15 * 86400000).toISOString(), updatedAt: new Date(now - 15 * 86400000).toISOString() };
  files.set('document/' + valid.media.relativePath, 'clip');
  await store.verifyClip(valid.media.relativePath); // Hydrate trust before a direct cleanup call.
  assert.deepEqual(await cleanupManifest(store, [expired], [], now), []);
  assert.equal(files.has('document/' + valid.media.relativePath), false);
  assert.ok(store.tombstones().includes(expired.id) && store.tombstones().includes(valid.media.relativePath));
  assert.ok(files.has('document/stories/one.mp4'));
  assert.ok(events.indexOf('write:manifest.json.tmp') < events.indexOf('delete:local-test-take.mp4'));

  files.set('document/' + valid.media.relativePath, 'clip');
  const failingStore = { ...store, async writeManifest() { throw new Error('Write failed'); } };
  await assert.rejects(cleanupManifest(failingStore, [expired], [], now), /Write failed/);
  assert.ok(files.has('document/' + valid.media.relativePath));

  {
    const mock = fresh([valid.media.relativePath, 'stories/protected.mp4']);
    await persistManifest(mock, [expired]);
    await startFresh(mock, [expired]);
    assert.deepEqual(mock.protectedClipPaths(), ['stories/protected.mp4']);
    await clean(mock); await clean(mock);
    assert.ok(files.has('document/stories/protected.mp4'));
    assert.equal(files.has('document/' + valid.media.relativePath), false);
    files.set('document/' + valid.media.relativePath, 'clip');
    await mock.writeProtectedClips([valid.media.relativePath, ...mock.protectedClipPaths()]);
    await persistManifest(mock, [expired]);
    await clean(mock); await clean(mock);
    assert.ok(files.has('document/' + valid.media.relativePath));
  }

  {
    const protectedPaths = ['stories/one.mp4', 'stories/two.mp4'];
    const mock = fresh([...protectedPaths, 'stories/orphan.mp4']);
    files.set(protection + '.tmp', JSON.stringify(protectedPaths));
    assert.deepEqual(mock.protectedClipPaths(), protectedPaths);
    await clean(mock); await clean(mock);
    for (const path of protectedPaths) assert.ok(files.has('document/' + path));
    assert.equal(events.some(event => /^delete:(one|two)\.mp4$/.test(event)), false);
    assert.equal(files.has('document/stories/orphan.mp4'), false);
  }
  {
    const mock = fresh(['stories/one.mp4', 'stories/two.mp4', 'stories/three.mp4']);
    assert.deepEqual(mock.protectedClipPaths(), []);
    files.set(protection, JSON.stringify(['stories/one.mp4', 'stories/two.mp4']));
    files.set(protection + '.tmp', JSON.stringify(['stories/two.mp4', 'stories/three.mp4']));
    assert.deepEqual(mock.protectedClipPaths(), ['stories/one.mp4', 'stories/two.mp4', 'stories/three.mp4']);
    assert.equal(files.has(protection + '.tmp'), true);
    await clean(mock);
    assert.equal(files.has('document/stories/three.mp4'), true);
    assert.ok(files.has('document/stories/one.mp4') && files.has('document/stories/two.mp4'));
  }
  // Both readable protection candidates survive an interrupted update.
  for (const name of [protection, protection + '.tmp']) {
    for (const json of ['{broken', '{}', '["stories/one.mp4",42]']) {
      const mock = fresh([valid.media.relativePath, 'stories/orphan.mp4']);
      files.set(protection, JSON.stringify([valid.media.relativePath]));
      files.set(protection + '.tmp', JSON.stringify([valid.media.relativePath]));
      files.set(name, json);
      assert.deepEqual(mock.protectedClipPaths(), [valid.media.relativePath]);
      await clean(mock);
      assert.ok(files.has('document/' + valid.media.relativePath));
      assert.equal(files.has('document/stories/orphan.mp4'), true); // Flag the unreadable candidate until Repair.
    }
  }
  for (const bad of [null, '{broken']) for (const expected of ['marker', 'resolved-backup']) {
    const mock = fresh(['stories/orphan.mp4']);
    await mock.writeProtectedClips([]);
    if (expected === 'resolved-backup') {
      files.delete('document/stories/protected-clips-expected.json');
      files.set(backupPath, backupJson([]));
      files.set('document/stories/backups-resolved.json', JSON.stringify([backupName]));
    }
    if (bad === null) files.delete(protection);
    else { files.set(protection, bad); files.set(protection + '.tmp', bad); }
    assert.equal(mock.sweepDisabled(), true);
    assert.equal(mock.corruptBackupExists(), false);
    assert.deepEqual((await loadManifest(mock)).records, []);
    await clean(mock);
    await repo.retryLoad();
    assert.equal(repo.useLocalStories().loadError, false);
    assert.ok(files.has('document/stories/orphan.mp4'));
  }
  for (const bad of ['{broken', '{}', '["stories/orphan.mp4",42]', 'unreadable']) {
    const expiredRecord = { ...expired, id: 'local-expired', media: { kind: 'file', relativePath: 'stories/local-expired-take.mp4' } };
    const records = [valid, expiredRecord];
    const json = JSON.stringify({ version: 1, stories: records });
    fresh([valid.media.relativePath, expiredRecord.media.relativePath, 'stories/orphan.mp4'], [], json);
    for (const path of [protection, protection + '.tmp']) {
      files.set(path, bad === 'unreadable' ? '[]' : bad);
      if (bad === 'unreadable') readFaults.add(path);
    }
    const loaded = await loadManifest(store);
    assert.deepEqual(loaded.records, records);
    assert.equal(loaded.protectionUnreadable, true);
    assert.equal(loaded.recoveryPending, true);
    assert.equal(store.sweepDisabled(), true);
    assert.deepEqual(await cleanupManifest(store, records, [], now), records);
    await repo.retryLoad();
    const snapshot = repo.useLocalStories();
    assert.equal(snapshot.hydrated, true);
    assert.equal(snapshot.loadError, false);
    assert.equal(snapshot.protectionUnreadable, true);
    assert.equal(snapshot.needsCheck, true);
    assert.equal(snapshot.recoveryPending, true);
    assert.equal(snapshot.repository.getStory(valid.id, testParentViewer).id, valid.id);
    assert.equal(snapshot.getActiveDraft(valid.readerId, valid.bookshelfId).id, expiredRecord.id);
    assert.equal(files.get(manifest), json);
    assert.equal(store.listClipPaths().length, 3);
    assert.equal(events.some(event => /^delete:.*\.mp4$/.test(event)), false);
    for (const path of [protection, protection + '.tmp']) {
      assert.equal(files.has(path), false);
      const aside = [...files.keys()].find(name => name.startsWith(path + '.bad-'));
      assert.ok(aside);
      assert.equal(files.get(aside), bad === 'unreadable' ? '[]' : bad);
    }
  }
  {
    const mock = fresh([valid.media.relativePath, 'stories/orphan.mp4']);
    await persistManifest(mock, [expired]);
    events.length = 0;
    const error = new Error('Protection unavailable');
    mock.protectedClipPaths = () => { throw error; };
    assert.equal((await loadManifest(mock)).protectionUnreadable, true);
    assert.deepEqual(await cleanupManifest(mock, [expired], [], now), [expired]);
    assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), [expired]);
    assert.equal(mock.listClipPaths().length, 2);
    assert.equal(events.some(event => /^(write|move|delete):manifest|^delete:.*\.mp4$/.test(event)), false);
  }
  {
    const mock = fresh(['stories/protected.mp4']);
    files.set(protection, '[]');
    files.set('document/stories/protected-clips-expected.json', '1');
    moveFaults.interrupted = true;
    await assert.rejects(mock.writeProtectedClips(mock.listClipPaths()), /Move interrupted/);
    assert.equal(files.has(protection), false);
    assert.deepEqual(mock.protectedClipPaths(), ['stories/protected.mp4']);
    await clean(mock);
    assert.ok(files.has('document/stories/protected.mp4'));
  }
  {
    const mock = fresh(['stories/protected.mp4']);
    moveFaults.leaveSource = true;
    const paths = ['stories/protected.mp4'];
    await mock.writeProtectedClips(paths);
    assert.deepEqual(JSON.parse(files.get(protection)), paths);
    assert.equal(files.has(protection + '.tmp'), false);
    const verified = events.indexOf('read:protected-clips.json');
    assert.ok(verified >= 0 && verified < events.indexOf('delete:protected-clips.json.tmp'));
  }
  {
    const mock = fresh(['stories/protected.mp4']);
    moveFaults.leaveSource = true;
    moveFaults.destinationText = '[]';
    files.set('document/stories/protected-clips-expected.json', '1');
    await assert.rejects(mock.writeProtectedClips(['stories/protected.mp4']), /Clip protection verification failed/);
    assert.deepEqual(JSON.parse(files.get(protection + '.tmp')), ['stories/protected.mp4']);
    assert.equal(events.includes('delete:protected-clips.json.tmp'), false);
    assert.deepEqual(mock.protectedClipPaths(), ['stories/protected.mp4']); // The verified stage still protects its take.
  }

  // Lenient array restore preserves current records on id collisions.
  fresh([], [[backupName, JSON.stringify([valid, { ...valid, id: 'local-other', media: null }])]]);
  assert.deepEqual(await restoreFromNewestBackup(store, [{ ...valid, durationMs: 123 }], now, 'bookshelf-test'), { restored: 1, carried: 0, unresolvedClips: 0, cleared: true });
  assert.equal(JSON.parse(files.get(manifest)).stories[0].durationMs, 123);

  seed(null);
  const temporaryJson = JSON.stringify({ version: 1, stories: [valid] });
  files.set(manifest + '.tmp', temporaryJson);
  assert.deepEqual((await loadManifest(store)).records, [valid]);
  assert.equal(files.get(manifest), temporaryJson);
  assert.equal(files.has(manifest + '.tmp'), false);
  assert.ok(events.includes('move:manifest.json.tmp'));
  assert.equal(events.includes('write:manifest.json.tmp'), false);

  // Fresh modules model an app kill: only the mock filesystem survives.
  const marker = 'document/stories/pending-take.json', uri = 'cache/Camera/take.mov';
  let launchId = 0;
  const launch = async () => {
    const name = `launch-${++launchId}.mjs`;
    await writeFile(join(directory, name), (await readFile(join(directory, 'local-story-repository.mjs'), 'utf8'))
      .replaceAll('./local-store.mjs', `./local-store.mjs?launch=${launchId}`));
    const next = await import(pathToFileURL(join(directory, name)));
    await next.hydrateLocalStories();
    return next;
  };
  {
    const owner = { id: 'person-parent', role: 'parent' };
    const id = 'local-soft-delete-owner';
    const mediaPath = `stories/${id}-take.mp4`;
    const story = { ...valid, id, readerId: owner.id, bookshelfId: 'bookshelf-test', title: 'Juniper Test',
      state: 'finished', media: { kind: 'file', relativePath: mediaPath } };
    const readerOwner = { id: 'reader-test', role: 'reader' };
    const readerStoryId = 'local-soft-delete-reader';
    const readerMediaPath = `stories/${readerStoryId}-take.mp4`;
    const readerStory = { ...story, id: readerStoryId, readerId: readerOwner.id, title: 'Reader Story',
      media: { kind: 'file', relativePath: readerMediaPath } };
    const hiddenBackup = backupWithoutStoryContent(JSON.stringify({ version: 2, stories: [
      { ...story, removedAt: new Date(now).toISOString() }, story,
    ] }));
    assert.deepEqual(JSON.parse(hiddenBackup).stories.map(row => row.id), [id], 'recovery backups omit removed records');

    fresh([mediaPath, readerMediaPath], [], JSON.stringify({ version: 2, stories: [story, readerStory] }));
    const local = await launch();
    assert.ok(local.localStoryRepository.getStory(id, owner, story.bookshelfId));
    const info = console.info;
    const logs = [];
    globalThis.__DEV__ = true;
    console.info = (...args) => logs.push(args);
    try { await local.deleteStory(id, owner, story.bookshelfId); }
    finally { console.info = info; globalThis.__DEV__ = false; }
    assert.equal(local.localStoryRepository.getStory(id, owner, story.bookshelfId), undefined,
      'soft delete hides the Story immediately from player queries');
    assert.equal(local.localStoryRepository.listStories(story.bookshelfId, owner).some(row => row.id === id), false,
      'soft delete hides the Story immediately from Bookshelf lists');
    assert.ok(files.has(`document/${mediaPath}`), 'soft delete keeps media through the restore window');
    assert.equal(store.tombstones().includes(id), false, 'soft delete never adds the Story id to tombstones');
    const initialRemovalMarker = JSON.parse(files.get(removalMarkers));
    assert.deepEqual(initialRemovalMarker, [{ id, removedAt: JSON.parse(await store.readManifest()).stories[0].removedAt }]);
    assert.deepEqual(Object.keys(initialRemovalMarker[0]).sort(), ['id', 'removedAt'], 'the marker stores only id and removedAt');
    assert.ok(events.indexOf('write:story-removals.json.tmp') < events.indexOf('write:manifest.json.tmp'),
      'the removal marker is atomically staged before the soft-deleted manifest');
    assert.deepEqual(local.localStoryRepository.listDeletedStories(owner).map(row => row.id), [id]);
    assert.ok(logs.every(args => args.length <= 2 && !args.map(String).join(' ').includes('Juniper Test')),
      'local deletion logs contain only action text and the Story id');

    const beforeRestore = JSON.parse(await store.readManifest()).stories;
    let current = beforeRestore[0];
    current = { ...current, removedAt: new Date(Date.now() - 29 * 86400000).toISOString() };
    await persistManifest(store, [current, ...beforeRestore.slice(1)], [], undefined, beforeRestore);
    await local.retryLoad();
    assert.equal(local.localStoryRepository.listDeletedStories(owner).length, 1);
    await local.restoreDeletedStory(id, owner);
    assert.ok(local.localStoryRepository.getStory(id, owner, story.bookshelfId), 'creator can restore on day 29');
    assert.equal(local.localStoryRepository.listDeletedStories(owner).length, 0);
    assert.equal(store.tombstones().includes(id), false, 'in-app Restore leaves the Story id out of tombstones');
    assert.equal(store.removalMarkers().some(marker => marker.id === id), false, 'in-app Restore clears the removal marker after saving the live Story');

    await local.deleteStory(readerStoryId, readerOwner, story.bookshelfId);
    assert.equal(local.localStoryRepository.getStory(readerStoryId, readerOwner, story.bookshelfId), undefined,
      'a Reader creator can soft-delete their own Story');
    assert.ok(files.has(`document/${readerMediaPath}`), 'Reader creator delete also retains media for restore');
    assert.deepEqual(local.localStoryRepository.listDeletedStories(readerOwner).map(row => row.id), [readerStoryId]);

    // A pre-delete recovery backup must not make a soft-deleted Story live
    // again after the live manifest is lost. The durable removal-time marker
    // lets recovery keep a deleted-only record for in-app Restore until expiry.
    const backupRecoveryId = 'local-soft-delete-backup-recovery';
    const backupRecoveryPath = `stories/${backupRecoveryId}-take.mp4`;
    const backupRecoveryStory = { ...story, id: backupRecoveryId,
      media: { kind: 'file', relativePath: backupRecoveryPath } };
    fresh([backupRecoveryPath], [[backupName, JSON.stringify({ version: 2, stories: [backupRecoveryStory] })]],
      JSON.stringify({ version: 2, stories: [backupRecoveryStory] }));
    const beforeLostManifest = await launch();
    await beforeLostManifest.deleteStory(backupRecoveryId, owner, story.bookshelfId);
    const day29RemovalAt = new Date(Date.now() - 29 * 86400000).toISOString();
    await store.writeRemovalMarkers([{ id: backupRecoveryId, removedAt: day29RemovalAt }]);
    const deletedManifest = JSON.parse(await store.readManifest());
    await persistManifest(store, deletedManifest.stories.map(row => row.id === backupRecoveryId ? { ...row, removedAt: day29RemovalAt } : row),
      [], undefined, deletedManifest.stories);
    assert.ok(JSON.parse(await store.readManifest()).stories[0].removedAt,
      'the live manifest records the soft delete before recovery');
    assert.equal(store.tombstones().includes(backupRecoveryId), false,
      'a soft-deleted Story id is never written to tombstones');
    files.delete(manifest);
    const afterLostManifest = await launch();
    const recoveredWithinWindow = await afterLostManifest.restoreOlderStories(story.bookshelfId);
    assert.equal(recoveredWithinWindow.restored, 0,
      'a pre-delete backup cannot resurrect a soft-deleted Story inside the 30-day window');
    const recoveredDeletedRecord = JSON.parse(await store.readManifest()).stories
      .find(row => row.id === backupRecoveryId);
    assert.ok(recoveredDeletedRecord?.removedAt,
      'backup recovery retains the Story as removed metadata, not as a live record');
    for (const viewer of [owner, { id: 'reader-test', role: 'reader' }]) {
      assert.equal(afterLostManifest.localStoryRepository.getStory(backupRecoveryId, viewer, story.bookshelfId), undefined,
        'a tombstoned Story stays unavailable to every viewer after backup recovery');
      assert.equal(afterLostManifest.localStoryRepository.listStories(story.bookshelfId, viewer)
        .some(row => row.id === backupRecoveryId), false,
      'a tombstoned Story is not re-added to any viewer’s live listing');
    }
    assert.deepEqual(afterLostManifest.localStoryRepository.listDeletedStories(owner).map(row => row.id), [backupRecoveryId],
      'the creator can still reach in-app Restore after backup recovery');
    assert.deepEqual(afterLostManifest.localStoryRepository.listDeletedStories({ id: 'reader-test', role: 'reader' }), [],
      'backup recovery does not expose the removed Story to another user');
    assert.deepEqual(store.removalMarkers(), [{ id: backupRecoveryId, removedAt: day29RemovalAt }],
      'backup recovery leaves the separate removal marker intact');
    assert.ok((await store.listCorruptBackups(true)).every(backup => !backup.json.includes(day29RemovalAt)),
      'manifest recovery copies never contain the separate removal marker timestamp');
    assert.ok(files.has(`document/${backupRecoveryPath}`),
      'backup recovery retains media during the original restore window');
    await afterLostManifest.restoreDeletedStory(backupRecoveryId, owner);
    assert.ok(afterLostManifest.localStoryRepository.getStory(backupRecoveryId, owner, story.bookshelfId),
      'only the creator’s in-app Restore makes the Story live again');
    assert.equal(store.removalMarkers().some(entry => entry.id === backupRecoveryId), false,
      'in-app Restore clears the removal marker after saving the live Story');

    const corruptMarkerId = 'local-soft-delete-corrupt-marker';
    const corruptMarkerStory = { ...story, id: corruptMarkerId, media: null };
    fresh([], [], JSON.stringify({ version: 2, stories: [corruptMarkerStory] }));
    files.set(removalMarkers, '{broken');
    const corruptMarkerLaunch = await launch();
    assert.equal(corruptMarkerLaunch.useLocalStories().needsCheck, true, 'a corrupt committed marker requires Repair');
    assert.equal(corruptMarkerLaunch.localStoryRepository.getStory(corruptMarkerId, owner, story.bookshelfId), undefined,
      'a Story is never shown live while the marker file is unreadable');
    assert.equal(store.tombstones().includes(corruptMarkerId), false,
      'reading a corrupt marker alone does not write a soft-delete tombstone');

    const failedMarkerId = 'local-soft-delete-marker-write-failed';
    const failedMarkerPath = `stories/${failedMarkerId}-take.mp4`;
    const failedMarkerStory = { ...story, id: failedMarkerId, media: { kind: 'file', relativePath: failedMarkerPath } };
    fresh([failedMarkerPath], [], JSON.stringify({ version: 2, stories: [failedMarkerStory] }));
    const beforeFailedMarker = await launch();
    const beforeFailedMarkerManifest = await store.readManifest();
    moveFaults.removalMarkerWrite = true;
    await assert.rejects(beforeFailedMarker.deleteStory(failedMarkerId, owner, story.bookshelfId), /Story removal marker write failed/);
    delete moveFaults.removalMarkerWrite;
    assert.equal(await store.readManifest(), beforeFailedMarkerManifest, 'failed marker writes leave the live manifest unchanged');
    assert.equal(beforeFailedMarker.localStoryRepository.getStory(failedMarkerId, owner, story.bookshelfId)?.id, failedMarkerId,
      'failed marker writes leave the Story live');
    assert.equal(store.tombstones().includes(failedMarkerId), false, 'failed marker writes never tombstone a soft-deleted Story');

    // A failed tombstone write keeps the hidden record and clip until startup can retry.
    const expiredId = 'local-soft-delete-expired';
    const expiredPath = `stories/${expiredId}-take.mp4`;
    const expired = { ...story, id: expiredId, media: { kind: 'file', relativePath: expiredPath },
      removedAt: new Date(Date.now() - 30 * 86400000 - 10).toISOString() };
    const expiredBackupStory = { ...expired };
    delete expiredBackupStory.removedAt;
    fresh([expiredPath], [[backupName, JSON.stringify({ version: 2, stories: [expiredBackupStory] })]],
      JSON.stringify({ version: 2, stories: [expired] }));
    files.set(removalMarkers, JSON.stringify([{ id: expiredId, removedAt: expired.removedAt }]));
    moveFaults.tombstoneWrite = true;
    const beforeTombstone = await launch();
    assert.ok(files.has(`document/${expiredPath}`), 'media remains when the tombstone write is interrupted');
    assert.ok(JSON.parse(await store.readManifest()).stories.some(row => row.id === expiredId),
      'the record remains durable until its tombstones can be committed');
    assert.equal(store.tombstones().includes(expiredId), false,
      'the Story is not purged before tombstones are durable');
    assert.equal(beforeTombstone.localStoryRepository.getStory(expiredId, owner, story.bookshelfId), undefined,
      'an expired soft delete stays hidden while cleanup retries');
    delete moveFaults.tombstoneWrite;
    events.length = 0;
    const afterTombstone = await launch();
    assert.equal(JSON.parse(await store.readManifest()).stories.some(row => row.id === expiredId), false);
    assert.equal(files.has(`document/${expiredPath}`), false, 'day-30 app startup purges the Story clip');
    assert.ok(store.tombstones().includes(expiredId));
    assert.ok(store.tombstones().includes(expiredPath));
    const tombstoneCommit = events.indexOf('move:tombstones.json.tmp');
    const mediaDelete = events.indexOf(`delete:${expiredPath.split('/').at(-1)}`);
    const markerClear = events.lastIndexOf('move:story-removals.json.tmp');
    assert.ok(tombstoneCommit >= 0 && tombstoneCommit < mediaDelete && mediaDelete < markerClear,
      'purge commits tombstones, removes media, then clears the removal marker');
    assert.equal(store.removalMarkers().some(marker => marker.id === expiredId), false);
    await assert.rejects(afterTombstone.restoreDeletedStory(expiredId, owner), /already restored, or is no longer available/,
      'restore is unavailable at day 30');
    files.delete(manifest);
    const afterExpiredManifestLoss = await launch();
    const recoveredAfterDay30 = await afterExpiredManifestLoss.restoreOlderStories(story.bookshelfId);
    assert.equal(recoveredAfterDay30.restored, 0, 'a pre-delete backup cannot resurrect a Story after day 30');
    assert.equal(JSON.parse(await store.readManifest()).stories.some(row => row.id === expiredId), false);
    assert.equal(afterExpiredManifestLoss.localStoryRepository.getStory(expiredId, owner, story.bookshelfId), undefined);
    assert.equal(afterExpiredManifestLoss.localStoryRepository.listStories(story.bookshelfId, owner)
      .some(row => row.id === expiredId), false);
    assert.equal(files.has(`document/${expiredPath}`), false, 'day-30 purge removes media after its tombstone is durable');

    const lostExpiredId = 'local-soft-delete-lost-after-day-30';
    const lostExpiredPath = `stories/${lostExpiredId}-take.mp4`;
    const lostExpiredStory = { ...story, id: lostExpiredId,
      media: { kind: 'file', relativePath: lostExpiredPath } };
    const lostExpiredAt = new Date(Date.now() - 30 * 86400000 - 10).toISOString();
    fresh([lostExpiredPath], [[backupName, JSON.stringify({ version: 2, stories: [lostExpiredStory] })]], null);
    files.set(removalMarkers, JSON.stringify([{ id: lostExpiredId, removedAt: lostExpiredAt }]));
    assert.deepEqual(store.removalMarkers(), [{ id: lostExpiredId, removedAt: lostExpiredAt }], 'the expired removal marker is readable before backup recovery');
    const beforeExpiredBackupRestore = await launch();
    const expiredBackupRestore = await beforeExpiredBackupRestore.restoreOlderStories(story.bookshelfId);
    assert.equal(expiredBackupRestore.restored, 0, 'an expired removal marker prevents backup restoration after manifest loss');
    assert.equal(beforeExpiredBackupRestore.localStoryRepository.getStory(lostExpiredId, owner, story.bookshelfId), undefined);
    assert.equal(beforeExpiredBackupRestore.localStoryRepository.listDeletedStories(owner)
      .some(row => row.id === lostExpiredId), false);
    assert.equal(files.has(`document/${lostExpiredPath}`), false,
      'expired backup recovery tombstones and purges retained media after day 30');
    assert.ok(store.tombstones().includes(lostExpiredPath),
      'the retained media path is tombstoned before backup-recovery purge');
    assert.equal(store.tombstones().includes(lostExpiredId), true, 'expired removal recovery tombstones the Story id');
    assert.equal(store.removalMarkers().some(marker => marker.id === lostExpiredId), false,
      'expired backup recovery clears the marker only after tombstone-first purge');

    const expiredDraftId = 'local-soft-delete-draft-expired';
    const expiredDraftPath = `stories/${expiredDraftId}-take.mp4`;
    const expiredDraft = { ...story, id: expiredDraftId, state: 'draft',
      createdAt: new Date(Date.now() - 14 * 86400000 - 10).toISOString(),
      removedAt: new Date(Date.now() - 86400000).toISOString(),
      media: { kind: 'file', relativePath: expiredDraftPath } };
    fresh([expiredDraftPath], [], JSON.stringify({ version: 2, stories: [expiredDraft] }));
    files.set(removalMarkers, JSON.stringify([{ id: expiredDraftId, removedAt: expiredDraft.removedAt }]));
    await launch();
    assert.equal(JSON.parse(await store.readManifest()).stories.some(row => row.id === expiredDraftId), false,
      'a removed draft purges at its earlier 14-day draft expiry');
    assert.equal(files.has(`document/${expiredDraftPath}`), false);

    // A crash after tombstone commit but before clip deletion replays the same journal.
    const replayId = 'local-soft-delete-replay';
    const replayPath = `stories/${replayId}-take.mp4`;
    const replayStory = { ...expired, id: replayId, media: { kind: 'file', relativePath: replayPath } };
    fresh([replayPath], [], JSON.stringify({ version: 2, stories: [replayStory] }));
    deleteFaults.add(`${replayId}-take.mp4`);
    await launch();
    assert.ok(store.tombstones().includes(replayId) && store.tombstones().includes(replayPath),
      'the day-30 tombstone is durable before clip deletion');
    assert.ok(files.has(`document/${replayPath}`), 'clip deletion may safely retry after a crash');
    deleteFaults.clear();
    await launch();
    assert.equal(files.has(`document/${replayPath}`), false, 'startup replays the pending clip deletion');

    // An old recovery archive cannot bring a removed Story back after its cutoff.
    const staleBackupStory = { ...story, id: 'local-soft-delete-backup',
      media: { kind: 'file', relativePath: 'stories/local-soft-delete-backup-take.mp4' },
      removedAt: new Date(Date.now() - 31 * 86400000).toISOString() };
    fresh([], [[backupName, JSON.stringify([staleBackupStory])]], JSON.stringify({ version: 2, stories: [] }));
    const restored = await restoreFromNewestBackup(store, [], Date.now(), story.bookshelfId);
    assert.equal(restored.restored, 0, 'backup restore does not resurrect a Story after removedAt plus 30 days');
    assert.equal(JSON.parse(await store.readManifest()).stories.some(row => row.id === staleBackupStory.id), false);
  }
  const pending = { draftId: valid.id, readerId: valid.readerId, bookshelfId: valid.bookshelfId, cacheFileName: 'take.mov', durationMs: 1234, createdAt: valid.createdAt };
  {
    fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [{ ...valid, state: 'draft' }] }));
    const next = await launch();
    moveFaults.tombstoneWrite = true;
    events.length = 0;
    await assert.rejects(next.discardDraft(valid.id), /Tombstone write failed/);
    assert.equal(files.get('document/' + valid.media.relativePath), 'clip');
    assert.equal(events.includes('delete:local-test-take.mp4'), false);
    delete moveFaults.tombstoneWrite;
  }
  {
    fresh();
    const next = await launch();
    const draft = await next.createDraft(valid.readerId, valid.bookshelfId);
    files.set(uri, 'synthetic-clip');
    events.length = 0;
    await next.saveDraftClip(draft.id, { sourceUri: uri }, 1234);
    const move = events.indexOf('move:take.mov');
    assert.ok(events.indexOf('move:pending-take.json.tmp') < move);
    assert.equal(events.slice(0, move).filter(event => event === 'move:pending-take.json.tmp').length, 2);
    assert.ok(move < events.indexOf('move:manifest.json.tmp'));
    assert.ok(events.indexOf('move:manifest.json.tmp') < events.lastIndexOf('delete:pending-take.json'));
    assert.equal(next.useLocalStories().pendingTake, null);
    assert.equal(files.has(marker), false);
  }
  for (const stage of ['cache', 'temporary', 'imported', 'commit-fails', 'committed']) {
    fresh([], [], JSON.stringify({ version: 1, stories: [{ ...valid, state: 'draft', media: null }] }));
    files.set(uri, 'synthetic-clip');
    await store.writePendingTake(pending);
    assert.equal(JSON.parse(files.get(marker)).cacheFileName, 'take.mov');
    let imported;
    if (stage === 'temporary') {
      moveFaults.clipPromotion = true;
      await assert.rejects(store.moveClipIn(uri, valid.id), /Clip move interrupted/);
      imported = store.readPendingTake().importPath;
      assert.ok(files.has('document/' + imported + '.tmp'));
    } else if (stage !== 'cache') imported = await store.moveClipIn(uri, valid.id);
    if (stage === 'committed') await store.writeManifest(JSON.stringify({ version: 1, stories: [{ ...valid, state: 'draft', durationMs: 1234, media: { kind: 'file', relativePath: imported } }] }));
    if (stage === 'commit-fails') moveFaults.manifestWrite = true;
    if (stage === 'cache') { // The app's cache root can change between launches.
      Paths.cache.uri = 'cache-relaunch';
      files.set('cache-relaunch/Camera/take.mov', files.get(uri));
      files.delete(uri);
    }
    events.length = 0;
    const next = await launch();
    const snapshot = next.useLocalStories();
    assert.equal(snapshot.loadError, false);
    assert.equal(events.some(event => /^delete:.*\.(mov|mp4)(\.tmp)?$/.test(event)), false);
    if (stage === 'commit-fails') {
      assert.deepEqual(snapshot.pendingTake, store.readPendingTake());
      assert.equal(snapshot.pendingTake.draftId, valid.id);
      assert.ok(files.has(marker));
      assert.equal(files.has('document/' + imported), true);
      delete moveFaults.manifestWrite;
      await snapshot.retryPendingTake();
    } else {
      assert.equal(snapshot.pendingTake, null, `${stage}: startup imports the committed take and clears its marker`);
      assert.equal(files.has(marker), false);
      assert.equal(files.has(marker + '.tmp'), false);
    }
    const saved = next.getActiveDraft(valid.readerId, valid.bookshelfId);
    assert.equal(saved.id, valid.id);
    assert.equal(saved.durationMs, 1234);
    assert.equal(files.get('document/' + saved.media.relativePath), 'synthetic-clip');
    assert.equal(next.useLocalStories().pendingTake, null);
    assert.equal(files.has(marker), false);
    Paths.cache.uri = 'cache';
  }
  for (const imported of [false, true]) {
    fresh();
    files.set(uri, 'synthetic-clip');
    await store.writePendingTake(pending);
    if (imported) await store.moveClipIn(uri, valid.id);
    moveFaults.manifestWrite = true;
    const next = await launch(); // Failed recovery must still offer discard after storage recovers.
    delete moveFaults.manifestWrite;
    await next.useLocalStories().discardPendingTake();
    assert.equal(files.has(uri), false);
    assert.equal(files.has(marker), false);
    assert.equal(store.listClipPaths().length, 0);
    assert.ok(store.tombstones().includes(valid.id));
  }
  // Discarding a failed Record Again take keeps the previously saved draft and clip.
  for (const stage of ['cache', 'temporary', 'imported']) {
    const draft = { ...valid, state: 'draft', durationMs: 900 };
    fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [draft] }));
    const next = await launch();
    await next.createDraft(valid.readerId, valid.bookshelfId, { reuseExistingDraft: true });
    files.set(uri, 'new clip');
    await next.rememberPendingRecording(valid.id, uri, pending.durationMs);
    if (stage === 'temporary') moveFaults.clipPromotion = true;
    if (stage === 'imported') moveFaults.manifestWrite = true;
    if (stage !== 'cache') await assert.rejects(next.retryPendingTake());
    delete moveFaults.manifestWrite;
    const take = store.readPendingTake();
    // A failed move can leave both source and destination candidates behind.
    files.set(uri, 'new clip');
    if (take.importPath) {
      files.set('document/' + take.importPath, 'new clip');
      files.set('document/' + take.importPath + '.tmp', 'new clip');
    }
    events.length = 0;
    await next.discardPendingTake();
    assert.deepEqual(withoutChecksums([next.getActiveDraft(valid.readerId, valid.bookshelfId)]), withoutChecksums([draft]));
    assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), [draft]);
    assert.equal(files.get('document/' + valid.media.relativePath), 'clip');
    assert.equal(events.includes('delete:local-test-take.mp4'), false);
    assert.deepEqual(store.tombstones(), take.importPath ? [take.importPath] : []);
    assert.equal(files.has(uri), false);
    assert.equal(files.has(marker), false);
    assert.equal(next.useLocalStories().pendingTake, null);
    if (take.importPath) {
      assert.equal(files.has('document/' + take.importPath), false);
      assert.equal(files.has('document/' + take.importPath + '.tmp'), false);
    }
    const relaunched = await launch();
    assert.deepEqual(relaunched.getActiveDraft(valid.readerId, valid.bookshelfId), draft);
    assert.equal(files.get('document/' + valid.media.relativePath), 'clip');
  }
  // Leaving a re-record keeps the original take through countdown, before the first segment, and after replacement segments are durable.
  for (const stage of ['countdown-leave', 'discard-before-first-segment']) {
    const draft = { ...valid, state: 'draft', durationMs: 900 };
    fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [draft] }));
    files.set(`document/${valid.media.relativePath}`, 'last good take');
    const next = await launch();
    await next.createDraft(valid.readerId, valid.bookshelfId, { reuseExistingDraft: true });
    if (stage === 'discard-before-first-segment') {
      files.set(uri, 'unfinished replacement');
      await next.rememberPendingRecording(valid.id, uri, pending.durationMs, { replaceExistingMedia: true });
    }
    await next.discardPendingTake();
    await next.discardDraftReplacement(valid.id);
    assert.equal(files.get(`document/${valid.media.relativePath}`), 'last good take', stage);
    assert.deepEqual(JSON.parse(files.get(manifest)).stories[0].media, draft.media, stage);
    assert.equal(files.has(uri), false, `${stage}: unsaved camera media is removed`);
  }
  {
    const draft = { ...valid, state: 'draft', durationMs: 900 };
    fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [draft] }));
    files.set(`document/${valid.media.relativePath}`, 'last good take');
    const next = await launch();
    await next.createDraft(valid.readerId, valid.bookshelfId, { reuseExistingDraft: true });
    files.set(uri, 'replacement segment one');
    await next.rememberPendingRecording(valid.id, uri, 3000, { replaceExistingMedia: true });
    await next.retryPendingTake();
    const firstSegment = next.getActiveDraft(valid.readerId, valid.bookshelfId).media.relativePath;
    const secondUri = 'cache/Camera/second-segment.mov';
    files.set(secondUri, 'replacement segment two');
    await next.rememberPendingRecording(valid.id, secondUri, 2500, { replaceExistingMedia: false });
    await next.retryPendingTake();
    const replacing = next.getActiveDraft(valid.readerId, valid.bookshelfId);
    assert.deepEqual(replacing.media.kind, 'segments');
    assert.deepEqual(replacing.previousMedia, draft.media);
    const replacementPaths = replacing.media.relativePaths;
    assert.ok(files.has(`document/${firstSegment}`));
    await next.discardPendingTake();
    await next.discardDraftReplacement(valid.id);
    const restored = next.getActiveDraft(valid.readerId, valid.bookshelfId);
    assert.deepEqual(restored.media, draft.media);
    assert.equal(restored.durationMs, draft.durationMs);
    assert.equal(restored.previousMedia, undefined);
    assert.equal(files.get(`document/${valid.media.relativePath}`), 'last good take');
    for (const path of replacementPaths) assert.equal(files.has(`document/${path}`), false);
    assert.deepEqual(JSON.parse(files.get(manifest)).stories[0].media, draft.media);
  }
  // Missing cache and import candidates must not leave recording blocked on launch.
  for (const importPath of [undefined, 'stories/local-test-lost.mp4']) for (const saved of [false, true]) {
    const draft = { ...valid, state: 'draft', media: saved ? valid.media : null };
    fresh(saved ? [valid.media.relativePath] : [], [], JSON.stringify({ version: 1, stories: [draft] }));
    await store.writePendingTake({ ...pending, importPath });
    const messages = [], previousInfo = console.info;
    let next;
    try {
      globalThis.__DEV__ = true;
      console.info = (...args) => messages.push(args);
      next = await launch();
    } finally {
      console.info = previousInfo;
      globalThis.__DEV__ = false;
    }
    assert.equal(next.useLocalStories().hydrated, true);
    assert.equal(next.useLocalStories().loadError, false);
    assert.equal(next.useLocalStories().pendingTake, null);
    assert.equal(files.has(marker), false);
    assert.equal(files.has(marker + '.tmp'), false);
    assert.ok(messages.some(args => args.length === 2 && args[0] === '[local-stories] pending dropped' && args[1] === valid.id));
    await assert.doesNotReject(next.createDraft(valid.readerId, valid.bookshelfId, saved ? { reuseExistingDraft: true } : undefined));
  }
  // Eiko: an already quarantined marker protects an old cache take on both launches.
  {
    fresh();
    files.set(marker + '.bad-eiko', '{broken');
    files.set(uri, 'old unfinished take');
    modificationTimes.set(uri, Date.now() - 11 * 60 * 1000);
    for (let attempt = 0; attempt < 2; attempt++) {
      events.length = 0;
      const next = await launch();
      assert.equal(next.useLocalStories().loadError, false);
      assert.equal(next.useLocalStories().pendingTakeNeedsCheck, true);
      assert.equal(files.get(uri), 'old unfinished take');
      assert.equal(events.includes('delete:take.mov'), false);
    }
  }
  // A recent unmarked take uses the same durable check and recovery actions.
  for (const action of ['recover', 'dismiss']) {
    fresh();
    const startedAt = Date.now();
    files.set(uri, 'unmarked take');
    lastModifiedTimes.set(uri, startedAt - 60 * 1000);
    files.set('cache/Camera/older.mp4', 'older clip');
    modificationTimes.set('cache/Camera/older.mp4', startedAt - 20 * 60 * 1000);
    const next = await launch();
    assert.equal(next.useLocalStories().loadError, false);
    assert.equal(next.useLocalStories().pendingTakeNeedsCheck, true);
    assert.equal(next.useLocalStories().pendingTake, null);
    assert.equal(files.get(uri), 'unmarked take');
    assert.equal(events.some(event => /^delete:.*\.(mov|mp4)$/.test(event)), false);
    if (action === 'recover') {
      await next.recoverPendingTake(valid.bookshelfId);
      const [record] = next.listRecoveredRecordings();
      assert.equal(record.readerId, 'unknown-reader');
      assert.equal(record.recovered, true);
      assert.equal(files.get('document/' + record.media.relativePath), 'unmarked take');
      assert.equal(next.useLocalStories().pendingTake, null);
      assert.equal(next.getActiveDraft(valid.readerId, valid.bookshelfId), undefined);
    } else {
      await next.dismissPendingTakeCheck();
      assert.equal(files.get(uri), 'unmarked take');
      const relaunched = await launch();
      assert.equal(relaunched.useLocalStories().pendingTakeNeedsCheck, false);
      assert.equal(relaunched.useLocalStories().pendingTake, null);
      assert.equal(files.get(uri), 'unmarked take');
      const realNow = Date.now;
      try {
        Date.now = () => startedAt + 11 * 60 * 1000;
        const olderLaunch = await launch();
        assert.equal(olderLaunch.useLocalStories().pendingTakeNeedsCheck, false);
        assert.equal(files.has(uri), false);
      } finally { Date.now = realNow; }
    }
    assert.equal(next.useLocalStories().pendingTakeNeedsCheck, false);
  }
  // An unresolved young take stays protected after it ages past the sweep cutoff.
  {
    fresh();
    const startedAt = Date.now();
    files.set(uri, 'unmarked take');
    modificationTimes.set(uri, startedAt);
    await launch();
    const realNow = Date.now;
    try {
      Date.now = () => startedAt + 11 * 60 * 1000;
      const relaunched = await launch();
      assert.equal(relaunched.useLocalStories().pendingTakeNeedsCheck, true);
      assert.equal(files.get(uri), 'unmarked take');
    } finally { Date.now = realNow; }
  }
  // Failed dismissal persistence keeps the incident and every take protected.
  {
    fresh();
    files.set(uri, 'unmarked take');
    modificationTimes.set(uri, Date.now());
    const next = await launch();
    moveFaults.cameraDismissalWrite = true;
    await assert.rejects(next.dismissPendingTakeCheck(), /Dismissal write failed/);
    const relaunched = await launch();
    assert.equal(relaunched.useLocalStories().pendingTakeNeedsCheck, true);
    assert.equal(files.get(uri), 'unmarked take');
    assert.equal(events.includes('delete:take.mov'), false);
    delete moveFaults.cameraDismissalWrite;
    await relaunched.dismissPendingTakeCheck();
    assert.equal((await launch()).useLocalStories().pendingTakeNeedsCheck, false);
  }
  // Both atomic-write candidates retain incidents, including videos that have since aged.
  {
    fresh();
    const check = 'document/stories/camera-cache-needs-check.json';
    files.set(check, JSON.stringify(['first.mov']));
    files.set(check + '.tmp', JSON.stringify(['first.mov', 'take.mov']));
    files.set('cache/Camera/first.mov', 'first take');
    files.set(uri, 'second take');
    modificationTimes.set('cache/Camera/first.mov', Date.now() - 12 * 60 * 1000);
    modificationTimes.set(uri, Date.now() - 11 * 60 * 1000);
    const next = await launch();
    assert.equal(next.useLocalStories().pendingTakeNeedsCheck, true);
    assert.equal(files.get('cache/Camera/first.mov'), 'first take');
    assert.equal(files.get(uri), 'second take');
    await next.recoverPendingTake(valid.bookshelfId);
    const recordings = next.listRecoveredRecordings();
    assert.equal(recordings.length, 2);
    assert.ok(recordings.every(record => record.recovered && record.readerId === 'unknown-reader'));
    assert.deepEqual(new Set(recordings.map(record => files.get('document/' + record.media.relativePath))), new Set(['first take', 'second take']));
    assert.equal(store.readPendingTake(), null);
    assert.equal(next.useLocalStories().pendingTakeNeedsCheck, false);
    assert.equal(files.has(check), false);
    assert.equal(files.has(check + '.tmp'), false);
  }
  // Quarantine protects nested camera videos as well as videos in Camera itself.
  {
    fresh();
    files.set(marker + '.bad-nested', '{broken');
    files.set('cache/Camera/nested/old.mp4', 'nested old take');
    files.set(uri, 'young take');
    lastModifiedTimes.set(uri, Date.now());
    const next = await launch();
    await next.recoverPendingTake(valid.bookshelfId);
    assert.deepEqual(new Set(next.listRecoveredRecordings().map(record => files.get('document/' + record.media.relativePath))), new Set(['nested old take', 'young take']));
    assert.equal(files.has('cache/Camera/nested/old.mp4'), false);
    assert.equal(next.useLocalStories().pendingTakeNeedsCheck, false);
    assert.ok(validPendingTake({ ...pending, cacheFileName: 'nested/old.mp4' }));
    assert.equal(validPendingTake({ ...pending, cacheFileName: '../outside.mp4' }), false);
    assert.equal(validPendingTake({ ...pending, cacheFileName: 'nested/../outside.mp4' }), false);
  }
  // Quarantined markers protect the cache on every fresh process, not only retryLoad.
  for (const names of [[marker], [marker + '.tmp'], [marker, marker + '.tmp']]) {
    fresh();
    const cache = ['cache/Camera/old.mov', 'cache/Camera/nested/old.mp4'];
    for (const path of cache) files.set(path, 'camera clip');
    for (const name of names) files.set(name, '{broken:' + name);
    events.length = 0;
    const next = await launch();
    const snapshot = next.useLocalStories();
    assert.equal(snapshot.hydrated, true);
    assert.equal(snapshot.loadError, false);
    assert.equal(snapshot.pendingTake, null);
    assert.equal(snapshot.pendingTakeNeedsCheck, true);
    for (const name of names) {
      assert.equal(files.has(name), false);
      const aside = [...files.keys()].find(path => path.startsWith(name + '.bad-'));
      assert.ok(aside);
      assert.equal(files.get(aside), '{broken:' + name);
    }
    await next.retryLoad();
    assert.equal(next.useLocalStories().pendingTakeNeedsCheck, true);
    for (let attempt = 0; attempt < 2; attempt++) {
      const relaunched = await launch();
      assert.equal(relaunched.useLocalStories().pendingTakeNeedsCheck, true);
      assert.equal(relaunched.useLocalStories().loadError, false);
    }
    assert.equal(events.some(event => /^delete:.*\.(mov|mp4)$/.test(event)), false);
    for (const path of cache) assert.equal(files.get(path), 'camera clip');
    await assert.doesNotReject(next.createDraft(valid.readerId, valid.bookshelfId));
  }
  const pendingBadFiles = () => [...files.keys()].filter(path => /\/pending-take\.json(?:\.tmp)?\.bad-/.test(path));
  for (const action of ['recover', 'dismiss']) {
    fresh();
    // Even a nonnumeric quarantine suffix must keep the protection across launches.
    files.set(marker + '.bad-retained', '{broken');
    files.set(marker + '.tmp.bad-1', '{broken temporary');
    files.set('cache/Camera/old.mov', 'older take');
    files.set(uri, 'newest take');
    files.set('cache/Camera/empty.mp4', '');
    files.set('cache/Camera/photo.jpg', 'photo');
    modificationTimes.set('cache/Camera/old.mov', now - 2000000);
    lastModifiedTimes.set(uri, now - 1000000);
    lastModifiedTimes.set('cache/Camera/empty.mp4', now);
    lastModifiedTimes.set('cache/Camera/photo.jpg', now);
    const next = await launch();
    assert.equal(next.useLocalStories().pendingTakeNeedsCheck, true);
    events.length = 0;
    if (action === 'recover') {
      await next.useLocalStories().recoverPendingTake(valid.bookshelfId);
      const recordings = next.listRecoveredRecordings();
      assert.equal(recordings.length, 2);
      assert.equal(new Set(recordings.map(record => record.id)).size, 2);
      assert.ok(recordings.every(record => record.recovered && record.readerId === 'unknown-reader' && record.bookshelfId === valid.bookshelfId));
      assert.deepEqual(new Set(recordings.map(record => files.get('document/' + record.media.relativePath))), new Set(['older take', 'newest take']));
      assert.equal(next.useLocalStories().pendingTake, null);
      assert.equal(next.getActiveDraft(valid.readerId, valid.bookshelfId), undefined);
      assert.ok(events.indexOf('move:manifest.json.tmp') < events.indexOf('delete:pending-take.json.bad-retained'));
    } else {
      await next.useLocalStories().dismissPendingTakeCheck();
      assert.equal(store.readPendingTake(), null);
    }
    assert.equal(next.useLocalStories().pendingTakeNeedsCheck, false);
    assert.deepEqual(pendingBadFiles(), []);
    assert.equal(files.has(uri), action === 'dismiss');
    assert.equal(events.some(event => /^delete:.*\.(mov|mp4)$/.test(event)), action === 'recover');
    await launch();
    assert.equal(files.has('cache/Camera/old.mov'), false); // Sweeping is re-enabled only after removing quarantine.
    assert.equal(files.has(uri), false);
  }
  for (const failure of ['no video', 'marker write', 'clip copy', 'clip promotion', 'manifest write']) {
    fresh();
    files.set(marker + '.bad-1', '{broken');
    if (failure !== 'no video') files.set(uri, 'camera clip');
    const next = await launch();
    if (failure === 'marker write') moveFaults.recoveryWrite = true;
    if (failure === 'clip copy') moveFaults.clipCopy = true;
    if (failure === 'clip promotion') moveFaults.clipPromotion = true;
    if (failure === 'manifest write') moveFaults.manifestWrite = true;
    await assert.rejects(next.recoverPendingTake(valid.bookshelfId));
    assert.ok(pendingBadFiles().includes(marker + '.bad-1'));
    assert.equal(next.useLocalStories().pendingTakeNeedsCheck, true);
    const relaunched = await launch();
    assert.equal(relaunched.useLocalStories().pendingTakeNeedsCheck, true);
    if (failure !== 'no video') assert.equal(files.get(uri), 'camera clip');
    delete moveFaults.recoveryWrite;
    delete moveFaults.clipCopy;
    delete moveFaults.manifestWrite;
    // Retry an interrupted recovery using the marker it already wrote.
    files.set(uri, 'camera clip');
    await relaunched.recoverPendingTake(valid.bookshelfId);
    assert.deepEqual(pendingBadFiles(), []);
    assert.equal(store.readPendingTake(), null);
    const [record] = relaunched.listRecoveredRecordings();
    assert.equal(record.recovered, true);
    assert.equal(record.readerId, 'unknown-reader');
    assert.equal(files.get('document/' + record.media.relativePath), 'camera clip');
  }
  // Every protected video is recovered, including old .bad-protected videos outside
  // the young-file list. Recovery and a relaunch preserve the Reader's saved draft.
  for (const namedReader of [false, true]) {
    const draft = { ...valid, state: 'draft' };
    fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [draft] }));
    files.set(marker + '.bad-owner', namedReader ? JSON.stringify({
      ...pending, durationMs: 'unreadable', createdAt: new Date(now - 90 * 86400000).toISOString(),
    }) : '{broken');
    files.set(uri, 'old protected take');
    modificationTimes.set(uri, Date.now() - 3600000);
    files.set('cache/Camera/young.mp4', 'young unmarked take');
    lastModifiedTimes.set('cache/Camera/young.mp4', Date.now());
    let next = await launch();
    await next.recoverPendingTake(valid.bookshelfId);
    const recordings = next.listRecoveredRecordings();
    assert.equal(recordings.length, 2);
    const owned = recordings.find(record => files.get('document/' + record.media.relativePath) === 'old protected take');
    assert.equal(owned.readerId, namedReader ? valid.readerId : 'unknown-reader');
    assert.equal(recordings.find(record => record !== owned).readerId, 'unknown-reader');
    assert.deepEqual(withoutChecksums([next.getActiveDraft(valid.readerId, valid.bookshelfId)]), withoutChecksums([draft]));
    assert.equal(files.get('document/' + valid.media.relativePath), 'clip');
    next = await launch();
    assert.deepEqual(new Set(withoutChecksums(next.listRecoveredRecordings())), new Set(withoutChecksums(recordings)));
    assert.deepEqual(withoutChecksums([next.getActiveDraft(valid.readerId, valid.bookshelfId)]), withoutChecksums([draft]));
    assert.equal(files.get('document/' + valid.media.relativePath), 'clip');
    await assert.rejects(next.createDraft(valid.readerId, valid.bookshelfId), next.DraftExistsError);
    assert.deepEqual(withoutChecksums([await next.createDraft(valid.readerId, valid.bookshelfId, { reuseExistingDraft: true })]), withoutChecksums([draft]));
    await assert.rejects(next.keepRecoveredRecording(owned.id, 'different-reader'), /Only the assigned Reader/);
    await assert.rejects(next.finishDraft(owned.id, 'different-reader'), /Only the assigned Reader/);
    // With no ordinary draft, assigned recovered recordings must not cause refusal.
    await next.discardDraft(draft.id);
    const created = await next.createDraft(valid.readerId, valid.bookshelfId);
    await next.saveDraftClip(created.id, { sampleKey: 'sample-recording' }, 1000);
    next = await launch();
    assert.equal(next.getActiveDraft(valid.readerId, valid.bookshelfId).id, created.id);
    assert.deepEqual(new Set(withoutChecksums(next.listRecoveredRecordings())), new Set(withoutChecksums(recordings)));
    const realNow = Date.now;
    try {
      Date.now = () => now + 100 * 86400000;
      next = await launch();
      assert.deepEqual(new Set(withoutChecksums(next.listRecoveredRecordings())), new Set(withoutChecksums(recordings)));
      for (const record of recordings) assert.ok(files.has('document/' + record.media.relativePath));
    } finally { Date.now = realNow; }
  }
  {
    const draft = { ...valid, readerId: 'unknown-reader', state: 'draft', durationMs: 900 };
    fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [draft] }));
    const recoveredPath = 'stories/local-test-recovered.mp4';
    files.set(marker + `.bad-recovery-${valid.id}`, JSON.stringify({
      ...pending, readerId: 'unknown-reader', replaceExistingMedia: true, importPath: recoveredPath,
    }));
    files.set(uri, 'recovered replacement take');
    const next = await launch();
    await next.recoverPendingTake(valid.bookshelfId);
    const updated = JSON.parse(files.get(manifest)).stories.find(record => record.id === valid.id);
    assert.equal(updated.recovered, undefined, 'recovery does not mark an existing draft as recovered');
    assert.equal(updated.restoredAt, undefined, 'recovery does not give an existing draft an expiry exemption');
    assert.deepEqual(updated.previousMedia, draft.media, 'the prior take stays available on a recovered replacement');
    const realNow = Date.now;
    try {
      Date.now = () => now + 15 * 86400000;
      await next.cleanupExpiredDrafts();
      assert.equal(JSON.parse(files.get(manifest)).stories.some(record => record.id === valid.id), false,
        'recovering a replacement does not exempt a never-finished draft from expiry');
      for (const path of [draft.media.relativePath, recoveredPath]) {
        assert.equal(files.has(`document/${path}`), false, 'draft expiry releases both takes');
        assert.ok(store.tombstones().includes(path));
      }
    } finally { Date.now = realNow; }
  }
  // A failure midway through a batch is resumed without duplicating its first draft.
  for (const handled of ['retry', 'discard', 'add']) {
    fresh();
    files.set(marker + '.bad-batch', JSON.stringify({ cacheFileName: 'first.mp4', readerId: valid.readerId }));
    files.set('cache/Camera/first.mp4', 'first');
    files.set('cache/Camera/second.mp4', 'second');
    const next = await launch();
    const unsubscribe = next.subscribeLocalStories(() => {
      if (next.listRecoveredRecordings().length === 1) moveFaults.manifestWrite = true;
    });
    await assert.rejects(next.recoverPendingTake(valid.bookshelfId), /Manifest write failed/);
    unsubscribe();
    assert.equal(next.listRecoveredRecordings().length, 1);
    const first = next.listRecoveredRecordings()[0];
    delete moveFaults.manifestWrite;
    if (handled === 'discard') await next.discardDraft(first.id);
    if (handled === 'add') await next.keepRecoveredRecording(first.id, valid.readerId);
    const relaunched = await launch();
    await relaunched.recoverPendingTake(valid.bookshelfId);
    assert.equal(relaunched.listRecoveredRecordings().length, handled === 'retry' ? 2 : 1);
    if (handled === 'retry') assert.deepEqual(withoutChecksums([relaunched.listRecoveredRecordings().find(record => record.id === first.id)]), withoutChecksums([first]));
    if (handled === 'add') assert.ok(relaunched.useLocalStories().repository.getStory(first.id, testParentViewer));
    const finalRecords = JSON.parse(files.get(manifest)).stories;
    assert.deepEqual(new Set(finalRecords.map(record => files.get('document/' + record.media.relativePath))), new Set(handled === 'discard' ? ['second'] : ['first', 'second']));
    assert.equal(relaunched.useLocalStories().pendingTakeNeedsCheck, false);
  }
  for (const action of ['retry', 'discard']) for (const relaunch of [false, true]) {
    fresh();
    const next = await launch();
    const draft = await next.createDraft(valid.readerId, valid.bookshelfId);
    files.set(uri, 'unsaved take');
    files.set('cache/Camera/stray.mp4', 'older clip');
    moveFaults.pendingWrite = true;
    await assert.rejects(next.rememberPendingRecording(draft.id, uri, pending.durationMs), /Pending write failed/);
    const flag = 'document/stories/pending-write-failed';
    assert.ok(files.has(flag));
    assert.equal(next.useLocalStories().pendingTakeWriteFailed, true);
    events.length = 0;
    const remembered = next.useLocalStories().pendingTake;
    assert.ok(validPendingTake(remembered));
    assert.equal(remembered.draftId, draft.id);
    let relaunched = next;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (relaunch) relaunched = await launch();
      assert.equal(relaunched.useLocalStories().pendingTakeWriteFailed, true);
      assert.deepEqual(relaunched.useLocalStories().pendingTake, remembered);
      assert.equal(relaunched.useLocalStories().loadError, false);
      assert.equal(files.get(uri), 'unsaved take');
      assert.ok(files.has('cache/Camera/stray.mp4'));
    }
    assert.equal(events.some(event => /^delete:.*\.(mov|mp4)$/.test(event)), false);
    // A retry that still cannot write its marker retains the warning and the clip.
    await assert.rejects(relaunched.retryPendingTake(), /Pending write failed/);
    assert.equal(relaunched.useLocalStories().pendingTakeWriteFailed, true);
    assert.equal(files.get(uri), 'unsaved take');
    delete moveFaults.pendingWrite;
    if (action === 'retry') await relaunched.retryPendingTake();
    else await relaunched.discardPendingTake(); // The UI obtains confirmation before calling this.
    assert.equal(files.has(flag), false);
    assert.equal(relaunched.useLocalStories().pendingTakeWriteFailed, false);
    assert.equal(relaunched.useLocalStories().pendingTake, null);
    assert.equal(files.has(uri), false);
    const saved = relaunched.getActiveDraft(valid.readerId, valid.bookshelfId);
    if (action === 'retry') assert.equal(files.get('document/' + saved.media.relativePath), 'unsaved take');
    else assert.equal(saved, undefined);
    const cleanLaunch = await launch();
    assert.equal(cleanLaunch.useLocalStories().pendingTakeWriteFailed, false);
    assert.equal(files.has('cache/Camera/stray.mp4'), false);
  }
  // A failed pending marker pauses camera-cache sweeping. Draft expiry,
  // duplicate cleanup and orphan cleanup still run on this launch and the next.
  {
    fresh();
    const next = await launch();
    const draft = await next.createDraft(valid.readerId, valid.bookshelfId);
    files.set(uri, 'unsaved take');
    files.set('cache/Camera/stray.mp4', 'camera orphan');
    moveFaults.pendingWrite = true;
    await assert.rejects(next.rememberPendingRecording(draft.id, uri, pending.durationMs));
    const expired = { ...valid, id: 'local-expired', state: 'draft', readerId: 'reader-other',
      createdAt: new Date(now - 30 * 86400000).toISOString(), updatedAt: new Date(now - 30 * 86400000).toISOString(),
      media: { kind: 'file', relativePath: 'stories/local-expired-take.mp4' } };
    const newer = { ...valid, id: 'local-newer', state: 'draft', readerId: 'reader-duplicate',
      updatedAt: new Date(now - 15 * 60 * 1000).toISOString(), media: { kind: 'file', relativePath: 'stories/local-newer-take.mp4' } };
    const duplicate = { ...newer, id: 'local-duplicate', updatedAt: new Date(now - 20 * 60 * 1000).toISOString(),
      media: { kind: 'file', relativePath: 'stories/local-duplicate-take.mp4' } };
    files.set(manifest, JSON.stringify({ version: 1, stories: [draft, expired, duplicate, newer] }));
    for (const record of [expired, newer, duplicate]) files.set('document/' + record.media.relativePath, 'clip');
    files.set('document/stories/orphan.mp4', 'story orphan');
    for (let attempt = 0; attempt < 2; attempt++) {
      const relaunched = await launch();
      assert.equal(relaunched.useLocalStories().pendingTakeWriteFailed, true);
      assert.equal(relaunched.useLocalStories().pendingTakeNeedsCheck, false);
      assert.equal(relaunched.useLocalStories().loadError, false);
      assert.deepEqual(new Set(JSON.parse(files.get(manifest)).stories.map(record => record.id)), new Set([draft.id, newer.id]));
      assert.equal(files.has('document/' + expired.media.relativePath), false);
      assert.equal(files.has('document/' + duplicate.media.relativePath), false);
      assert.ok(store.tombstones().includes(expired.id));
      assert.ok(store.tombstones().includes(expired.media.relativePath));
      assert.ok(store.tombstones().includes(duplicate.id));
      assert.ok(store.tombstones().includes(duplicate.media.relativePath));
      assert.equal(files.has('document/stories/orphan.mp4'), false);
      assert.ok(files.has('document/' + newer.media.relativePath));
      assert.equal(files.get(uri), 'unsaved take');
      assert.equal(files.get('cache/Camera/stray.mp4'), 'camera orphan');
    }
  }
  // Upgrade legacy flags without metadata through the same Retry/Discard actions.
  for (const action of ['retry', 'discard']) {
    const draft = { ...valid, state: 'draft' };
    fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [draft] }));
    files.set('document/stories/pending-write-failed', '1');
    files.set(uri, 'legacy unsaved');
    const next = await launch();
    assert.equal(next.useLocalStories().pendingTakeWriteFailed, true);
    assert.equal(next.useLocalStories().pendingTake, null);
    if (action === 'retry') await next.retryPendingTake(valid.bookshelfId);
    else await next.discardPendingTake();
    assert.equal(next.useLocalStories().pendingTakeWriteFailed, false);
    assert.equal(files.has('document/stories/pending-write-failed'), false);
    assert.equal(files.has(uri), false);
    assert.deepEqual(withoutChecksums([next.getActiveDraft(valid.readerId, valid.bookshelfId)]), withoutChecksums([draft]));
    assert.equal(files.get('document/' + valid.media.relativePath), 'clip');
    assert.equal(next.listRecoveredRecordings().length, action === 'retry' ? 1 : 0);
    if (action === 'retry') assert.equal(next.listRecoveredRecordings()[0].readerId, 'unknown-reader');
    assert.equal((await launch()).useLocalStories().pendingTakeWriteFailed, false);
  }
  // A recovered draft's pending marker cannot count as an ordinary active draft.
  {
    const recovered = { ...valid, state: 'draft', recovered: true };
    fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [recovered] }));
    files.set(uri, 'recovered take');
    await store.writePendingTake(pending);
    const next = await launch();
    const draft = await next.createDraft(valid.readerId, valid.bookshelfId);
    await next.retryPendingTake();
    await next.saveDraftClip(draft.id, { sampleKey: 'sample-recording' }, 1000);
    const relaunched = await launch();
    assert.equal(relaunched.getActiveDraft(valid.readerId, valid.bookshelfId).id, draft.id);
    assert.equal(relaunched.listRecoveredRecordings().length, 1);
    assert.equal(relaunched.listRecoveredRecordings()[0].id, recovered.id);
  }
  {
    fresh();
    files.set(uri, 'synthetic-clip');
    moveFaults.interrupted = true;
    await assert.rejects(store.writePendingTake(pending), /Move interrupted/);
    assert.ok(files.has(marker + '.tmp'));
    delete moveFaults.interrupted;
    const next = await launch();
    assert.equal(next.useLocalStories().pendingTake, null);
    const recovered = next.getActiveDraft(pending.readerId, pending.bookshelfId);
    assert.equal(recovered.id, pending.draftId);
    assert.equal(recovered.media.kind, 'file');
    assert.equal(files.get('document/' + recovered.media.relativePath), 'synthetic-clip');
    assert.equal(files.has(uri), false);
    assert.equal(files.has(marker + '.tmp'), false);
  }
  {
    // Earlier repository hydration has already swept the shared store once.
    const { localStore: store } = await import(`${pathToFileURL(join(directory, 'local-store.mjs'))}?camera-cache`);
    reset();
    for (const path of ['Camera/pending.mov', 'Camera/stray.mp4', 'Camera/nested/stray.MOV', 'Camera/photo.jpg', 'other/kept.mp4']) files.set('cache/' + path, 'synthetic');
    await store.writePendingTake({ ...pending, cacheFileName: 'pending.mov' });
    assert.equal(store.sweepCameraCache(), 2);
    assert.equal(files.has('cache/Camera/pending.mov'), true);
    assert.equal(files.has('cache/Camera/photo.jpg'), true);
    assert.equal(files.has('cache/other/kept.mp4'), true);
    files.set('cache/Camera/later.mp4', 'synthetic');
    assert.equal(store.sweepCameraCache(), undefined);
    assert.equal(files.has('cache/Camera/later.mp4'), true);
    store.clearPendingTake();
  }
  {
    const { localStore: store } = await import(`${pathToFileURL(join(directory, 'local-store.mjs'))}?young-camera-cache`);
    reset();
    const now = Date.now();
    const ages = [0, 599000, 601000, -1000];
    for (const age of ages) {
      const path = `cache/Camera/age-${age}.mov`;
      files.set(path, 'camera clip');
      modificationTimes.set(path, now - age);
    }
    const modern = 'cache/Camera/last-modified.mp4', fallback = 'cache/Camera/fallback.mp4';
    files.set(modern, 'camera clip');
    lastModifiedTimes.set(modern, now);
    files.set(fallback, 'camera clip');
    lastModifiedTimes.set(fallback, null);
    modificationTimes.set(fallback, now);
    assert.equal(store.sweepCameraCache(), 1);
    for (const age of ages) assert.equal(files.has(`cache/Camera/age-${age}.mov`), age < 600000);
    assert.equal(files.has(modern), true);
    assert.equal(files.has(fallback), true);
  }

  // Pending camera takes obey the same protection block as ordinary drafts,
  // including a relaunch halfway through importing a take.
  for (const corruptAfterLoad of [false, true]) for (const path of [protection, tombstones]) {
    for (const stage of ['cache', 'temporary', 'imported', 'committed']) {
      const draft = { ...valid, state: 'draft' };
      fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [draft] }));
      let next = corruptAfterLoad ? await launch() : undefined;
      files.set(uri, 'pending clip');
      files.set('cache/Camera/stray.mov', 'stray clip');
      if (next) await next.rememberPendingRecording(valid.id, uri, pending.durationMs);
      else await store.writePendingTake(pending);
      if (stage === 'temporary') {
        moveFaults.clipPromotion = true;
        await assert.rejects(store.moveClipIn(uri, valid.id), /Clip move interrupted/);
      } else if (stage !== 'cache') {
        const imported = await store.moveClipIn(uri, valid.id);
        if (stage === 'committed') await store.writeManifest(JSON.stringify({ version: 1, stories: [
          { ...draft, durationMs: pending.durationMs, media: { kind: 'file', relativePath: imported } },
        ] }));
      }
      const take = store.readPendingTake();
      const beforeManifest = files.get(manifest), beforeMarker = files.get(marker);
      const clips = [...files].filter(([name]) => /\.(mov|mp4)(\.tmp)?$/.test(name));
      files.set(path, '{broken');
      events.length = 0;
      next ??= await launch();
      await assert.doesNotReject(next.discardPendingTake());
      await assert.doesNotReject(next.retryPendingTake());
      store.deletePendingTakeFiles(take);
      store.deleteSource(uri);
      store.sweepCameraCache();
      await next.retryLoad();
      assert.equal(next.useLocalStories().loadError, false);
      assert.equal(next.useLocalStories().needsCheck, true);
      assert.deepEqual(next.useLocalStories().pendingTake, take);
      assert.equal(files.get(manifest), beforeManifest);
      assert.equal(files.get(marker), beforeMarker);
      for (const [name, contents] of clips) assert.equal(files.get(name), contents);
      assert.equal(events.some(event => /^delete:.*\.(mov|mp4)(\.tmp)?$/.test(event)), false);
      await next.repairProtection();
      assert.equal(next.useLocalStories().needsCheck, false);
      assert.equal(files.get(marker), beforeMarker);
      await next.discardPendingTake();
      assert.equal(next.useLocalStories().pendingTake, null);
      assert.equal(files.has(uri), false);
      assert.equal(files.has(marker), false);
      assert.equal(files.get(manifest), beforeManifest);
      const saved = JSON.parse(beforeManifest).stories[0];
      assert.deepEqual(next.getActiveDraft(valid.readerId, valid.bookshelfId), saved);
      assert.ok(files.has('document/' + saved.media.relativePath));
      assert.equal(store.tombstones().includes(valid.id), false);
      if (take.importPath) {
        assert.equal(files.has('document/' + take.importPath), stage === 'committed');
        assert.equal(files.has('document/' + take.importPath + '.tmp'), false);
      }
    }
  }

  // Native and web both retain resolved backups for future recovery.
  const { localStore: web } = await import(pathToFileURL(join(directory, 'local-store.web.mjs')));
  const webRepository = join(directory, 'local-story-repository.web.mjs');
  await writeFile(webRepository, (await readFile(join(directory, 'local-story-repository.mjs'), 'utf8'))
    .replaceAll("'./local-store.mjs'", "'./local-store.web.mjs'"));
  const webRepo = await import(pathToFileURL(webRepository));
  const key = 'familystory.localStories.v1';
  const webWriteFaults = new Set();
  const webFresh = () => {
    webWriteFaults.clear();
    const storage = Object.defineProperties({}, {
      getItem: { value(name) { return this[name] ?? null; } },
      setItem: { value(name, json) { this[name] = webWriteFaults.has(name) ? '{broken' : json; } },
      removeItem: { value(name) { delete this[name]; } },
    });
    globalThis.window = { localStorage: storage };
    return storage;
  };
  // Every skip-list writer applies the cap, retaining disk and manifest/pending ownership.
  for (const platform of ['native', 'web']) for (const writer of ['append', 'repair']) {
    const diskPath = 'stories/local-disk-take.mp4';
    const referenced = { ...valid, id: 'local-referenced', media: { kind: 'file', relativePath: 'stories/local-referenced-take.mp4' } };
    const unknown = { id: 'future-live', media: { relativePath: 'stories/future-live.mp4' } };
    const current = [referenced, unknown];
    const take = { ...pending, draftId: 'local-pending', importPath: 'stories/local-pending-take.mp4' };
    const required = [referenced.id, referenced.media.relativePath, unknown.id, unknown.media.relativePath];
    if (platform === 'native') required.push('local-disk', diskPath, take.draftId, take.importPath, take.importPath + '.tmp');
    const safe = Array.from({ length: 520 }, (_, index) => `local-gone-${index}`);
    const expected = [...required, ...safe.slice(-499), 'local-newest'];
    const target = platform === 'native' ? store : web;
    if (platform === 'native') {
      fresh([diskPath], [], JSON.stringify({ version: 1, stories: current }));
      await store.writePendingTake(take);
      files.set(tombstones, JSON.stringify([...required, ...safe]));
    } else {
      const storage = webFresh();
      storage[key] = JSON.stringify({ version: 1, stories: current });
      storage[`${key}.tombstones`] = JSON.stringify([...required, ...safe]);
    }
    if (writer === 'append') await target.appendTombstones(['local-newest']);
    else {
      if (platform === 'native') files.set(tombstones, JSON.stringify([...required, ...safe, 'local-newest']));
      else window.localStorage.setItem(`${key}.tombstones`, JSON.stringify([...required, ...safe, 'local-newest']));
      await target.repairProtection(current);
    }
    assert.deepEqual(target.tombstones(), expected);
    assert.equal(target.tombstones().length, 500 + required.length);
  }
  // More than 500 live paths are all retained, even when no recent history fits the cap.
  {
    const paths = Array.from({ length: 510 }, (_, index) => `stories/local-live-${index}-take.mp4`);
    fresh(paths);
    files.set(tombstones, JSON.stringify(paths));
    await store.appendTombstones(['local-newest']);
    assert.deepEqual(store.tombstones(), [...paths, 'local-newest']);
  }
  {
    const storage = webFresh();
    storage[`${key}.corrupt-123`] = backupJson([{ ...valid, media: { kind: 'sample', sampleKey: 'sample-recording' } }]);
    await web.disableSweep('test');
    await startFresh(web, []);
    assert.ok(storage[`${key}.corrupt-123`]);
    assert.equal((await loadManifest(web)).recoveryPending, true);
    await clean(web); await clean(web);
    assert.equal((await restoreFromNewestBackup(web, [], now, 'bookshelf-test')).restored, 1);
    assert.ok(storage[`${key}.corrupt-123`]);
    assert.equal(web.corruptBackupExists(), false);
    assert.equal(web.olderRecordingsBytes(new Set()), 0);
    await clean(web, false); await clean(web);
  }
  {
    const storage = webFresh();
    const sample = { ...valid, media: { kind: 'sample', sampleKey: 'sample-recording' } };
    storage[`${key}.corrupt-123`] = backupJson([sample]);
    storage[`${key}.corrupt-456`] = backupJson([sample, { invalid: true }]);
    assert.deepEqual(await restoreFromNewestBackup(web, [], now, 'bookshelf-test'), { restored: 1, carried: 1, unresolvedClips: 0, cleared: false });
    assert.ok(storage[`${key}.corrupt-123`]); // Unused older duplicate remains unresolved.
    assert.ok(storage[`${key}.corrupt-456`]); // Carried unknown data is not fully restored.
    assert.deepEqual((await web.listCorruptBackups()).map(backup => backup.name), [`${key}.corrupt-123`]);
    await clean(web, false); await clean(web);
    assert.deepEqual(JSON.parse(storage[key]).stories, [sample, { invalid: true }]);
  }
  {
    const storage = webFresh();
    await web.writeProtectedClips(['stories/missing.mp4']);
    assert.deepEqual(web.protectedClipPaths(), []);
    delete storage[`${key}.protected-clips`];
    assert.equal(web.sweepDisabled(), true);
    assert.deepEqual((await loadManifest(web)).records, []);
    await web.appendTombstones([valid.id]);
    storage[`${key}.corrupt-123`] = backupJson([{ ...valid, media: null }]);
    assert.equal((await restoreFromNewestBackup(web, [], now, 'bookshelf-test')).restored, 0);
  }
  {
    const storage = webFresh();
    const backedUp = 'stories/local-backup-take.mp4';
    storage[`${key}.corrupt-123`] = backupJson([{ id: 'local-backup', media: { relativePath: backedUp } }]);
    storage[`${key}.backups-resolved`] = JSON.stringify([`${key}.corrupt-123`]);
    await web.appendTombstones(['local-backup', backedUp, backedUp, 'local-gone', 'stories/local-gone-take.mp4', 'local-id-only', 'local-id-only']);
    assert.deepEqual(web.tombstones(), ['local-backup', backedUp, 'local-id-only']);
  }
  for (const name of ['tombstones', 'protected-clips']) {
    const storage = webFresh();
    const sample = { ...valid, state: 'draft', media: { kind: 'sample', sampleKey: 'sample-recording' } };
    const json = JSON.stringify({ version: 1, stories: [sample] });
    storage[key] = json;
    storage[`${key}.tombstones`] = '["local-previous"]';
    await webRepo.retryLoad();
    const badKey = `${key}.${name}`;
    storage[badKey] = '{broken'; // Corruption after hydration must also block actions.
    await assert.rejects(webRepo.discardDraft(valid.id), error => error instanceof NeedsCheckError && error.message === PROTECTION_CHECK_MESSAGE);
    await assert.doesNotReject(webRepo.saveDraftClip(valid.id, { sampleKey: 'sample-recording' }, 1000));
    await assert.doesNotReject(webRepo.restoreOlderStories(valid.bookshelfId));
    await assert.doesNotReject(webRepo.startFreshKeepingFiles());
    assert.equal(storage[key], json);
    assert.equal(webRepo.useLocalStories().needsCheck, true);
    assert.equal(webRepo.useLocalStories().loadError, false);
    assert.equal(web.sweepDisabled(), true);
    assert.equal(storage[badKey], undefined);
    const aside = Object.keys(storage).find(name => name.startsWith(badKey + '.bad-'));
    assert.ok(aside);
    assert.equal(storage[aside], '{broken');
    await webRepo.retryLoad();
    assert.equal(webRepo.useLocalStories().needsCheck, true);
    webWriteFaults.add(`${key}.protected-clips`);
    await assert.rejects(webRepo.repairProtection(), /Clip protection verification failed/);
    assert.equal(webRepo.useLocalStories().needsCheck, true);
    assert.equal(storage[key], json);
    webWriteFaults.clear();
    await webRepo.repairProtection();
    assert.equal(webRepo.useLocalStories().needsCheck, false);
    assert.deepEqual(web.protectedClipPaths(), []);
    assert.deepEqual(web.tombstones(), name === 'tombstones' ? [] : ['local-previous']);
    assert.equal(storage[aside], undefined);
    await webRepo.discardDraft(valid.id);
    assert.deepEqual(JSON.parse(storage[key]).stories, []);
    assert.ok(web.tombstones().includes(valid.id));
  }
  // Repair salvages all readable skip lists and absent ids from retained backups.
  // A failed tombstone write must retain every quarantine for the next attempt.
  for (const platform of ['native', 'web']) for (const badList of ['tombstones', 'protected-clips']) {
    const current = { ...valid, state: 'draft', media: { kind: 'sample', sampleKey: 'sample-recording' } };
    const currentUnknown = { id: 'future-current', format: 2 };
    const deleted = { ...current, id: 'local-deleted', state: 'finished' };
    const json = JSON.stringify({ version: 1, stories: [current, currentUnknown] });
    const oldClip = 'stories/local-deleted-take.mp4';
    const storage = platform === 'web' ? webFresh() : undefined;
    const targetStore = platform === 'native' ? store : web;
    const targetRepo = platform === 'native' ? repo : webRepo;
    if (platform === 'native') {
      fresh([oldClip], [[backupName, backupJson([current, currentUnknown, deleted])],
        ['manifest.corrupt-456.json', JSON.stringify([{ id: 'future-deleted', format: 2 }])],
        ['manifest.corrupt-789.json', '{broken']], json);
      files.set('document/stories/backups-resolved.json', JSON.stringify([backupName]));
      files.set(tombstones, JSON.stringify(['local-live']));
      files.set(`${tombstones}.bad-1`, JSON.stringify(['local-skipped', 'stories/local-skipped-old.mp4', 42]));
      files.set(`${tombstones}.tmp.bad-2`, JSON.stringify(['local-more-skipped']));
      files.set(`${protection}.bad-3`, '{broken');
      files.set(badList === 'tombstones' ? tombstones : protection,
        badList === 'tombstones' ? JSON.stringify(['local-live', 42]) : '{broken');
    } else {
      storage[key] = json;
      storage[`${key}.corrupt-123`] = backupJson([current, currentUnknown, deleted]);
      storage[`${key}.corrupt-456`] = JSON.stringify([{ id: 'future-deleted', format: 2 }]);
      storage[`${key}.corrupt-789`] = '{broken';
      storage[`${key}.backups-resolved`] = JSON.stringify([`${key}.corrupt-123`]);
      storage[`${key}.tombstones`] = JSON.stringify(['local-live']);
      storage[`${key}.tombstones.bad-1`] = JSON.stringify(['local-skipped', 'stories/local-skipped-old.mp4', 42]);
      storage[`${key}.tombstones.bad-2`] = JSON.stringify(['local-more-skipped']);
      storage[`${key}.protected-clips.bad-3`] = '{broken';
      storage[`${key}.${badList}`] = badList === 'tombstones' ? JSON.stringify(['local-live', 42]) : '{broken';
    }
    const badEntries = () => (platform === 'native' ? [...files.keys()] : Object.keys(storage))
      .filter(name => /(?:tombstones|protected-clips)(?:\.json)?(?:\.tmp)?\.bad-/.test(name));
    await targetRepo.retryLoad();
    const quarantined = badEntries();
    assert.ok(quarantined.length >= 4);
    assert.equal(targetRepo.useLocalStories().needsCheck, true);
    if (platform === 'native') moveFaults.tombstoneWrite = true;
    else webWriteFaults.add(`${key}.tombstones`);
    await assert.rejects(targetRepo.repairProtection(), /Tombstone/);
    assert.equal(targetRepo.useLocalStories().needsCheck, true);
    for (const name of quarantined) assert.ok(badEntries().includes(name));
    delete moveFaults.tombstoneWrite;
    webWriteFaults.clear();
    await targetRepo.repairProtection();
    assert.equal(targetRepo.useLocalStories().needsCheck, false);
    assert.deepEqual(new Set(targetStore.tombstones()), new Set([
      'local-live', 'local-skipped', 'stories/local-skipped-old.mp4', 'local-more-skipped', 'local-deleted', 'future-deleted',
    ]));
    assert.equal(targetStore.tombstones().includes(current.id), false);
    assert.equal(targetStore.tombstones().includes(currentUnknown.id), false);
    assert.deepEqual(badEntries(), []);
    assert.equal(platform === 'native' ? files.get(manifest) : storage[key], json);
    const restored = await targetRepo.restoreOlderStories(valid.bookshelfId);
    assert.equal(restored.restored, 0);
    assert.equal(restored.carried, 0);
    assert.deepEqual(JSON.parse(platform === 'native' ? files.get(manifest) : storage[key]).stories, [current, currentUnknown]);
  }
  delete globalThis.window;
  for (const backupRecord of [
    { ...valid, state: 'draft' },
    { ...valid, media: { kind: 'file', relativePath: 'stories/local-test-missing.mp4' } },
  ]) {
    fresh([valid.media.relativePath], [[backupName, backupJson([backupRecord])]]);
    await repo.retryLoad();
    await repo.restoreOlderStories(valid.bookshelfId);
    assert.equal(repo.listRecoveredRecordings()[0].readerId, valid.readerId);
    const beforeAdd = files.get(manifest);
    await assert.rejects(repo.keepRecoveredRecording(valid.id, 'reader-current'), /Only the assigned Reader/);
    await assert.rejects(repo.keepRecoveredRecording(valid.id), /Only the assigned Reader/);
    await assert.rejects(repo.finishDraft(valid.id, 'reader-current'), /Only the assigned Reader/);
    await assert.rejects(repo.finishDraft(valid.id), /Only the assigned Reader/);
    await assert.rejects(repo.assignRecoveredRecordingReader(valid.id, 'person-grandma'), /already has a Reader/);
    assert.equal(files.get(manifest), beforeAdd);
    assert.ok(files.has('document/' + valid.media.relativePath));
    await repo.keepRecoveredRecording(valid.id, valid.readerId);
    const [kept] = JSON.parse(files.get(manifest)).stories;
    assert.equal(kept.readerId, valid.readerId);
    assert.equal(kept.state, 'finished');
    assert.equal(kept.recovered, undefined);
    await repo.retryLoad();
    assert.ok(repo.useLocalStories().repository.getStory(valid.id, testParentViewer));
    assert.ok(files.has('document/' + valid.media.relativePath));
  }
  {
    fresh([valid.media.relativePath], [], null);
    await repo.retryLoad();
    await repo.restoreOlderStories('bookshelf-bitsy', 'person-grandma');
    assert.equal(repo.listRecoveredRecordings()[0].readerId, 'unknown-reader');
    const beforeAssign = files.get(manifest);
    await assert.rejects(repo.keepRecoveredRecording(valid.id, 'person-grandma'), /Only the assigned Reader/);
    await assert.rejects(repo.keepRecoveredRecording(valid.id, 'unknown-reader'), /Only the assigned Reader/);
    await assert.rejects(repo.finishDraft(valid.id, 'person-grandma'), /Only the assigned Reader/);
    await assert.rejects(repo.assignRecoveredRecordingReader(valid.id, 'unknown-reader'), /Reader unavailable/);
    await assert.rejects(repo.assignRecoveredRecordingReader(valid.id, 'person-parent'), /Reader unavailable/);
    assert.equal(files.get(manifest), beforeAssign);
    await repo.assignRecoveredRecordingReader(valid.id, 'person-aunt-sarah');
    const [assigned] = JSON.parse(files.get(manifest)).stories;
    assert.equal(assigned.readerId, 'person-aunt-sarah');
    assert.equal(assigned.state, 'draft');
    assert.equal(assigned.recovered, true);
    assert.equal(repo.useLocalStories().repository.getStory(valid.id, testParentViewer), undefined);
    await repo.retryLoad();
    assert.deepEqual(repo.listRecoveredRecordings(), [assigned]);
    await assert.rejects(repo.keepRecoveredRecording(valid.id, 'person-grandma'), /Only the assigned Reader/);
    await assert.rejects(repo.finishDraft(valid.id, 'person-grandma'), /Only the assigned Reader/);
    await assert.rejects(repo.assignRecoveredRecordingReader(valid.id, 'person-grandma'), /already has a Reader/);
    await repo.keepRecoveredRecording(valid.id, 'person-aunt-sarah');
    const [kept] = JSON.parse(files.get(manifest)).stories;
    assert.equal(kept.readerId, 'person-aunt-sarah');
    assert.equal(kept.state, 'finished');
    assert.equal(kept.recovered, undefined);
    await repo.retryLoad();
    assert.deepEqual(repo.listRecoveredRecordings(), []);
    assert.equal(repo.useLocalStories().repository.getStory(valid.id, testParentViewer).readerName, 'Aunt Sarah');
  }
  for (const backups of [[], [[backupName, backupJson([{ ...valid, state: 'draft', createdAt: new Date(now - 30 * 86400000).toISOString() }])]]]) {
    fresh([valid.media.relativePath], backups, null);
    await repo.retryLoad();
    await repo.restoreOlderStories(valid.bookshelfId);
    const [restored] = repo.listRecoveredRecordings();
    const realNow = Date.now;
    try {
      Date.now = () => Date.parse(restored.restoredAt) + 60 * 86400000;
      await repo.retryLoad();
      assert.deepEqual(repo.listRecoveredRecordings(), [restored]);
      assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), withoutChecksums([restored]));
      assert.ok(files.has('document/' + valid.media.relativePath));
      assert.deepEqual(store.tombstones(), []);
    } finally {
      Date.now = realNow;
    }
  }
  {
    fresh([valid.media.relativePath], [[backupName, backupJson([{ ...valid, state: 'draft' }])]]);
    await startFresh(store, []);
    await repo.retryLoad();
    await repo.restoreOlderStories(valid.bookshelfId);
    assert.deepEqual(store.protectedClipPaths(), []);
    assert.ok(files.has(backupPath));
    assert.equal(store.corruptBackupExists(), false);
    events.length = 0;
    await repo.discardDraft(valid.id);
    assert.equal(files.has('document/' + valid.media.relativePath), false);
    assert.deepEqual(new Set(store.tombstones()), new Set([valid.id, valid.media.relativePath]));
    assert.ok(events.indexOf('read:tombstones.json') < events.indexOf('delete:local-test-take.mp4'));
    files.delete(manifest); // Relaunch with a retained backup and a surviving stale file.
    files.set('document/' + valid.media.relativePath, 'clip');
    await repo.retryLoad();
    assert.equal((await repo.restoreOlderStories(valid.bookshelfId)).restored, 0);
    assert.deepEqual(repo.useLocalStories().repository.listStories(valid.bookshelfId, testParentViewer), []);
    assert.deepEqual(repo.listRecoveredRecordings(), []);
  }
  {
    fresh([valid.media.relativePath, 'stories/local-other-take.mp4'], [[backupName, backupJson([{ ...valid, state: 'draft' }])]], null);
    await repo.retryLoad();
    await repo.restoreOlderStories(valid.bookshelfId);
    assert.equal(repo.listRecoveredRecordings().length, 2);
    assert.equal(repo.listRecoveredRecordings()[0].readerId, valid.readerId);
    assert.equal(repo.getActiveDraft(valid.readerId, valid.bookshelfId), undefined);
    assert.deepEqual(repo.useLocalStories().repository.listStories(valid.bookshelfId, testParentViewer), []);
    const draft = await repo.createDraft(valid.readerId, valid.bookshelfId);
    await repo.saveDraftClip(draft.id, { sampleKey: 'sample-recording' }, 1000);
    await repo.retryLoad(); // Recently recovered clips coexist with a regular draft.
    assert.equal(repo.listRecoveredRecordings().length, 2);
    assert.equal(repo.getActiveDraft(valid.readerId, valid.bookshelfId).id, draft.id);
    assert.equal(repo.listRecoveredRecordings().find(record => record.id === 'local-other').readerId, 'unknown-reader');
    await repo.keepRecoveredRecording(valid.id, valid.readerId);
    assert.equal(repo.listRecoveredRecordings().length, 1);
    assert.equal(JSON.parse(files.get(manifest)).stories.find(s => s.id === valid.id).readerId, valid.readerId);
    await repo.discardDraft('local-other');
    assert.ok(store.tombstones().includes('local-other'));
  }
  {
    fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [{ ...valid, state: 'draft' }] }));
    await repo.retryLoad();
    await repo.saveDraftClip(valid.id, { sampleKey: 'sample-recording' }, 1000);
    assert.ok(store.tombstones().includes(valid.media.relativePath));
    assert.equal(store.tombstones().includes(valid.id), false); // Replace-take retains the Story id.
    assert.equal(files.has('document/' + valid.media.relativePath), false);
  }
  {
    const gone = 'stories/local-gone-take.mp4';
    const backedUp = 'stories/local-backup-take.mp4';
    const oldTake = 'stories/local-multiple-old.mp4';
    const newTake = 'stories/local-multiple-new.mp4';
    fresh([valid.media.relativePath, newTake], [[backupName, backupJson([{ id: 'local-backup', media: { relativePath: backedUp } }])]]);
    // Resolved backups must still retain their tombstones.
    files.set('document/stories/backups-resolved.json', JSON.stringify([backupName]));
    files.set(tombstones, JSON.stringify([
      valid.id, valid.id, valid.media.relativePath, valid.media.relativePath,
      'local-gone', gone, 'local-backup', backedUp,
      'local-multiple', oldTake, newTake, 'local-id-only',
    ]));
    await store.appendTombstones([valid.id, 'local-id-only', 'local-id-only']);
    assert.deepEqual(store.tombstones(), [valid.id, valid.media.relativePath, 'local-backup', backedUp, 'local-multiple', newTake, 'local-id-only']);
    files.delete('document/' + valid.media.relativePath);
    await store.appendTombstones(['local-id-only']);
    assert.deepEqual(store.tombstones(), ['local-backup', backedUp, 'local-multiple', newTake, 'local-id-only']);
    files.delete(backupPath);
    await store.appendTombstones(['local-id-only']);
    assert.deepEqual(store.tombstones(), ['local-multiple', newTake, 'local-id-only']);
  }
  for (const badBackup of ['{broken', 'unreadable']) {
    fresh([], [[backupName, badBackup === 'unreadable' ? backupJson([]) : badBackup]]);
    if (badBackup === 'unreadable') readFaults.add(backupPath);
    const entries = [valid.id, valid.media.relativePath];
    files.set(tombstones, JSON.stringify([...entries, ...entries]));
    await store.appendTombstones([valid.id]);
    assert.deepEqual(store.tombstones(), entries); // Unknown backup contents prevent pruning.
  }
  // Corruption is detected during hydration and also immediately before an action.
  for (const corruptAfterLoad of [false, true]) for (const path of [tombstones, tombstones + '.tmp']) {
    const draft = { ...valid, state: 'draft' };
    const json = JSON.stringify({ version: 1, stories: [draft] });
    const orphan = 'stories/older-orphan.mp4';
    fresh([valid.media.relativePath], [], json);
    if (corruptAfterLoad) await repo.retryLoad();
    files.set('document/' + orphan, 'older clip');
    files.set(path, '{broken');
    if (!corruptAfterLoad) await repo.retryLoad();
    await assert.rejects(repo.discardDraft(valid.id), NeedsCheckError);
    await assert.doesNotReject(repo.saveDraftClip(valid.id, { sampleKey: 'sample-recording' }, 1000));
    await assert.doesNotReject(repo.restoreOlderStories(valid.bookshelfId));
    await assert.doesNotReject(repo.startFreshKeepingFiles());
    assert.equal(files.get(manifest), json);
    assert.deepEqual(new Set(store.listClipPaths()), new Set([valid.media.relativePath, orphan]));
    assert.equal(events.some(event => /^delete:.*\.mp4(?:\.tmp)?$/.test(event)), false);
    assert.equal(repo.useLocalStories().loadError, false);
    assert.equal(repo.useLocalStories().needsCheck, true);
    assert.equal(store.sweepDisabled(), true);
    assert.equal(files.has(path), false);
    const aside = [...files.keys()].find(name => name.startsWith(path + '.bad-'));
    assert.ok(aside);
    assert.equal(files.get(aside), '{broken');
    await repo.retryLoad();
    assert.equal(repo.useLocalStories().needsCheck, true); // The block survives missing originals.
    await repo.repairProtection();
    assert.equal(repo.useLocalStories().needsCheck, false);
    assert.equal(repo.useLocalStories().protectionUnreadable, false);
    assert.deepEqual(store.protectedClipPaths(), [orphan]);
    assert.deepEqual(store.tombstones(), []);
    assert.equal(files.has(aside), false);
    assert.equal(files.get(manifest), json);
    await repo.discardDraft(valid.id);
    assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), []);
    assert.equal(files.has('document/' + valid.media.relativePath), false);
    assert.ok(files.has('document/' + orphan));
    await repo.retryLoad();
    assert.equal(repo.useLocalStories().needsCheck, false);
    assert.ok(files.has('document/' + orphan));
  }
  for (const bad of ['{broken', 'unreadable']) {
    const draft = { ...valid, state: 'draft' };
    const older = 'stories/local-older-take.mp4';
    const unknownPath = 'stories/future-schema.mp4';
    const unknown = { id: 'future-record', media: { relativePath: unknownPath } };
    const records = [draft, unknown];
    const currentJson = JSON.stringify({ version: 1, stories: records });
    fresh([valid.media.relativePath, older, unknownPath], [[backupName, backupJson([valid])]], currentJson);
    await store.appendTombstones(['local-discarded']);
    for (const path of [protection, protection + '.tmp']) {
      files.set(path, bad === 'unreadable' ? '[]' : bad);
      if (bad === 'unreadable') readFaults.add(path);
    }
    await repo.retryLoad();
    await assert.doesNotReject(repo.restoreOlderStories(valid.bookshelfId));
    await assert.doesNotReject(repo.startFreshKeepingFiles());
    await assert.rejects(repo.discardDraft(valid.id), NeedsCheckError);
    assert.equal(repo.useLocalStories().needsCheck, true);
    assert.equal(files.get(manifest), currentJson);
    assert.equal(store.listClipPaths().length, 3);
    assert.equal(store.corruptBackupExists(), true);
    assert.equal(events.some(event => /^delete:.*\.mp4(?:\.tmp)?$/.test(event)), false);
    readFaults.clear(); // Renaming the unreadable file allows a readable replacement.
    // Failed verified writes keep repair pending and all recordings intact.
    moveFaults.interrupted = true;
    await assert.rejects(repo.repairProtection(), /Move interrupted/);
    assert.equal(repo.useLocalStories().needsCheck, true);
    assert.equal(store.sweepDisabled(), true);
    assert.equal(store.listClipPaths().length, 3);
    delete moveFaults.interrupted;
    await repo.repairProtection();
    assert.equal(repo.useLocalStories().needsCheck, false);
    assert.deepEqual(store.protectedClipPaths(), [older]); // Unknown manifest records retain ownership.
    assert.deepEqual(store.tombstones(), ['local-discarded']);
    assert.equal(files.get(manifest), currentJson);
    await repo.discardDraft(valid.id);
    assert.equal(files.has('document/' + valid.media.relativePath), false);
    assert.ok(files.has('document/' + older) && files.has('document/' + unknownPath));
    assert.deepEqual(withoutChecksums(JSON.parse(files.get(manifest)).stories), [unknown]);
  }
  for (const path of [tombstones, protection]) {
    const json = JSON.stringify({ version: 1, stories: [{ ...valid, state: 'draft' }] });
    fresh([valid.media.relativePath], [], json);
    await repo.retryLoad();
    files.set(path, '{broken');
    moveFaults.interrupted = true;
    await assert.rejects(repo.discardDraft(valid.id), NeedsCheckError);
    assert.equal(repo.useLocalStories().needsCheck, true);
    assert.equal(files.get(manifest), json);
    assert.equal(files.get(path), '{broken');
    // Repair must finish quarantining the original before overwriting its list.
    await assert.rejects(repo.repairProtection(), /Move interrupted/);
    assert.equal(files.get(path), '{broken');
    assert.ok(files.has('document/' + valid.media.relativePath));
    assert.equal(events.some(event => /^delete:.*\.mp4(?:\.tmp)?$/.test(event)), false);
    delete moveFaults.interrupted;
    await repo.repairProtection();
    assert.equal(repo.useLocalStories().needsCheck, false);
    assert.equal([...files.keys()].some(name => name.startsWith(path + '.bad-')), false);
    await repo.discardDraft(valid.id);
    assert.equal(files.has('document/' + valid.media.relativePath), false);
  }
  {
    fresh(['stories/protected.mp4', 'stories/unresolved.mp4', valid.media.relativePath]);
    await store.writeProtectedClips(['stories/protected.mp4', 'stories/missing.mp4']);
    assert.deepEqual(store.protectedClipPaths(), ['stories/protected.mp4']);
    assert.equal(store.olderRecordingsBytes(new Set([valid.media.relativePath])), 8);
    files.delete('document/stories/protected.mp4');
    await store.writeProtectedClips(store.protectedClipPaths());
    assert.deepEqual(store.protectedClipPaths(), []);
    assert.equal(store.olderRecordingsBytes(new Set([valid.media.relativePath])), 4);
  }
  if (process.env.STORY_STORAGE_ONLY !== '1') {
  // Render the real screens and confirmation helpers with small host-component
  // stubs, then exercise their buttons against the real native repository.
  await writeFile(join(directory, 'ui-fixtures.mjs'), `
const reminderValues = new Map();
const reminderKey = draftId => 'familystory.draft-reminder-dismissed.' + draftId;
const AsyncStorage = {
  async getItem(key) { return reminderValues.get(key) ?? null; },
  async setItem(key, value) { reminderValues.set(key, value); },
};
export default AsyncStorage;
export const uiState = {
  snapshot: null, repo: null, readerId: '', bookshelfId: '', os: 'ios', alerts: [],
  recordingSelection: undefined, editingSelection: false, hookIndex: 0,
};
export const jsx = (type, props = {}) => typeof type === 'function' ? type(props) : { type, props };
export const jsxs = jsx, Fragment = 'Fragment';
export const useState = value => {
  const index = uiState.hookIndex++;
  if (index === 3) {
    return [uiState.recordingSelection, next => { uiState.recordingSelection = next; }];
  }
  if (index === 4) {
    return [uiState.editingSelection, next => { uiState.editingSelection = next; }];
  }
  return [value, () => {}];
}, useRef = value => ({ current: value });
export const useMemo = factory => factory();
export const useCallback = value => value, useEffect = effect => effect(), useFocusEffect = effect => effect();
export const useHeaderHeight = () => 64;
export const useSafeAreaInsets = () => ({ top: 0, right: 0, bottom: 0, left: 0 });
export const addSafeAreaInset = (padding, inset) => padding + Math.max(0, inset);
export const useLocalSearchParams = () => ({ bookshelfId: uiState.bookshelfId });
export const useNavigation = () => ({ addListener: () => () => {}, dispatch() {}, getState: () => ({ routes: [], index: 0 }) });
export const usePreventRemove = () => () => {};
export const useLocalStories = () => uiState.snapshot;
export const useAppStories = useLocalStories;
export const useAuth = () => ({ provider: 'local', status: 'signed-in', session: { identity: { id: uiState.readerId, role: 'reader' } } });
export const resolveStoryViewer = session => {
  if (session) {
    const role = session.identity.role;
    if (role !== 'parent' && role !== 'reader') return null;
    return { id: session.identity.id, role };
  }
  return null;
};
export const router = { replace() {}, push() {} }, clearAutoplayRequest = () => {};
export const resolveRecordingBookshelf = (bookshelves, requestedId) => {
  if (requestedId) {
    const bookshelf = bookshelves.find(item => item.id === requestedId);
    return bookshelf ? { kind: 'selected', bookshelf } : { kind: 'unavailable' };
  }
  if (bookshelves.length === 1) return { kind: 'selected', bookshelf: bookshelves[0] };
  if (bookshelves.length > 1) return { kind: 'pick', bookshelves };
  return { kind: 'unavailable' };
};
export const filterActiveReaderBookshelves = bookshelves => bookshelves.filter(shelf => shelf.recordable !== false && (shelf.viewerRole === 'reader' || shelf.viewerRole === 'parent'));
export const initialBookshelfSelection = (bookshelves, startedId) => bookshelves.length
  ? bookshelves.some(shelf => shelf.id === startedId) ? [startedId] : bookshelves.length === 1 ? [bookshelves[0].id] : [] : [];
export const restoreBookshelfSelection = (persisted, bookshelves, startedId, reservedId) => {
  const allowed = new Set(bookshelves.map(shelf => shelf.id));
  const selected = [...new Set((persisted ?? []).filter(id => allowed.has(id)))];
  if (reservedId && allowed.has(reservedId) && !selected.includes(reservedId)) selected.unshift(reservedId);
  if (persisted === undefined && !selected.length) selected.push(...initialBookshelfSelection(bookshelves, startedId));
  return selected;
};
export const shouldShowBookshelfPicker = bookshelves => bookshelves.length > 0;
export const canPublishToBookshelves = (selected, shelves, reservedId) => selected.length > 0
  && selected.every(id => shelves.some(shelf => shelf.id === id)) && (!reservedId || selected.includes(reservedId));
export const primaryBookshelfId = (selected, startedId, shelves, reservedId) => reservedId
  ? selected.includes(reservedId) && shelves.some(shelf => shelf.id === reservedId) ? reservedId : undefined
  : selected.includes(startedId) && shelves.some(shelf => shelf.id === startedId)
    ? startedId : shelves.find(shelf => selected.includes(shelf.id))?.id;
export const toggleBookshelfSelection = (selected, id, shelves, reservedId) => {
  const allowed = new Set(shelves.map(shelf => shelf.id));
  const result = [...new Set(selected)].filter(value => allowed.has(value));
  if (reservedId && allowed.has(reservedId) && !result.includes(reservedId)) result.unshift(reservedId);
  if (!allowed.has(id)) return result;
  if (id === reservedId) return result;
  if (result.includes(id)) return result.filter(value => value !== id);
  return [...result, id];
};
export const hapticLightImpact = () => {}, hapticSuccess = () => {};
export const draftNotice = () => null;
export const DRAFT_EXPIRY_COPY = {
  banner: days => days === 1
    ? 'This draft will be deleted tomorrow. Finish your Story to keep it.'
    : 'This draft will be deleted in ' + days + ' days. Finish your Story to keep it.',
  row: days => days === 1 ? 'Deleted tomorrow' : 'Deleted in ' + days + ' days',
};
export const shouldShowDraftExpiryRow = (days, notice) => days !== undefined && notice?.kind !== 'expiry';
export const draftHasTake = (draft) => !!draft.media && typeof draft.media === 'object';
export const draftExpiryDays = (draft, now) => {
  if (draft.state !== 'draft' || draft.recovered || draft.restoredAt || !draftHasTake(draft)) return undefined;
  const elapsedMs = (now instanceof Date ? now.getTime() : now) - Date.parse(draft.createdAt);
  if (!Number.isFinite(elapsedMs) || elapsedMs < 11 * 24 * 60 * 60 * 1000 || elapsedMs >= 14 * 24 * 60 * 60 * 1000) return undefined;
  const remainingDays = Math.ceil((14 * 24 * 60 * 60 * 1000 - elapsedMs) / (24 * 60 * 60 * 1000));
  return remainingDays >= 1 && remainingDays <= 3 ? remainingDays : undefined;
};
export const isDraftReminderDismissed = async (storage, draftId) => (await storage.getItem(reminderKey(draftId))) === 'dismissed';
export const dismissDraftReminder = async (storage, draftId) => storage.setItem(reminderKey(draftId), 'dismissed');
export const Alert = { alert: (...args) => uiState.alerts.push(args) };
export const Platform = { get OS() { return uiState.os; } }, StyleSheet = { create: value => value };
export const Palette = {}, Radii = {}, SpacingScale = {}, FontFamily = { bodySemiBold: 'body-semibold' }, BookshelfMaxWidth = 100;
export const Pressable = 'Pressable', ScrollView = 'ScrollView', View = 'View', SafeAreaView = 'SafeAreaView', KeyboardAvoidingView = 'KeyboardAvoidingView';
export const Keyboard = { dismiss() {} };
export const ThemedText = 'ThemedText', ThemedView = 'ThemedView', PlayerButton = 'PlayerButton', PlayerLinkButton = 'PlayerLinkButton';
export const BookshelfPicker = 'BookshelfPicker';
export const isReadersFeatureEnabled = value => value === 'on';
export const BookshelfHeader = 'BookshelfHeader', EmptyBookshelf = 'EmptyBookshelf', StoryCard = 'StoryCard';
export const storiesForChild = (childName) => childName ? \`Stories for \${childName}\` : 'Stories for this child';
export const DevLoginPanel = null;
export const BackToBookshelf = 'BackToBookshelf', CameraRecorder = 'CameraRecorder', DraftReview = 'DraftReview';
export const StorySelection = props => ({ type: 'StorySelection', props });
export const getDraftPlaybackSource = (...args) => uiState.repo.getDraftPlaybackSource(...args);
export const createDraft = (...args) => uiState.repo.createDraft(...args);
export const saveDraftClip = (...args) => uiState.repo.saveDraftClip(...args);
export const saveDraftTitle = (...args) => uiState.repo.saveDraftTitle(...args);
export const saveDraftBookshelfSelection = (...args) => uiState.repo.saveDraftBookshelfSelection(...args);
export const saveDraftStorySelection = (...args) => uiState.repo.saveDraftStorySelection(...args);
export const finishDraft = (...args) => uiState.repo.finishDraft(...args);
export const submitDraft = async (...args) => ({ storyId: args[0], linkedBookshelfIds: await uiState.repo.finishDraft(...args) });
export const discardDraft = (...args) => uiState.repo.discardDraft(...args);
export const assignRecoveredRecordingReader = (...args) => uiState.repo.assignRecoveredRecordingReader(...args);
export const keepRecoveredRecording = (...args) => uiState.repo.keepRecoveredRecording(...args);
export const submitRecoveredRecording = async (...args) => ({ storyId: args[0], linkedBookshelfIds: await uiState.repo.finishDraft(...args) });
export { people, readerRelationships } from './family.mjs';
export { READER_FALLBACK_NAME } from './fixtures.mjs';
export { NeedsCheckError, PENDING_TAKE_CHECK_MESSAGE, PENDING_TAKE_UNSAVED_MESSAGE, PROTECTION_CHECK_MESSAGE } from './local-manifest-core.mjs';
`);
  const compileScreen = async (sourcePath, outputName, platform) => {
    const source = await readFile(new URL(`../src/${sourcePath}`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    await writeFile(join(directory, outputName), outputText.replace(/from (['"])([^'"]+)\1/g, (_, quote, name) => {
      const target = name === '@/components/confirm' ? `./ui-confirm-${platform}.mjs`
        : name.endsWith('/recovered-recording-card') ? './ui-recovered-card.mjs' : './ui-fixtures.mjs';
      return `from '${target}'`;
    }));
    return import(pathToFileURL(join(directory, outputName)));
  };
  await compileScreen('components/bookshelf/recovered-recording-card.tsx', 'ui-recovered-card.mjs');
  const { uiState, PENDING_TAKE_UNSAVED_MESSAGE } = await import(pathToFileURL(join(directory, 'ui-fixtures.mjs')));
  const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object'
    ? [value, ...nodes(value.props?.children)] : [];
  const button = (tree, testID) => nodes(tree).find(node => node.props?.testID === testID);
  const showsWarning = tree => nodes(tree).some(node => node.props?.children === PENDING_TAKE_UNSAVED_MESSAGE);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const renderSnapshot = (repo, bookshelfId = valid.bookshelfId) => {
    uiState.repo = repo;
    uiState.readerId = valid.readerId;
    uiState.bookshelfId = bookshelfId;
    uiState.snapshot = { ...repo.useLocalStories(), repository: {
      ...repo.useLocalStories().repository,
      getDefaultBookshelf: () => ({ id: bookshelfId, name: 'Bookshelf', childName: 'Child' }),
      getBookshelf: (id) => id === bookshelfId ? ({ id, name: 'Bookshelf', childName: 'Child' }) : undefined,
      listBookshelves: () => [{ id: bookshelfId, name: 'Bookshelf', childName: 'Child', viewerRole: 'reader' }],
    } };
  };
  for (const platform of ['native', 'web']) {
    await compileScreen(`components/confirm${platform === 'web' ? '.web' : ''}.ts`, `ui-confirm-${platform}.mjs`);
    const { BookshelfScreen: BookshelfComponent } = await compileScreen('components/bookshelf/bookshelf-screen.tsx', `ui-bookshelf-${platform}.mjs`, platform);
    const Bookshelf = () => BookshelfComponent({ bookshelfId: uiState.bookshelfId || valid.bookshelfId });
    const { default: Record } = await compileScreen('app/record.tsx', `ui-record-${platform}.mjs`, platform);
    uiState.recordingSelection = undefined;
    uiState.editingSelection = false;
    const renderRecord = () => {
      uiState.hookIndex = 0;
      return Record();
    };
    uiState.os = platform === 'web' ? 'web' : 'ios';
    let consent = false;
    const prompts = [];
    globalThis.window = { confirm: message => { prompts.push(message); return consent; } };
    if (platform === 'web') {
      fresh();
      const browser = await launch();
      renderSnapshot(browser);
      globalThis.__DEV__ = true;
      const selectionScreen = renderRecord();
      const selection = nodes(selectionScreen).find(node => node.type === 'StorySelection');
      assert.ok(selection, 'web shows story setup before recording');
      selection.props.onContinue({ type: 'personal' });
      await settle();
      const webScreen = renderRecord();
      const webNodes = nodes(webScreen);
      const phoneOnlyMessageIndex = webNodes.findIndex(node => node.props?.children === 'Recording works in the phone app.');
      const sampleButtonIndex = webNodes.findIndex(node => node.props?.testID === 'use-sample-clip');
      assert.ok(phoneOnlyMessageIndex >= 0, 'web still explains that camera recording needs the phone app');
      assert.ok(sampleButtonIndex > phoneOnlyMessageIndex, 'the dev sample clip button renders after the web message');
      button(webScreen, 'use-sample-clip').props.onPress();
      await settle();
      assert.equal(browser.getActiveDraft(valid.readerId, valid.bookshelfId).media.kind, 'sample',
        'the web sample clip remains usable in development');
      globalThis.__DEV__ = false;
    }
    for (const action of ['retry', 'discard']) {
      const savedDraft = { ...valid, state: 'draft' };
      fresh([valid.media.relativePath], [], JSON.stringify({ version: 1, stories: [savedDraft] }));
      const next = await launch();
      files.set(uri, 'unsaved replacement');
      moveFaults.pendingWrite = true;
      await assert.rejects(next.rememberPendingRecording(valid.id, uri, pending.durationMs));
      renderSnapshot(next);
      assert.equal(showsWarning(Bookshelf()), true);
      assert.equal(showsWarning(renderRecord()), true);
      assert.ok(button(Bookshelf(), 'bookshelf-retry-save'));
      const discard = button(Bookshelf(), 'bookshelf-discard-pending');
      const cancelDiscard = discard.props.onPress();
      if (platform === 'native') uiState.alerts.pop()[2].find(option => option.text === 'Cancel').onPress();
      await cancelDiscard;
      assert.equal(next.useLocalStories().pendingTakeWriteFailed, true);
      assert.equal(files.get(uri), 'unsaved replacement');
      assert.deepEqual(next.getActiveDraft(valid.readerId, valid.bookshelfId), savedDraft);
      delete moveFaults.pendingWrite;
      if (action === 'retry') await button(Bookshelf(), 'bookshelf-retry-save').props.onPress();
      else {
        consent = true;
        const confirmDiscard = discard.props.onPress();
        if (platform === 'native') uiState.alerts.pop()[2].find(option => option.text === 'Discard').onPress();
        await confirmDiscard;
      }
      await settle();
      consent = false;
      assert.equal(next.useLocalStories().pendingTakeWriteFailed, false, `${platform} ${action} did not clear the pending-write failure flag`);
      assert.equal(files.has('document/stories/pending-write-failed'), false);
      assert.equal(files.has(uri), false);
      if (action === 'discard') {
        assert.deepEqual(next.getActiveDraft(valid.readerId, valid.bookshelfId), savedDraft);
        assert.equal(files.get('document/' + valid.media.relativePath), 'clip');
      } else assert.equal(files.get('document/' + next.getActiveDraft(valid.readerId, valid.bookshelfId).media.relativePath), 'unsaved replacement');
      renderSnapshot(next);
      assert.equal(showsWarning(Bookshelf()), false);
      assert.equal(showsWarning(renderRecord()), false);
    }
    fresh();
    files.set(uri, 'young unmarked take');
    lastModifiedTimes.set(uri, Date.now());
    const next = await launch();
    renderSnapshot(next);
    const dismiss = button(Bookshelf(), 'dismiss-pending-check');
    const dismissalCopy = "The unsaved recording will be deleted from this phone. This can’t be undone.";
    for (const confirmed of [false, true]) {
      consent = confirmed;
      const dismissAction = dismiss.props.onPress();
      if (platform === 'native') {
        const [title, message, options] = uiState.alerts.pop();
        assert.equal(title, 'Dismiss this check?');
        assert.equal(message, dismissalCopy);
        assert.deepEqual(options.map(option => option.text), ['Cancel', 'Dismiss']);
        options.find(option => option.text === (confirmed ? 'Dismiss' : 'Cancel')).onPress();
      } else assert.equal(prompts.at(-1), `Dismiss this check?\n${dismissalCopy}`);
      await dismissAction;
      assert.equal(next.useLocalStories().pendingTakeNeedsCheck, !confirmed);
    }
    // The recovery button feeds the existing Choose Reader/Add card rules.
    fresh();
    files.set(marker + '.bad-ui', '{broken');
    files.set(uri, 'first');
    files.set('cache/Camera/other.mp4', 'second');
    const recovering = await launch();
    renderSnapshot(recovering, 'bookshelf-bitsy');
    await button(Bookshelf(), 'recover-pending-take').props.onPress();
    renderSnapshot(recovering, 'bookshelf-bitsy');
    assert.equal(nodes(Bookshelf()).filter(node => node.props?.testID === 'choose-reader').length, 2);
    assert.equal(nodes(Bookshelf()).some(node => node.props?.label === 'Add'), false);
    const [recovered] = recovering.listRecoveredRecordings();
    await recovering.assignRecoveredRecordingReader(recovered.id, 'person-aunt-sarah');
    renderSnapshot(recovering, 'bookshelf-bitsy');
    assert.equal(button(Bookshelf(), `recovered-keep-${recovered.id}`), undefined);
    uiState.readerId = 'person-aunt-sarah';
    assert.ok(button(Bookshelf(), `recovered-keep-${recovered.id}`));

    // Story type and optional details precede recording; review owns recipient selection.
    renderSnapshot(recovering, 'bookshelf-bitsy');
    uiState.bookshelfId = '';
    const recordRepository = uiState.snapshot.repository;
    recordRepository.listBookshelves = () => [
      { id: 'bookshelf-bitsy', name: "Bitsy's Bookshelf", childName: 'Bitsy', viewerRole: 'reader' },
      { id: 'bookshelf-sample-b', name: "Sample Child B's Bookshelf", childName: 'Sample Child B', viewerRole: 'reader' },
    ];
    uiState.os = 'ios';
    uiState.recordingSelection = undefined;
    uiState.editingSelection = false;
    const storySetup = renderRecord();
    const selection = nodes(storySetup).find(node => node.type === 'StorySelection');
    assert.ok(selection, 'Reader chooses Story details before recording');
    selection.props.onContinue({ type: 'personal' });
    await settle();
    let picker = renderRecord();
    assert.equal(nodes(picker).some(node => node.props?.testID === 'bookshelf-picker'), false);
    const generalCamera = nodes(picker).find(node => node.type === 'CameraRecorder');
    assert.ok(generalCamera);
    assert.deepEqual(generalCamera.props.initialBookshelfIds, []);
    const changeSelection = button(picker, 'change-story-selection');
    assert.ok(changeSelection, 'empty drafts keep Change available before a take');
    changeSelection.props.onPress();
    picker = renderRecord();
    assert.ok(nodes(picker).find(node => node.type === 'StorySelection'), 'Change returns to the type picker with no take');
    nodes(picker).find(node => node.type === 'StorySelection').props.onContinue({ type: 'personal', prompt: 'A story about when you were little' });
    await settle();
    picker = renderRecord();
    assert.ok(nodes(picker).find(node => node.type === 'CameraRecorder'), 'continuing after Change returns to the camera');
    assert.equal(button(picker, 'change-story-selection') !== undefined, true, 'Change remains available until a take is saved');
    uiState.bookshelfId = 'bookshelf-bitsy';
    picker = renderRecord();
    assert.equal(nodes(picker).some(node => node.props?.testID === 'bookshelf-picker'), false);
    assert.equal(nodes(picker).some(node => node.type === 'CameraRecorder'), true);
    uiState.bookshelfId = '';
    recordRepository.listBookshelves = () => [{ id: 'bookshelf-bitsy', name: "Bitsy's Bookshelf", childName: 'Bitsy', viewerRole: 'reader' }];
    picker = renderRecord();
    assert.equal(nodes(picker).some(node => node.props?.testID === 'bookshelf-picker'), false);
    assert.equal(nodes(picker).some(node => node.type === 'CameraRecorder'), true);
    delete globalThis.window;
  }
  }
  console.info(process.env.STORY_STORAGE_ONLY === '1' ? 'Local manifest storage/recovery integration tests passed (UI suite excluded explicitly)' : 'Local manifest integration tests passed');
} finally {
  await rm(directory, { recursive: true, force: true });
}
