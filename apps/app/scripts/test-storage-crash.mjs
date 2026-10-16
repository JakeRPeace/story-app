import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';
import ts from 'typescript';

// Each boot has a new module cache and JS realm. Only Disk.data survives a kill.
// Host operations are poisoned after a kill: catches/finally cannot do more IO.
const scripts = new Map();
for (const name of ['sweep-policy', 'draft-expiry-notice', 'story-summary', 'local-manifest-core', 'local-store', 'local-store.web', 'local-story-repository']) {
  const source = await readFile(new URL(`../src/data/${name}.ts`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  scripts.set(name, new Script(`(function(require, exports) { ${outputText}\n})`, { filename: name }));
}
const realParse = JSON.parse;
const json = stories => JSON.stringify({ version: 2, stories });
const key = 'familystory.localStories.v1';
const now = Date.now();
const privateNote = 'PRIVATE_CRASH_NOTE_f35a';
const privateTitle = 'PRIVATE_CRASH_TITLE_f35a';
const testParentViewer = { id: 'person-parent', role: 'parent' };
const record = (id, platform, extra = {}) => ({
  id: `local-${id}`, readerId: `reader-${id}`, bookshelfId: 'bookshelf-test', state: 'finished',
  createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
  media: platform === 'native' ? { kind: 'file', relativePath: `stories/local-${id}-take.mp4` } : { kind: 'sample', sampleKey: 'sample-recording' },
  title: privateTitle,
  ...extra,
});
const normalize = value => realParse(JSON.stringify(value));

class Kill extends Error {}
class Disk {
  constructor(platform, seed, removed = []) {
    this.platform = platform;
    this.data = new Map(seed);
    this.removed = new Set(removed);
    this.log = [];
    this.reads = new Map();
    this.verified = new Map();
    this.faults = new Set();
    this.rewrite = new Map();
    this.count = 0;
    this.dead = false;
    this.killAt = Infinity;
    this.before = this.readableStories();
    this.manifest = platform === 'native' ? 'document/stories/manifest.json' : key;
    const live = this.data.get(this.manifest);
    let liveVersion;
    try { liveVersion = realParse(live).version; } catch { /* No readable live manifest. */ }
    this.notesBefore = [1, 2].includes(liveVersion) ? this.records(live).filter(story => story.note !== undefined && !this.removed.has(story.id)) : [];
    this.violations = [];
  }
  records(text) {
    try {
      const value = realParse(text);
      const records = Array.isArray(value) ? value : value?.stories;
      return Array.isArray(records) ? records.filter(value => value && /^local-[a-z0-9-]+$/.test(value.id) &&
        ['draft', 'finished'].includes(value.state) && typeof value.readerId === 'string' && typeof value.bookshelfId === 'string' &&
        Number.isFinite(Date.parse(value.createdAt)) && Number.isFinite(Date.parse(value.updatedAt))) : [];
    } catch { return []; }
  }
  readableStories() {
    const copies = new Map();
    for (const [path, text] of this.data) {
      if (this.faults.has(path)) continue;
      for (const story of this.records(text)) {
        if (story.media?.kind === 'file' && !this.data.get(`document/${story.media.relativePath}`)) continue;
        copies.set(story.id, [...(copies.get(story.id) ?? []), path]);
      }
    }
    return copies;
  }
  parse(text, reviver) {
    const value = realParse(text, reviver);
    const valid = (Array.isArray(value) || Array.isArray(value?.stories));
    if (valid || [...this.reads].some(([path, read]) => read === text && path.includes('pending-story-removals.bad-'))) for (const [path, read] of this.reads) if (read === text && this.data.get(path) === text &&
      (valid || path.includes('pending-story-removals.bad-'))) {
      this.verified.set(path, text);
      this.log.push({ op: 'validate', path, text });
    }
    return value;
  }
  checkedReplacement(path, replacement) {
    const before = this.data.get(path);
    // Every manifest/backup overwrite must have a read-back AND parsed stage.
    const document = path === key || path === key + '.tmp' || path.startsWith(`${key}.corrupt-`) || /\/manifest\./.test(path) || path.includes('pending-story-removals.bad-');
    if (before !== undefined && document && replacement !== undefined) {
      const staged = [...this.data].some(([other, text]) => other !== path && text === replacement && this.verified.get(other) === text);
      if (!staged) this.violations.push(`I1: ${path} overwritten without a verified stage`);
    }
    // If this path owns the final readable copy, a verified copy must exist
    // before deletion. Atomic rename transfers an already verified source.
    for (const story of this.records(before)) {
      if (this.removed.has(story.id)) continue;
      const safe = [...this.data].some(([other, text]) => other !== path && this.verified.get(other) === text &&
        this.records(text).some(next => next.id === story.id));
      if (!safe) this.violations.push(`I1: last copy of ${story.id} removed at ${path}`);
    }
  }
  op(op, path, run = () => undefined, extra = {}) {
    if (this.dead) throw new Kill('Process abandoned');
    let result, failure;
    try { result = run(); } catch (error) { failure = error; }
    this.count++;
    this.log.push({ op, path, failed: failure !== undefined, ...extra });
    if (['write', 'truncate', 'unlink', 'rename', 'set', 'remove'].includes(op)) {
      const readable = this.readableStories();
      for (const id of this.before.keys()) if (!this.removed.has(id) && !readable.has(id)) {
        this.violations.push(`I2: ${id} lost after ${op} ${path}`);
      }
    }
    if (this.count === this.killAt) {
      this.dead = true;
      throw new Kill(`Killed after operation ${this.count}: ${op}`);
    }
    if (failure !== undefined) throw failure;
    return result;
  }
  read(path) {
    return this.op('read', path, () => {
      if (this.faults.has(path)) throw new Error('Unreadable file');
      if (!this.data.has(path)) throw new Error('Missing file');
      const text = this.data.get(path);
      this.reads.set(path, text);
      return text;
    });
  }
  write(path, text) {
    // Model a kill during a write as well as immediately after it. This also
    // catches copy(overwrite) implementations that truncate a retained backup.
    this.op('truncate', path, () => {
      this.checkedReplacement(path, text);
      this.data.set(path, ''); this.verified.delete(path);
    });
    this.op('write', path, () => this.data.set(path, this.rewrite.get(path) ?? text));
  }
  unlink(path, replacement) {
    this.op('unlink', path, () => {
      this.checkedReplacement(path, replacement);
      this.data.delete(path); this.verified.delete(path);
    });
  }
  resume() {
    this.dead = false; this.killAt = Infinity; this.count = 0;
    this.reads.clear(); this.verified.clear();
  }
  assertSafe(label) {
    assert.deepEqual(this.violations, [], label);
    for (const id of this.before.keys()) if (!this.removed.has(id)) assert.ok(this.readableStories().has(id), `${label}: ${id} readable`);
    for (const before of this.notesBefore) assert.ok([this.manifest, this.manifest + '.tmp'].some(path =>
      this.records(this.data.get(path)).some(story => story.id === before.id && story.note === before.note)), `${label}: live note for ${before.id} retained`);
  }
  assertBackupsNoteFree(label) {
    for (const [path, text] of this.data) {
      if (path === this.manifest) continue;
      assert.ok(!text.includes(privateNote), `${label}: private note outside live manifest at ${path}`);
      assert.ok(!text.includes(privateTitle), `${label}: private title outside live manifest at ${path}`);
      let parsed;
      try { parsed = realParse(text); } catch { continue; }
      const records = Array.isArray(parsed) ? parsed : parsed?.stories;
      if (Array.isArray(records)) for (const story of records) if (story && typeof story === 'object') {
        assert.equal(Object.hasOwn(story, 'note'), false, `${label}: note in ${path}`);
        assert.equal(Object.hasOwn(story, 'title'), false, `${label}: Story title in recovery copy ${path}`);
      }
    }
  }
}

function filesystem(disk) {
  class File {
    constructor(...parts) { this.uri = parts.map(part => part.uri ?? part).join('/'); }
    get name() { return this.uri.split('/').at(-1); }
    get exists() { return disk.op('exists', this.uri, () => disk.data.has(this.uri)); }
    get size() { return disk.op('size', this.uri, () => Buffer.byteLength(disk.data.get(this.uri) ?? '')); }
    get modificationTime() { return disk.op('mtime', this.uri, () => now - 3600000); }
    get lastModified() { return this.modificationTime; }
    textSync() { return disk.read(this.uri); }
    async text() { return this.textSync(); }
    write(text) { disk.write(this.uri, text); }
    delete() { disk.unlink(this.uri); }
    async copy(target, options = {}) {
      if (target.exists && !options.overwrite) throw new Error('Destination exists');
      const text = this.textSync();
      disk.write(target.uri, text);
    }
    async move(target, options = {}) {
      const source = this.uri, destination = target.uri;
      if (target.exists) {
        if (!options.overwrite) throw new Error('Destination exists');
        // SDK 57 iOS unlinks first; keep this as an independent kill point.
        disk.unlink(destination, disk.data.get(source));
      }
      disk.op('rename', source, () => {
        if (!disk.data.has(source)) throw new Error('Source missing');
        const text = disk.data.get(source), verified = disk.verified.get(source) === text;
        disk.data.set(destination, text); disk.data.delete(source);
        disk.verified.delete(source);
        if (verified) disk.verified.set(destination, text);
        this.uri = destination;
      }, { destination });
    }
  }
  class Directory {
    constructor(...parts) { this.uri = parts.map(part => part.uri ?? part).join('/'); }
    get exists() { return disk.op('directory-exists', this.uri, () => true); }
    create() { disk.op('mkdir', this.uri); }
    list() {
      return disk.op('list', this.uri, () => {
        const prefix = this.uri + '/';
        const names = [...new Set([...disk.data.keys()].filter(path => path.startsWith(prefix)).map(path => path.slice(prefix.length).split('/')[0]))];
        return names.map(name => [...disk.data.keys()].some(path => path.startsWith(prefix + name + '/')) ? new Directory(this, name) : new File(this, name));
      });
    }
  }
  return { File, Directory, Paths: { document: 'document', cache: { uri: 'cache' } } };
}

function storage(disk) {
  const host = Object.create(null);
  Object.defineProperties(host, {
    getItem: { value: name => disk.op('get', name, () => {
      if (disk.faults.has(name)) throw new Error('Unreadable storage');
      const text = disk.data.get(name) ?? null;
      if (text !== null) disk.reads.set(name, text);
      return text;
    }) },
    setItem: { value: (name, text) => disk.op('set', name, () => {
      disk.checkedReplacement(name, text);
      disk.data.set(name, disk.rewrite.get(name) ?? text); disk.verified.delete(name);
    }) },
    removeItem: { value: name => disk.op('remove', name, () => {
      disk.checkedReplacement(name);
      disk.data.delete(name); disk.verified.delete(name);
    }) },
  });
  return new Proxy(host, {
    ownKeys: () => disk.op('keys', 'localStorage', () => [...disk.data.keys(), ...Reflect.ownKeys(host)]),
    getOwnPropertyDescriptor: (target, name) => Reflect.getOwnPropertyDescriptor(target, name) ??
      (disk.data.has(name) ? { enumerable: true, configurable: true, value: disk.data.get(name) } : undefined),
  });
}

function boot(disk) {
  const logs = [];
  const context = createContext({
    __DEV__: true,
    console: { info: (...args) => logs.push(args.join(' ')) },
    JSON: { stringify: JSON.stringify, parse: (text, reviver) => disk.parse(text, reviver) },
    ...(disk.platform === 'web' ? { window: { localStorage: storage(disk), addEventListener() {} } } : {}),
  });
  const modules = new Map();
  const hosts = {
    'expo-file-system': filesystem(disk),
    react: { useSyncExternalStore: (_, get) => get() },
    '@react-native-async-storage/async-storage': { default: storage(disk) },
    '@/fixtures/family': { people: [], readerRelationships: [] },
    '@/fixtures/sample-media': { sampleClipByKey: { 'sample-recording': 1 } },
    './story-repository': { fixtureStoryRepository: { listStories: () => [], getStory: () => undefined }, isStoryVisibleToViewer: (readerId, viewer) => viewer.role === 'parent' || (viewer.role === 'reader' && readerId === viewer.id), PERSONAL_STORY_FALLBACK_TITLE: 'Story', READER_FALLBACK_NAME: 'Reader' },
  };
  const require = name => {
    if (hosts[name]) return hosts[name];
    name = name.replace(/^\.\//, '');
    if (name === 'local-store' && disk.platform === 'web') name += '.web';
    if (modules.has(name)) return modules.get(name);
    const exports = {};
    modules.set(name, exports);
    assert.ok(scripts.has(name), `Unexpected import ${name}`);
    scripts.get(name).runInContext(context)(require, exports);
    return exports;
  };
  return { store: require('./local-store').localStore, core: require('./local-manifest-core'), repo: require('./local-story-repository'), logs };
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
    if (liveOne) assert.deepEqual(normalize(liveOne), one);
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
      name: kind, seed: seed([one, two, { ...removed, state: kind === 'discard' ? 'draft' : 'finished' }], [[backup, json([removed, older])]]), removed: [removed.id],
      run: async world => {
        await world.repo.hydrateLocalStories();
        if (kind === 'discard' && world.repo.getActiveDraft(removed.readerId, removed.bookshelfId)) await world.repo.discardDraft(removed.id);
        else if (kind === 'delete' && world.repo.localStoryRepository.getStory(removed.id, testParentViewer)) await world.repo.deleteStory(removed.id);
        else await world.core.loadManifest(world.store);
      },
      final: async (world, disk) => { await final(world, disk, [one.id, two.id], [removed.id]); assert.ok(![...disk.data.values()].join('').includes(privateNote)); assert.ok(world.store.tombstones().includes(removed.id)); if (platform === 'native') assert.equal(disk.data.has(`document/${removed.media.relativePath}`), false); },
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
        seed: [
          [manifest, json([alreadyImportedDraft])],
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

let crashCount = 0;
for (const platform of ['native', 'web']) {
  for (const flow of scenarios(platform)) {
    const complete = new Disk(platform, flow.seed, flow.removed);
    const initial = boot(complete);
    await flow.run(initial);
    const operations = complete.count;
    complete.assertSafe(`${platform} ${flow.name}: complete`);
    await flow.final(initial, complete);
    complete.assertBackupsNoteFree(`${platform} ${flow.name}: complete`);
    for (let nth = 1; nth <= operations; nth++) {
      const disk = new Disk(platform, flow.seed, flow.removed);
      const world = boot(disk);
      disk.killAt = nth;
      try { await flow.run(world); } catch (error) { assert.ok(disk.dead, `${platform} ${flow.name}, kill ${nth}: unexpected error ${error?.stack ?? error}`); }
      const label = `${platform} ${flow.name}, kill ${nth}/${operations}`;
      assert.ok(disk.dead, `${label}: kill reached`);
      assert.equal(disk.count, nth, `${label}: no IO after kill`);
      disk.assertSafe(label);
      disk.resume();
      const fresh = boot(disk);
      await assert.doesNotReject(fresh.repo.hydrateLocalStories(), `${label}: startup must not throw`);
      assert.equal(fresh.repo.useLocalStories().loadError, false, `${label}: startup must stay usable`);
      disk.assertSafe(`${label}: reload`);
      try {
        // Interrupted protection writes are deliberately flagged on startup.
        // Exercise the application's Repair action before retrying deletion or
        // restore; those actions correctly stay blocked while lists are unreadable.
        if (fresh.repo.useLocalStories().needsCheck) {
          await fresh.repo.repairProtection();
          assert.equal(fresh.repo.useLocalStories().needsCheck, false, `${label}: Repair completed`);
        }
        await flow.run(fresh);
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
console.info(`Storage crash tests passed: ${crashCount} kills, native + web; startup, I1/I2/I3, retries and unrelated Stories checked`);
