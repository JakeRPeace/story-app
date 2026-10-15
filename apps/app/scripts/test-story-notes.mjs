import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { formatWithOptions } from 'node:util';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'story-notes-'));
const originalWindow = globalThis.window;
const originalDev = globalThis.__DEV__;
const consoles = new Map();
const logs = [];
const privateNote = 'PRIVATE_FAMILY_NOTE_7a93f2: Sweet dreams, my listener. ❤️';
try {
  // Use real repositories and both stores, with only platform hosts replaced.
  for (const name of ['sweep-policy', 'local-manifest-core', 'local-store', 'local-store.web', 'local-story-repository', 'story-repository']) {
    const source = await readFile(new URL(`../src/data/${name}.ts`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    await writeFile(join(directory, `${name}.mjs`), outputText
      .replaceAll("'./sweep-policy'", "'./sweep-policy.mjs'")
      .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'")
      .replaceAll("'./story-repository'", "'./story-repository.mjs'")
      .replaceAll("'./local-store'", "'./local-store.mjs'")
      .replaceAll("'@/fixtures/family'", "'./family.mjs'")
      .replaceAll("'@/fixtures/sample-media'", "'./media.mjs'")
      .replaceAll("'react'", "'./react.mjs'")
      .replaceAll("'expo-file-system'", "'./filesystem.mjs'"));
  }
  const family = await readFile(new URL('../src/fixtures/family.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'family.mjs'), ts.transpileModule(family, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);
  await writeFile(join(directory, 'react.mjs'), 'export const useSyncExternalStore = (_, get) => get();');
  await writeFile(join(directory, 'media.mjs'), "export const sampleClipByKey = { 'sample-recording': 1 }, sampleMediaByStoryId = {};");
  await writeFile(join(directory, 'filesystem.mjs'), `
export const files = new Map(), writeFaults = new Set(), readFaults = new Set(), deleteFaults = new Set();
export const Paths = { document: 'document', cache: { uri: 'cache' } };
export class File {
  constructor(parent, name) { this.uri = (parent.uri ?? parent) + (name ? '/' + name : ''); }
  get name() { return this.uri.split('/').at(-1); }
  get exists() { return files.has(this.uri); }
  get size() { return Buffer.byteLength(files.get(this.uri) ?? ''); }
  get modificationTime() { return Date.now(); }
  get lastModified() { return Date.now(); }
  textSync() { if (readFaults.has(this.uri)) throw new Error('Read failed'); if (!this.exists) throw new Error('Missing file'); return files.get(this.uri); }
  async text() { return this.textSync(); }
  write(text) { if (writeFaults.has(this.uri)) throw new Error('Write failed'); files.set(this.uri, text); }
  delete() { if (deleteFaults.has(this.uri)) throw new Error('Delete failed'); files.delete(this.uri); }
  async copy(target, options = {}) {
    if (target.exists && !options.overwrite) throw new Error('Destination exists');
    target.write(this.textSync());
  }
  async move(target, options = {}) {
    if (target.exists && !options.overwrite) throw new Error('Destination exists');
    target.write(this.textSync());
    files.delete(this.uri);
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
  // Small host stubs let us exercise the real review, route and player JSX without a server.
  await writeFile(join(directory, 'ui-host.mjs'), `
export const ui = { repo: null, os: 'ios', hooks: [], cursor: 0, sources: [], dismisses: 0, storyId: '' };
export const jsx = (type, props = {}) => typeof type === 'function' ? type(props) : { type, props };
export const jsxs = jsx, Fragment = 'Fragment';
export const useState = initial => {
  const index = ui.cursor++;
  if (!(index in ui.hooks)) ui.hooks[index] = typeof initial === 'function' ? initial() : initial;
  return [ui.hooks[index], value => { ui.hooks[index] = value; }];
};
export const useRef = value => ({ current: value }), useEffect = () => {}, useCallback = value => value;
export const useFocusEffect = () => {}, clearAutoplayRequest = () => {};
export const useSyncExternalStore = (_, get) => get();
export const useEvent = (_, __, initial) => initial, useEventListener = () => {};
export const useVideoPlayer = source => {
  ui.sources.push(source);
  return { status: 'readyToPlay', addListener: () => ({ remove() {} }) };
};
export const Platform = { get OS() { return ui.os; } }, StyleSheet = { create: value => value };
export const Keyboard = { dismiss() { ui.dismisses++; } };
export const useHeaderHeight = () => 92;
export const useAuth = () => ({ session: { identity: { role: 'reader', id: 'person-aunt-sarah' } } });
export const useLocalStories = () => ui.repo.useLocalStories();
export const useLocalSearchParams = () => ({ id: ui.storyId });
export const router = { replace() {} }, storyRepository = { listStoryIds: () => [] };
export const confirmDiscard = async () => true, confirmRecordAgain = async () => true;
export const confirmDismissPendingCheck = async () => true, confirmKeepRecovered = async () => true, confirmStartFresh = async () => true;
export const hapticSuccess = () => {}, hapticLightImpact = () => {};
export const createDraft = (...args) => ui.repo.createDraft(...args);
export const saveDraftClip = (...args) => ui.repo.saveDraftClip(...args);
export const finishDraft = (...args) => ui.repo.finishDraft(...args);
export const discardDraft = (...args) => ui.repo.discardDraft(...args);
export const assignRecoveredRecordingReader = (...args) => ui.repo.assignRecoveredRecordingReader(...args);
export const keepRecoveredRecording = (...args) => ui.repo.keepRecoveredRecording(...args);
export const getDraftPlaybackSource = (...args) => ui.repo.getDraftPlaybackSource(...args);
export const hasMediaError = () => false, setMediaFocusable = () => {}, subscribeToMediaElement = () => () => {};
export const playMedia = async () => {}, reloadMedia = async () => {}, restartMedia = async () => {};
export const consumeAutoplay = () => false, requestAutoplay = () => {};
export const Palette = {}, SpacingScale = {}, FontFamily = {}, Radii = {}, MaxContentWidth = 800, BookshelfMaxWidth = 800;
export const View = 'View', Text = 'Text', TextInput = 'TextInput', Pressable = 'Pressable', ScrollView = 'ScrollView';
export const SafeAreaView = 'SafeAreaView', KeyboardAvoidingView = 'KeyboardAvoidingView', VideoView = 'VideoView';
export const ThemedText = 'ThemedText', ThemedView = 'ThemedView', CameraRecorder = 'CameraRecorder';
export const PlayerButton = 'PlayerButton', PlayerLinkButton = 'PlayerLinkButton', PlayerButtonRow = 'PlayerButtonRow';
export const ReaderAvatar = 'ReaderAvatar', StoryDate = 'StoryDate';
export const BookshelfHeader = 'BookshelfHeader', EmptyBookshelf = 'EmptyBookshelf', RecoveredRecordingCard = 'RecoveredRecordingCard', StoryCard = 'StoryCard';
export { STORY_NOTE_MAX_LENGTH, NeedsCheckError, PENDING_TAKE_CHECK_MESSAGE, PENDING_TAKE_UNSAVED_MESSAGE, PROTECTION_CHECK_MESSAGE } from './local-manifest-core.mjs';
`);
  const uiModules = {
    '@/components/record/draft-review': './ui-draft-review.mjs',
    '@/components/story-note': './ui-story-note.mjs',
    '@/components/player/story-player': './ui-story-player.mjs',
  };
  for (const [path, output] of [
    ['components/record/draft-review.tsx', 'ui-draft-review.mjs'],
    ['components/story-note.tsx', 'ui-story-note.mjs'],
    ['components/player/story-player.tsx', 'ui-story-player.mjs'],
    ['app/record.tsx', 'ui-record.mjs'],
    ['app/story/[id].tsx', 'ui-details.mjs'],
    ['app/index.tsx', 'ui-bookshelf.mjs'],
  ]) {
    const source = await readFile(new URL(`../src/${path}`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    await writeFile(join(directory, output), outputText.replace(/from (['"])([^'"]+)\1/g,
      (_, quote, name) => `from '${uiModules[name] ?? './ui-host.mjs'}'`)
      .replace("require('@/components/dev/dev-login-panel')", "({ DevLoginPanel: 'DevLoginPanel' })"));
  }
  globalThis.__DEV__ = true;
  const { ui } = await import(pathToFileURL(join(directory, 'ui-host.mjs')));
  const { default: Record } = await import(pathToFileURL(join(directory, 'ui-record.mjs')));
  const { default: Details } = await import(pathToFileURL(join(directory, 'ui-details.mjs')));
  const { default: Bookshelf } = await import(pathToFileURL(join(directory, 'ui-bookshelf.mjs')));
  const { DraftReview } = await import(pathToFileURL(join(directory, 'ui-draft-review.mjs')));
  const { StoryPlayer } = await import(pathToFileURL(join(directory, 'ui-story-player.mjs')));
  const { StoryNote } = await import(pathToFileURL(join(directory, 'ui-story-note.mjs')));
  const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object'
    ? [value, ...nodes(value.props?.children)] : [];
  const byId = (tree, id) => nodes(tree).find(node => node.props?.testID === id);
  const render = component => { ui.cursor = 0; return component(); };
  const settle = () => new Promise(resolve => setImmediate(resolve));
  // Capture every public console method, including object/format-string logging.
  for (const name of Object.getOwnPropertyNames(console)) {
    if (name.startsWith('_') || name === 'Console' || typeof console[name] !== 'function') continue;
    consoles.set(name, console[name]);
    console[name] = (...args) => logs.push(formatWithOptions({ depth: null }, ...args));
  }
  const { MANIFEST_VERSION, migrateManifest, loadManifest, persistManifest, validManifestRecord, removeStoryNotesFromBackup, sanitizeStoryNote } = await import(pathToFileURL(join(directory, 'local-manifest-core.mjs')));
  const { files, writeFaults, readFaults, deleteFaults } = await import(pathToFileURL(join(directory, 'filesystem.mjs')));
  const { fixtureStoryRepository } = await import(pathToFileURL(join(directory, 'story-repository.mjs')));
  const { stories: fixtureStories } = await import(pathToFileURL(join(directory, 'family.mjs')));
  const fixture = fixtureStories.find(story => fixtureStoryRepository.getStory(story.id));
  fixture.note = privateNote;
  assert.equal(fixtureStoryRepository.getStory(fixture.id).note, privateNote);
  delete fixture.note;

  let launchId = 0;
  const key = 'familystory.localStories.v1'; // Keep the existing web storage address.
  const manifestPath = 'document/stories/manifest.json';
  const now = new Date().toISOString();
  const base = {
    id: 'local-note-test', readerId: 'person-aunt-sarah', bookshelfId: 'bookshelf-bitsy',
    state: 'finished', createdAt: now, updatedAt: now,
    media: { kind: 'sample', sampleKey: 'sample-recording' },
  };
  const unknown = { id: 'future-record', media: { relativePath: 'stories/future.mp4' }, future: { keep: true } };
  for (const platform of ['native', 'web']) {
    const webFaults = new Set();
    const webReadFaults = new Set();
    const webDeleteFaults = new Set();
    const storage = Object.defineProperties({}, {
      getItem: { value(name) { if (webReadFaults.has(name)) throw new Error('Read failed'); return this[name] ?? null; } },
      setItem: { value(name, value) { if (webFaults.has(name)) throw new Error('Write failed'); this[name] = value; } },
      removeItem: { value(name) { if (webDeleteFaults.has(name)) throw new Error('Delete failed'); delete this[name]; } },
    });
    if (platform === 'web') globalThis.window = { localStorage: storage, addEventListener() {} };
    else delete globalThis.window;
    const { localStore: store } = await import(pathToFileURL(join(directory, `local-store${platform === 'web' ? '.web' : ''}.mjs`)));
    const persisted = () => platform === 'native' ? files.get(manifestPath) : storage[key];
    const allPersisted = () => platform === 'native' ? [...files.values()].join('\n') : Object.values(storage).join('\n');
    const put = (name, json) => platform === 'native' ? files.set(name, json) : storage[name] = json;
    const backupName = platform === 'native' ? 'manifest.corrupt-123.json' : `${key}.corrupt-123`;
    const backupPath = platform === 'native' ? 'document/stories/' + backupName : backupName;
    const fault = (enabled, path) => {
      const faults = platform === 'native' ? writeFaults : webFaults;
      const name = path ?? (platform === 'native' ? manifestPath + '.tmp' : key);
      if (enabled) faults.add(name); else faults.delete(name);
    };
    const reset = (records = [], version = MANIFEST_VERSION) => {
      files.clear(); writeFaults.clear(); readFaults.clear(); deleteFaults.clear(); webFaults.clear(); webReadFaults.clear(); webDeleteFaults.clear();
      for (const name of Object.keys(storage)) delete storage[name];
      put(platform === 'native' ? manifestPath : key, JSON.stringify({ version, stories: records }));
    };
    const launch = async () => {
      const id = ++launchId;
      const source = await readFile(join(directory, 'local-story-repository.mjs'), 'utf8');
      const path = join(directory, `repository-${platform}-${id}.mjs`);
      await writeFile(path, source.replaceAll("'./local-store.mjs'", `'./local-store${platform === 'web' ? '.web' : ''}.mjs?launch=${id}'`));
      const repo = await import(pathToFileURL(path));
      await repo.hydrateLocalStories();
      assert.equal(repo.useLocalStories().loadError, false);
      return repo;
    };
    const queued = () => JSON.parse(persisted()).pendingNoteScrubs ?? [];
    const backupText = () => platform === 'native' ? files.get(backupPath) : storage[backupPath];

    // Previous-version manifests migrate without adding fields or losing unknown data.
    const old = { version: MANIFEST_VERSION - 1, stories: [base, unknown, null] };
    assert.deepEqual(migrateManifest(old), { version: MANIFEST_VERSION, stories: old.stories });
    reset(old.stories, old.version);
    const oldJson = persisted();
    const loaded = await loadManifest(store);
    assert.deepEqual(loaded.records, old.stories);
    assert.equal(loaded.recoveryPending, false);
    assert.equal(persisted(), oldJson); // Loading stays read-only under recovery protection.
    await persistManifest(store, loaded.records);
    assert.equal(JSON.parse(persisted()).version, MANIFEST_VERSION);
    assert.deepEqual(JSON.parse(persisted()).stories, old.stories);

    // Save -> finish -> cold load exposes the trimmed note through StoryRepository.
    reset([], 1);
    const repo = await launch();
    const draft = await repo.createDraft(base.readerId, base.bookshelfId);
    await repo.saveDraftClip(draft.id, { sampleKey: 'sample-recording' }, 12000);
    assert.equal(repo.getDraftPlaybackSource(draft.id), 1);
    fault(true);
    await assert.rejects(repo.finishDraft(draft.id, base.readerId, { note: privateNote }), /Write failed/);
    assert.equal(repo.localStoryRepository.getStory(draft.id), undefined);
    assert.equal(allPersisted().includes(privateNote), false);
    fault(false);
    await repo.finishDraft(draft.id, base.readerId, { note: ` \n${privateNote}\n ` });
    assert.equal(JSON.parse(persisted()).stories[0].note, privateNote);
    const cold = await launch();
    assert.equal(cold.localStoryRepository.getStory(draft.id).note, privateNote);
    assert.equal(cold.useLocalStories().repository.listStories(base.bookshelfId).find(story => story.id === draft.id).note, privateNote);

    // Delete both the live note and copies in retained recovery backups.
    const saved = JSON.parse(persisted()).stories[0];
    const other = { ...base, id: 'local-other-note', note: 'Keep this other note' };
    put(backupPath, JSON.stringify({ version: 1, stories: [saved, other, unknown] }));
    await cold.localStoryRepository.deleteStory(draft.id);
    assert.equal(allPersisted().includes(privateNote), false);
    assert.deepEqual((await store.listCorruptBackups(true)).map(backup => JSON.parse(backup.json).stories), [
      [{ ...saved, note: undefined }, other, unknown].map(record => JSON.parse(JSON.stringify(record))),
    ]);
    assert.equal((await launch()).localStoryRepository.getStory(draft.id), undefined);
    await cold.restoreOlderStories(base.bookshelfId);
    assert.equal(cold.localStoryRepository.getStory(draft.id), undefined); // Tombstones prevent resurrection.
    assert.equal(cold.localStoryRepository.getStory(other.id).note, other.note);

    // Bad optional values never quarantine or drop an otherwise valid Story.
    const cases = [
      [undefined, undefined], [null, undefined], [42, undefined], [false, undefined],
      [[], undefined], [{ family: privateNote }, undefined], [' \n\t ', undefined],
      ['  A short note.\n ', 'A short note.'], ['x'.repeat(350), 'x'.repeat(280)],
      [' \n' + '❤️'.repeat(150) + '\n ', '❤️'.repeat(140)],
      ['😀'.repeat(300), '😀'.repeat(280)],
      ['x'.repeat(279) + '😀extra', 'x'.repeat(279) + '😀'],
      ['A\u0000\u0001\t\u000b\u001f\u007f\u0080\u0085\u009fB\r\nC\rD\nE', 'AB\nC\nD\nE'],
    ];
    for (const [input, expected] of cases) {
      reset([{ ...base, note: input }, unknown]);
      const result = await loadManifest(store);
      assert.equal(result.recoveryPending, false);
      assert.equal(result.records.length, 2);
      assert.equal(validManifestRecord(result.records[0]), true);
      assert.equal(result.records[0].note, expected);
      if (expected === undefined) assert.equal(Object.hasOwn(result.records[0], 'note'), false);
      assert.deepEqual(result.records[1], unknown);
      await persistManifest(store, result.records);
      assert.equal(JSON.parse(persisted()).stories[0].note, expected);
      assert.equal((await launch()).localStoryRepository.getStory(base.id).note, expected);
    }

    // Saving strips every C0/C1 control except newlines, as does read sanitizing.
    const controls = Array.from({ length: 160 }, (_, code) => code)
      .filter(code => (code < 32 || code >= 127) && code !== 10 && code !== 13)
      .map(code => String.fromCodePoint(code)).join('');
    const dirtyNote = ` A${controls}B\r\nC\rD\nE `;
    assert.equal(sanitizeStoryNote(dirtyNote), 'AB\nC\nD\nE');
    reset([{ ...base, state: 'draft' }]);
    const sanitizing = await launch();
    await sanitizing.finishDraft(base.id, base.readerId, { note: dirtyNote });
    assert.equal(JSON.parse(persisted()).stories[0].note, 'AB\nC\nD\nE');
    assert.equal((await launch()).localStoryRepository.getStory(base.id).note, 'AB\nC\nD\nE');

    // Whitespace-only input is absent after saving; existing callers still work.
    for (const options of [undefined, { note: ' \n\t ' }, { note: { unexpected: true } }]) {
      reset([{ ...base, state: 'draft' }]);
      const current = await launch();
      await current.finishDraft(base.id, base.readerId, options);
      assert.equal(Object.hasOwn(JSON.parse(persisted()).stories[0], 'note'), false);
    }

    // A saved draft's note is erased on discard, including resolved backups.
    reset([{ ...base, state: 'draft', note: privateNote }]);
    put(backupPath, JSON.stringify([{ ...base, note: privateNote }, other]));
    await store.clearRecoveryFlags([backupName], false);
    const discarding = await launch();
    await discarding.discardDraft(base.id);
    assert.equal(allPersisted().includes(privateNote), false);
    assert.equal(discarding.getActiveDraft(base.readerId, base.bookshelfId), undefined);

    // Erase-all manifest writes also scrub notes from backups, retaining media metadata.
    reset([{ ...base, note: privateNote }, other]);
    put(backupPath, JSON.stringify({ version: 1, stories: [{ ...base, note: privateNote }, other, unknown] }));
    await persistManifest(store, []);
    assert.deepEqual(JSON.parse(persisted()).stories, []);
    assert.equal(allPersisted().includes(privateNote), false);
    assert.equal(allPersisted().includes(other.note), false);
    assert.deepEqual(JSON.parse((await store.listCorruptBackups(true))[0].json).stories, [base, { ...base, id: other.id }, unknown]);

    // If clearing completed work fails, the committed queue survives for the next load.
    reset([{ ...base, note: privateNote }]);
    put(backupPath, JSON.stringify([{ ...base, note: privateNote }, other]));
    let manifestWrites = 0;
    const interruptedClear = {
      ...store,
      async writeManifest(json) {
        if (++manifestWrites === 2) throw new Error('Queue clear interrupted');
        await store.writeManifest(json);
      },
    };
    await persistManifest(interruptedClear, []);
    assert.deepEqual(JSON.parse(persisted()).stories, []);
    assert.deepEqual(queued(), [base.id]);
    assert.deepEqual(JSON.parse(backupText()), [base, other]);
    assert.equal((await launch()).useLocalStories().noteScrubNeedsCheck, false);
    assert.deepEqual(queued(), []);

    // Complete ids independently, preserving unfinished ids across later writes.
    reset([{ ...base, note: privateNote }, other]);
    put(backupPath, JSON.stringify([{ ...base, note: privateNote }]));
    const secondBackupPath = platform === 'native' ? backupPath.replace('123', '456') : `${key}.corrupt-456`;
    const brokenOther = JSON.stringify([other]).slice(0, -1);
    put(secondBackupPath, brokenOther);
    await persistManifest(store, []);
    assert.deepEqual(queued(), [other.id]);
    assert.deepEqual(JSON.parse(backupText()), [base]);
    await persistManifest(store, [base]);
    assert.deepEqual(queued(), [other.id]);
    const partiallyRepaired = await launch();
    assert.equal(partiallyRepaired.useLocalStories().noteScrubNeedsCheck, true);
    put(secondBackupPath, JSON.stringify([other]));
    await partiallyRepaired.repairStoryNotes();
    assert.deepEqual(queued(), []);
    const secondBackup = (await store.listCorruptBackups(true)).find(backup => backup.name.includes('456'));
    assert.deepEqual(JSON.parse(secondBackup.json), [{ ...base, id: other.id }]);

    // A failed manifest write must not change backups or publish the deletion.
    const failingRecord = {
      ...base, note: privateNote,
      ...(platform === 'native' ? { media: { kind: 'file', relativePath: 'stories/local-note-test-take.mp4' } } : {}),
    };
    reset([failingRecord]);
    if (platform === 'native') files.set('document/' + failingRecord.media.relativePath, 'synthetic media');
    put(backupPath, JSON.stringify({ version: 1, stories: [failingRecord, other, unknown] }));
    const failing = await launch();
    const originalBackup = backupText();
    fault(true);
    await assert.rejects(failing.localStoryRepository.deleteStory(base.id), /Write failed/);
    assert.equal(JSON.parse(persisted()).stories[0].note, privateNote);
    assert.equal(failing.localStoryRepository.getStory(base.id).note, privateNote);
    assert.equal(backupText(), originalBackup);
    assert.deepEqual(queued(), []);
    if (platform === 'native') assert.equal(files.has('document/' + failingRecord.media.relativePath), true);
    fault(false);

    // Backup write failures defer erasure after committing removal and its queue.
    fault(true, backupPath);
    await failing.localStoryRepository.deleteStory(base.id);
    assert.deepEqual(JSON.parse(persisted()).stories, []);
    assert.equal(failing.localStoryRepository.getStory(base.id), undefined);
    assert.deepEqual(queued(), [base.id]);
    assert.equal(failing.useLocalStories().noteScrubNeedsCheck, true);
    assert.equal(backupText(), originalBackup);
    assert.equal((await store.listCorruptBackups(true)).length, 1);
    const temporaryPath = platform === 'native' ? backupPath.replace(/\.json$/, '.note-erasure.json') : `${backupPath}.note-erasure.json`;
    assert.ok(platform === 'native' ? files.has(temporaryPath) : Object.hasOwn(storage, temporaryPath));
    if (platform === 'native') assert.equal(files.has('document/' + failingRecord.media.relativePath), false);
    const deferred = await launch();
    assert.equal(deferred.useLocalStories().noteScrubNeedsCheck, true);
    fault(false, backupPath);
    await deferred.repairStoryNotes();
    assert.equal(platform === 'native' ? files.has(temporaryPath) : Object.hasOwn(storage, temporaryPath), false);
    assert.deepEqual(queued(), []);
    assert.equal(deferred.useLocalStories().noteScrubNeedsCheck, false);
    assert.equal(allPersisted().includes(privateNote), false);

    // Expiry, dedupe, Discard and Delete all succeed with a matching unreadable backup.
    const broken = JSON.stringify({ stories: [{ ...base, note: privateNote }] }).slice(0, -1);
    for (const action of ['expiry', 'dedupe', 'discard', 'delete']) {
      const expiring = { ...base, state: 'draft', createdAt: new Date(Date.now() - 15 * 86400000).toISOString(), note: privateNote };
      const duplicate = { ...base, state: 'draft', note: privateNote };
      const newest = { ...duplicate, id: 'local-newer-draft', updatedAt: new Date(Date.now() + 1000).toISOString(), note: undefined };
      reset(action === 'expiry' ? [expiring] : action === 'dedupe' ? [duplicate, newest] : [{ ...base, state: action === 'discard' ? 'draft' : 'finished', note: privateNote }]);
      put(backupPath, broken);
      const removing = await launch();
      if (action === 'discard') await removing.discardDraft(base.id);
      if (action === 'delete') await removing.localStoryRepository.deleteStory(base.id);
      assert.equal(JSON.parse(persisted()).stories.some(record => record.id === base.id), false);
      assert.deepEqual(queued(), [base.id]);
      assert.equal(backupText(), broken);
      assert.equal(removing.useLocalStories().loadError, false);
      assert.equal(removing.useLocalStories().needsCheck, false); // Does not block other removals.
      assert.equal(removing.useLocalStories().noteScrubNeedsCheck, true);
      const relaunched = await launch();
      assert.deepEqual(queued(), [base.id]);
      assert.equal(relaunched.useLocalStories().noteScrubNeedsCheck, true);

      // The actual Bookshelf offers Repair and keeps the needs-a-check state on retry.
      ui.repo = relaunched; ui.hooks = [];
      let shelf = render(Bookshelf);
      assert.ok(byId(shelf, 'story-notes-needs-check'));
      assert.equal(byId(shelf, 'repair-story-notes').props.label, 'Repair');
      byId(shelf, 'repair-story-notes').props.onPress();
      await settle();
      shelf = render(Bookshelf);
      assert.ok(byId(shelf, 'story-notes-needs-check'));
      assert.equal(nodes(shelf).some(node => node.props?.children === 'Something went wrong. Please try again.'), false);

      put(backupPath, JSON.stringify({ version: 1, stories: [{ ...base, note: privateNote }, other, unknown] }));
      if (action === 'expiry' || action === 'dedupe') {
        // A successful read on the next load completes the persisted work.
        const repaired = await launch();
        assert.equal(repaired.useLocalStories().noteScrubNeedsCheck, false);
      } else {
        byId(shelf, 'repair-story-notes').props.onPress();
        await settle();
        assert.equal(byId(render(Bookshelf), 'story-notes-needs-check'), undefined);
      }
      assert.deepEqual(queued(), []);
      assert.deepEqual(JSON.parse(backupText()).stories, [base, other, unknown]);
    }

    // A backup that cannot even be read also defers, including during expiry.
    for (const action of ['expiry', 'discard', 'delete']) {
      reset([{ ...base, state: action === 'delete' ? 'finished' : 'draft', note: privateNote,
        ...(action === 'expiry' ? { createdAt: new Date(Date.now() - 15 * 86400000).toISOString() } : {}) }]);
      put(backupPath, JSON.stringify([base, { ...other, note: privateNote }]));
      const faults = platform === 'native' ? readFaults : webReadFaults;
      faults.add(backupPath);
      const unreadable = await launch();
      if (action === 'discard') await unreadable.discardDraft(base.id);
      if (action === 'delete') await unreadable.deleteStory(base.id);
      assert.deepEqual(queued(), [base.id]);
      assert.equal(unreadable.useLocalStories().noteScrubNeedsCheck, true);
      faults.delete(backupPath);
      await unreadable.repairStoryNotes();
      assert.deepEqual(queued(), []);
      assert.equal(JSON.parse(backupText())[1].note, privateNote); // Unrelated note stays.
    }

    // Leftover erasure files are never backups, even when their cleanup fails once.
    reset([base]);
    put(temporaryPath, broken);
    const deletionFaults = platform === 'native' ? deleteFaults : webDeleteFaults;
    deletionFaults.add(temporaryPath);
    assert.equal(store.corruptBackupExists(true), false);
    assert.deepEqual(await store.listCorruptBackups(true), []);
    await launch();
    assert.equal(store.corruptBackupExists(true), false);
    deletionFaults.delete(temporaryPath);
    await launch();
    assert.equal(platform === 'native' ? files.has(temporaryPath) : Object.hasOwn(storage, temporaryPath), false);
    if (platform === 'web') {
      const legacy = `${backupPath}.note-erasure`;
      put(legacy, broken);
      assert.equal(store.corruptBackupExists(true), false);
      await launch();
      assert.equal(Object.hasOwn(storage, legacy), false);
    }

    // Exact parsed ids and raw tokens avoid matching a longer Story id.
    const short = { ...base, id: 'local-abc', note: privateNote };
    const longer = { ...base, id: 'local-abcd', note: 'Keep the longer id note' };
    for (const json of [JSON.stringify([longer]), JSON.stringify([longer]).slice(0, -1), '{"id":"abcd" broken']) {
      reset([short]); put(backupPath, json);
      const exact = await launch();
      await exact.deleteStory(short.id);
      assert.deepEqual(queued(), []);
      assert.equal(backupText(), json);
      assert.equal(exact.useLocalStories().noteScrubNeedsCheck, false);
    }
    assert.deepEqual(removeStoryNotesFromBackup('{"id":"abcd" broken', ['abc']).pendingIds, []);
    assert.deepEqual(removeStoryNotesFromBackup('{"id":"local-\\u0061bc" broken', [short.id]).pendingIds, [short.id]);

    // Invalid records keep their notes and all unknown fields on load, save and repair.
    const invalid = { ...base, state: 'future', note: ` \u0000${privateNote} `, future: { keep: true } };
    reset([other, invalid]);
    const invalidLoaded = await loadManifest(store);
    assert.deepEqual(invalidLoaded.records[1], invalid);
    await persistManifest(store, invalidLoaded.records);
    assert.deepEqual(JSON.parse(persisted()).stories[1], invalid);
    reset([{ ...base, note: privateNote }]);
    const invalidBackup = JSON.stringify({ version: 99, stories: [invalid, other, unknown] });
    put(backupPath, invalidBackup);
    const preserving = await launch();
    await preserving.deleteStory(base.id);
    assert.equal(backupText(), invalidBackup);
    assert.deepEqual(queued(), [base.id]);
    await preserving.repairStoryNotes();
    assert.equal(backupText(), invalidBackup);
    assert.deepEqual(queued(), [base.id]);
    const mixed = removeStoryNotesFromBackup(JSON.stringify([invalid, { ...base, note: privateNote }, other]), [base.id]);
    assert.deepEqual(JSON.parse(mixed.json), [invalid, base, other]);
    assert.deepEqual(mixed.pendingIds, [base.id]);

    // Native saved file takes also resolve for review, with no storage paths in logs.
    if (platform === 'native') {
      const media = { kind: 'file', relativePath: 'stories/local-note-test-take.mp4' };
      reset([{ ...base, media, state: 'draft', note: privateNote }]);
      files.set('document/' + media.relativePath, 'synthetic media');
      const recorded = await launch();
      assert.equal(recorded.getDraftPlaybackSource(base.id), 'document/' + media.relativePath);
      await recorded.discardDraft(base.id);
      assert.equal(files.has('document/' + media.relativePath), false);
      assert.equal(allPersisted().includes(privateNote), false);
    }

    // Real review JSX uses the sample source, live counter, labels and header-aware avoidance.
    for (const os of platform === 'native' ? ['ios', 'android'] : ['web']) {
      reset([{ ...base, state: 'draft' }]);
      ui.repo = await launch();
      ui.os = os; ui.hooks = []; ui.sources = [];
      let tree = render(Record);
      assert.equal(ui.sources.at(-1), 1);
      assert.equal(byId(tree, 'draft-preview').props.nativeControls, true);
      assert.equal(byId(tree, 'draft-preview').props.playsInline, true);
      const avoidance = nodes(tree).find(node => node.type === 'KeyboardAvoidingView');
      assert.equal(avoidance.props.behavior, os === 'ios' ? 'padding' : os === 'android' ? 'height' : undefined);
      assert.equal(avoidance.props.keyboardVerticalOffset, 92);
      const scroll = nodes(tree).find(node => node.type === 'ScrollView');
      assert.equal(scroll.props.keyboardShouldPersistTaps, 'handled');
      assert.equal(scroll.props.keyboardDismissMode, os === 'ios' ? 'interactive' : 'on-drag');
      const input = byId(tree, 'story-note-input');
      assert.equal(input.props.maxLength, undefined);
      assert.equal(input.props.multiline, true);
      assert.equal(input.props.returnKeyType, os === 'web' ? undefined : 'done');
      assert.equal(input.props.enterKeyHint, 'done');
      assert.equal(input.props.submitBehavior, 'blurAndSubmit');
      assert.equal(input.props.blurOnSubmit, os === 'web' ? true : undefined);
      assert.equal(input.props.accessibilityLabel, 'Note to Bitsy');
      const visibilityHint = 'Anyone who can watch this Story on this Bookshelf will see this note.';
      assert.equal(input.props.accessibilityHint, visibilityHint);
      assert.ok(nodes(tree).some(node => node.props?.children === visibilityHint));
      for (const value of ['😀'.repeat(300), 'x'.repeat(279) + '😀extra']) {
        byId(tree, 'story-note-input').props.onChangeText(value);
        tree = render(Record);
        assert.equal(byId(tree, 'story-note-input').props.value, Array.from(value).slice(0, 280).join(''));
        const count = nodes(tree).find(node => node.props?.accessibilityLiveRegion === 'polite');
        assert.equal(count.props.children, '280/280');
        assert.equal(count.props.accessibilityLabel, '280 of 280 characters used');
      }
      input.props.onChangeText('  ' + privateNote + '  ');
      tree = render(Record);
      const counter = nodes(tree).find(node => node.props?.accessibilityLiveRegion === 'polite');
      assert.equal(counter.props.children, `${Array.from(privateNote).length + 4}/280`);
      assert.equal(byId(tree, 'story-note-input').props.value, '  ' + privateNote + '  ');
      assert.equal(Object.hasOwn(JSON.parse(persisted()).stories[0], 'note'), false);
      const restarted = await launch();
      assert.equal(restarted.getActiveDraft(base.readerId, base.bookshelfId).note, undefined);
      const dismisses = ui.dismisses;
      byId(tree, 'story-note-input').props.onSubmitEditing();
      assert.equal(ui.dismisses, dismisses + 1);
      byId(tree, 'finish-story').props.onPress();
      await settle();
      const story = ui.repo.localStoryRepository.getStory(base.id);
      assert.equal(story.note, privateNote);
      assert.equal(nodes(StoryNote({ story })).some(node => Object.hasOwn(node.props ?? {}, 'selectable')), false);
      ui.storyId = base.id; ui.hooks = [];
      assert.equal(nodes(render(Details)).filter(node => node.props?.testID === 'story-note').length, 1);
      ui.hooks = [];
      assert.equal(nodes(render(() => StoryPlayer({ story }))).filter(node => node.props?.testID === 'story-note').length, 1);
      ui.hooks = [];
      assert.equal(byId(render(() => StoryPlayer({ story: { ...story, note: undefined } })), 'story-note'), undefined);
      assert.equal(StoryNote({ story: { ...story, note: undefined } }), null);
      const fallback = DraftReview({ source: 1, listenerName: '  ', note: '', onChangeNote() {}, busy: true });
      assert.equal(byId(fallback, 'story-note-input').props.accessibilityLabel, 'Note to your listener');
      assert.equal(byId(fallback, 'story-note-input').props.editable, false);
    }
  }
  assert.deepEqual(removeStoryNotesFromBackup('{unrelated broken data', [base.id]), { json: '{unrelated broken data', pendingIds: [], scrubbedIds: [] });
  assert.ok(logs.length > 0, 'Development diagnostics must actually run');
  assert.equal(logs.some(log => log.includes('PRIVATE_FAMILY_NOTE_7a93f2')), false, 'Private family notes must never be logged');
} finally {
  for (const [name, original] of consoles) console[name] = original;
  if (originalWindow === undefined) delete globalThis.window; else globalThis.window = originalWindow;
  if (originalDev === undefined) delete globalThis.__DEV__; else globalThis.__DEV__ = originalDev;
  await rm(directory, { recursive: true, force: true });
}
console.info('Story note migration, persistence, erasure, no-log and review UI tests passed (native + web)');
