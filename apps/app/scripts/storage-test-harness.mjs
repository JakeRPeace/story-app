import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';
import ts from 'typescript';

// Each boot has a new module cache and JS realm. Only Disk.data survives a kill.
// Host operations are poisoned after a kill: catches/finally cannot do more IO.
const scripts = new Map();
for (const name of ['media-sha256', 'story-backup-exclusion', 'sweep-policy', 'draft-expiry-notice', 'story-summary', 'story-title-permissions', 'local-manifest-core', 'local-store', 'local-store.web', 'local-story-repository']) {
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
  constructor(platform, seed, removed = [], discardedClips = [], takeLifecycle) {
    this.platform = platform;
    this.data = new Map(seed);
    this.removed = new Set(removed);
    this.takeLifecycle = takeLifecycle;
    this.log = [];
    this.reads = new Map();
    this.verified = new Map();
    this.faults = new Set();
    this.rewrite = new Map();
    this.count = 0;
    this.clockOffsetMs = 0;
    this.dead = false;
    this.killAt = Infinity;
    this.before = this.readableStories();
    this.retainedFiles = new Map();
    if (platform === 'native') for (const text of this.data.values()) for (const story of this.records(text)) {
      for (const media of [story.media, story.previousMedia]) {
        if (this.removed.has(story.id)) continue;
        const paths = media?.kind === 'file' ? [media.relativePath] : media?.kind === 'segments' ? media.relativePaths : [];
        for (const path of paths) if (!discardedClips.includes(path) && this.data.has(`document/${path}`)) {
          this.retainedFiles.set(`document/${path}`, this.data.get(`document/${path}`));
        }
      }
    }
    this.manifest = platform === 'native' ? 'document/stories/manifest.json' : key;
    const live = this.data.get(this.manifest);
    let liveVersion;
    try { liveVersion = realParse(live).version; } catch { /* No readable live manifest. */ }
    this.notesBefore = [1, 2, 3].includes(liveVersion) ? this.records(live).filter(story => story.note !== undefined && !this.removed.has(story.id)) : [];
    this.violations = [];
    this.earlierBytes = new Map((takeLifecycle?.earlierPaths ?? []).map(path => [path, this.data.get(`document/${path}`)]));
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
        const paths = story.media?.kind === 'file' ? [story.media.relativePath] : story.media?.kind === 'segments' ? story.media.relativePaths : [];
        if (paths.some(path => !this.data.get(`document/${path}`))) continue;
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
    const document = path === key || path === key + '.tmp' || path.startsWith(`${key}.corrupt-`) || /\/manifest\./.test(path) ||
      path.includes('pending-story-removals.bad-') || path.includes('story-removals');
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
      this.violations.push(...this.takeLifecycleViolations());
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
      if (this.takeLifecycle && path.startsWith(`document/stories/${this.takeLifecycle.id}-`) && /\.mp4(?:\.tmp)?$/.test(path)) {
        const tombstones = ['document/stories/tombstones.json', 'document/stories/tombstones.json.tmp'].flatMap(name => {
          try { const values = realParse(this.data.get(name)); return Array.isArray(values) ? values : []; }
          catch { return []; }
        });
        if (!tombstones.includes(path.slice('document/'.length))) this.violations.push(`B: ${path} deleted before its tombstone`);
      }
      this.data.delete(path); this.verified.delete(path);
    });
  }
  resume() {
    this.dead = false; this.killAt = Infinity; this.count = 0;
    this.reads.clear(); this.verified.clear();
  }
  takeLifecycleViolations() {
    if (!this.takeLifecycle) return [];
    // During an atomic promotion the verified stage may be the live copy.
    const current = this.records(this.data.get(this.manifest) ?? this.data.get(this.manifest + '.tmp'))
      .find(story => story.id === this.takeLifecycle.id);
    if (!current) return this.removed.has(this.takeLifecycle.id) ? [] : ['A: earlier take lost its live record'];
    const referenced = new Set([current.media, current.previousMedia].flatMap(media => media?.kind === 'file'
      ? [media.relativePath] : media?.relativePaths ?? []));
    const violations = [];
    for (const [path, bytes] of this.earlierBytes) {
      // A finished newer take releases its predecessor. An unfinished re-record
      // must still own every earlier segment, even when it has new playable media.
      if (current.state === 'finished' && !referenced.has(path)) continue;
      if (!referenced.has(path)) violations.push(`A: unfinished re-record lost earlier reference ${path}`);
      if (this.data.get(`document/${path}`) !== bytes) violations.push(`A: earlier take bytes lost at ${path}`);
    }
    return violations;
  }
  assertSafe(label) {
    assert.deepEqual(this.violations, [], label);
    assert.deepEqual(this.takeLifecycleViolations(), [], `${label}: earlier takes stay playable/referenced until release`);
    for (const id of this.before.keys()) if (!this.removed.has(id)) assert.ok(this.readableStories().has(id), `${label}: ${id} readable`);
    for (const [path, bytes] of this.retainedFiles) assert.equal(this.data.get(path), bytes, `${label}: saved segment bytes retained at ${path}`);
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
    open() {
      let offset = 0;
      return {
        readBytes: length => disk.op('read-bytes', this.uri, () => {
          if (disk.faults.has(this.uri)) throw new Error('Unreadable media');
          const bytes = Buffer.from(disk.data.get(this.uri) ?? '');
          const chunk = bytes.subarray(offset, offset + length); offset += chunk.length; return chunk;
        }),
        close: () => disk.op('close', this.uri),
      };
    }
    async text() { return this.textSync(); }
    write(text) { disk.write(this.uri, text); }
    writeSync(text) { disk.write(this.uri, text); }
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
  return { File, Directory, FileMode: { ReadOnly: 'r' }, Paths: { document: 'document', cache: { uri: 'cache' } } };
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
  const fixtureRelationships = [{ personId: 'reader-release', bookshelfId: 'bookshelf-test', status: 'active' }, { personId: 'person-aunt-sarah', bookshelfId: 'bookshelf-bitsy', status: 'active' }];
  const fixtureBookshelves = [{ id: 'bookshelf-test', ownerId: 'person-parent' }, { id: 'bookshelf-bitsy', ownerId: 'person-parent' }];
  const context = createContext({
    __DEV__: true,
    setTimeout,
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [Date.now() + disk.clockOffsetMs])); }
      static now() { return Date.now() + disk.clockOffsetMs; }
    },
    console: { info: (...args) => logs.push(args.join(' ')) },
    JSON: { stringify: JSON.stringify, parse: (text, reviver) => disk.parse(text, reviver) },
    ...(disk.platform === 'web' ? { window: { localStorage: storage(disk), addEventListener() {} } } : {}),
  });
  const modules = new Map();
  const hosts = {
    'expo-file-system': filesystem(disk),
    expo: { requireOptionalNativeModule: () => null },
    react: { useSyncExternalStore: (_, get) => get() },
    '@react-native-async-storage/async-storage': { default: storage(disk) },
    '@/fixtures/family': { people: [], bookshelves: fixtureBookshelves, readerRelationships: fixtureRelationships },
    '@/fixtures/sample-media': { sampleClipByKey: { 'sample-recording': 1 } },
    './story-repository': {
      fixtureStoryRepository: { listStories: () => [], getStory: () => undefined },
      get canEditStoryTitle() { return require('./story-title-permissions').canEditStoryTitle; },
      get canEditStoryDetails() { return require('./story-title-permissions').canEditStoryDetails; },
      isStoryVisibleToViewer: (readerId, viewer) => viewer.role === 'parent' || (viewer.role === 'reader' && readerId === viewer.id),
      PERSONAL_STORY_FALLBACK_TITLE: 'Story', READER_FALLBACK_NAME: 'Reader',
    },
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
  return { store: require('./local-store').localStore, core: require('./local-manifest-core'), repo: require('./local-story-repository'), logs, fixtureRelationships, fixtureBookshelves };
}


export { Disk, boot, filesystem, json, key, now, privateNote, privateTitle, realParse, record, normalize, testParentViewer };
