import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'local-manifest-'));
try {
  for (const name of ['sweep-policy', 'local-manifest-core', 'local-store']) {
    const source = await readFile(new URL(`../src/data/${name}.ts`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    await writeFile(join(directory, `${name}.mjs`), outputText
      .replaceAll("'./sweep-policy'", "'./sweep-policy.mjs'")
      .replaceAll("'expo-file-system'", "'./filesystem.mjs'"));
  }
  // Exercise the native store's actual quarantine and marker implementation.
  await writeFile(join(directory, 'filesystem.mjs'), `
export const files = new Map();
export const events = [];
export let wrongSize = false;
export function reset(bad) { files.clear(); events.length = 0; wrongSize = bad; }
export const Paths = { document: 'document' };
export class File {
  constructor(parent, name) { this.uri = name ? (parent.uri ?? parent) + '/' + name : parent; }
  get name() { return this.uri.split('/').at(-1); }
  get exists() { return files.has(this.uri); }
  get size() { events.push('size:' + this.name); return Buffer.byteLength(files.get(this.uri) ?? ''); }
  textSync() { return files.get(this.uri); }
  async text() { return this.textSync(); }
  write(text) { files.set(this.uri, wrongSize && this.name.startsWith('manifest.corrupt-') ? 'x' : text); events.push('write:' + this.name); }
  delete() { events.push('delete:' + this.name); files.delete(this.uri); }
  async move(target) { events.push('move:' + this.name); files.set(target.uri, files.get(this.uri)); files.delete(this.uri); this.uri = target.uri; }
}
export class Directory {
  constructor(parent, name) { this.uri = parent + '/' + name; }
  get exists() { return true; }
  create() {}
  list() { return [...files.keys()].filter(path => path.startsWith(this.uri + '/')).map(path => new File(path)); }
}
`);
  const { loadManifest, cleanupManifest, persistManifest, restoreFromNewestBackup, startFresh } = await import(pathToFileURL(join(directory, 'local-manifest-core.mjs')));
  const { canCleanUp } = await import(pathToFileURL(join(directory, 'sweep-policy.mjs')));
  const { localStore: store } = await import(pathToFileURL(join(directory, 'local-store.mjs')));
  const { files, events, reset } = await import(pathToFileURL(join(directory, 'filesystem.mjs')));
  const manifest = 'document/stories/manifest.json';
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
  assert.equal(files.get(backup), '{broken');
  const verified = events.indexOf('size:' + backup.split('/').at(-1));
  assert.ok(verified >= 0 && verified < events.indexOf('delete:manifest.json'));
  assert.deepEqual(JSON.parse(files.get(manifest)), { version: 1, stories: [] });
  const backupsBefore = await store.listCorruptBackups();
  assert.equal((await loadManifest(store)).recoveryNotice, true);
  assert.deepEqual(await store.listCorruptBackups(), backupsBefore);
  await cleanupManifest(store, [], [], Date.now());
  assert.equal(events.some(event => /delete:.*mp4/.test(event)), false);
  const record = { id: 'local-test', state: 'finished', media: null };
  await persistManifest(store, [record]);
  assert.deepEqual(JSON.parse(files.get(manifest)).stories, [record]);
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
  await assert.rejects(loadManifest(store), /Backup verification failed/);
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
  seed(JSON.stringify({ version: 1, stories: [] }));
  const backupPath = 'document/stories/manifest.corrupt-123.json';
  files.set(backupPath, JSON.stringify({ version: 99, stories: [valid,
    { ...valid, id: 'local-missing', media: { kind: 'file', relativePath: 'stories/local-missing-take.mp4' } },
    { invalid: true }] }));
  files.set('document/' + valid.media.relativePath, 'clip');
  await store.disableSweep('test');
  assert.deepEqual(await restoreFromNewestBackup(store, [], now), { restored: 1, skipped: 2 });
  assert.equal(canCleanUp({ manifest: 'ok', clipPaths: store.listClipPaths(), corruptBackupExists: store.corruptBackupExists(), sweepDisabled: store.sweepDisabled() }), true);
  assert.equal(store.corruptBackupExists(), false);
  assert.equal(store.sweepDisabled(), false);
  assert.equal((await loadManifest(store)).recoveryPending, false);
  assert.ok(files.has(backupPath));
  await cleanupManifest(store, [valid], [], now);
  assert.equal(files.has('document/stories/one.mp4'), false);
  assert.ok(files.has('document/' + valid.media.relativePath));

  seed(JSON.stringify({ version: 1, stories: [] }));
  files.set(backupPath, '{broken');
  await store.disableSweep('test');
  await startFresh(store);
  assert.equal(canCleanUp({ manifest: 'ok', clipPaths: store.listClipPaths(), corruptBackupExists: store.corruptBackupExists(), sweepDisabled: store.sweepDisabled() }), true);
  assert.equal(store.corruptBackupExists(), false);
  assert.equal(store.sweepDisabled(), false);
  assert.ok(files.has(backupPath));
  await cleanupManifest(store, [], [], now);
  assert.equal(files.has('document/stories/one.mp4'), false);

  seed(JSON.stringify({ version: 1, stories: [] }));
  files.set(backupPath, '{broken');
  await store.disableSweep('test');
  const expired = { ...valid, state: 'draft', createdAt: new Date(now - 15 * 86400000).toISOString() };
  files.set('document/' + valid.media.relativePath, 'clip');
  assert.deepEqual(await cleanupManifest(store, [expired], [], now), []);
  assert.equal(files.has('document/' + valid.media.relativePath), false);
  assert.ok(files.has('document/stories/one.mp4'));
  assert.ok(events.indexOf('write:manifest.json.tmp') < events.indexOf('delete:local-test-take.mp4'));

  files.set('document/' + valid.media.relativePath, 'clip');
  const failingStore = { ...store, async writeManifest() { throw new Error('Write failed'); } };
  await assert.rejects(cleanupManifest(failingStore, [expired], [], now), /Write failed/);
  assert.ok(files.has('document/' + valid.media.relativePath));

  // Lenient array restore preserves current records on id collisions.
  files.set(backupPath, JSON.stringify([valid, { ...valid, id: 'local-other', media: null }]));
  assert.deepEqual(await restoreFromNewestBackup(store, [{ ...valid, durationMs: 123 }], now), { restored: 1, skipped: 1 });
  assert.equal(JSON.parse(files.get(manifest)).stories[0].durationMs, 123);

  seed(null);
  const temporaryJson = JSON.stringify({ version: 1, stories: [valid] });
  files.set(manifest + '.tmp', temporaryJson);
  assert.deepEqual((await loadManifest(store)).records, [valid]);
  assert.equal(files.get(manifest), temporaryJson);
  assert.equal(files.has(manifest + '.tmp'), false);
  assert.ok(events.includes('move:manifest.json.tmp'));
  assert.equal(events.includes('write:manifest.json.tmp'), false);
  console.info('Local manifest integration tests passed');
} finally {
  await rm(directory, { recursive: true, force: true });
}
