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
  async text() { return files.get(this.uri); }
  write(text) { files.set(this.uri, wrongSize && this.name.startsWith('manifest.corrupt-') ? 'x' : text); events.push('write:' + this.name); }
  delete() { events.push('delete:' + this.name); files.delete(this.uri); }
  async move(target) { files.set(target.uri, files.get(this.uri)); files.delete(this.uri); this.uri = target.uri; }
}
export class Directory {
  constructor(parent, name) { this.uri = parent + '/' + name; }
  get exists() { return true; }
  create() {}
  list() { return [...files.keys()].filter(path => path.startsWith(this.uri + '/')).map(path => new File(path)); }
}
`);
  const { loadManifest, cleanupManifest, persistManifest } = await import(pathToFileURL(join(directory, 'local-manifest-core.mjs')));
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
  console.info('Local manifest integration tests passed');
} finally {
  await rm(directory, { recursive: true, force: true });
}
