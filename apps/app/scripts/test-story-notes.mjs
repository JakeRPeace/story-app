import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { formatWithOptions } from 'node:util';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'story-notes-'));
const originalWindow = globalThis.window;
// These synthetic browser hosts exercise the CAS fallback; do not borrow Node's
// process-scoped navigator.locks, which can outlive rejected fixture writes.
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: undefined });
const originalDev = globalThis.__DEV__;
const consoles = new Map();
const logs = [];
const privateNote = 'PRIVATE_FAMILY_NOTE_7a93f2: Sweet dreams, my listener. ❤️';
const privateTitle = 'PRIVATE_FAMILY_TITLE_7a93f2';
const testParentViewer = { id: 'person-parent', role: 'parent' };
const readerViewerFor = record => ({ id: record.readerId, role: 'reader' });
try {
  // Use real repositories and both stores, with only platform hosts replaced.
  for (const name of ['media-sha256', 'story-backup-exclusion', 'sweep-policy', 'draft-expiry-notice', 'story-summary', 'story-title-permissions', 'local-manifest-core', 'local-store', 'local-store.web', 'local-story-repository', 'story-repository']) {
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
      .replaceAll("'./story-title-permissions'", "'./story-title-permissions.mjs'")
      .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'")
      .replaceAll("'./story-repository'", "'./story-repository.mjs'")
      .replaceAll("'./local-store'", "'./local-store.mjs'")
      .replaceAll("'@react-native-async-storage/async-storage'", "'./async-storage.mjs'")
      .replaceAll("'@/fixtures/family'", "'./family.mjs'")
      .replaceAll("'@/fixtures/sample-media'", "'./media.mjs'")
      .replaceAll("'react'", "'./react.mjs'")
      .replaceAll("'expo-file-system'", "'./filesystem.mjs'"));
  }
  await writeFile(join(directory, 'expo.mjs'), 'export const requireOptionalNativeModule = () => null;');
  const family = await readFile(new URL('../src/fixtures/family.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'family.mjs'), ts.transpileModule(family, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);
  await writeFile(join(directory, 'react.mjs'), 'export const useSyncExternalStore = (_, get) => get();');
  await writeFile(join(directory, 'async-storage.mjs'), `
export const values = new Map();
export default {
  async getItem(key) { return values.get(key) ?? null; },
  async setItem(key, value) { values.set(key, value); },
  async removeItem(key) { values.delete(key); },
};
`);
  await writeFile(join(directory, 'media.mjs'), "export const sampleClipByKey = { 'sample-recording': 1 }, sampleMediaByStoryId = {};");
  await writeFile(join(directory, 'filesystem.mjs'), `
export const files = new Map(), writeFaults = new Set(), readFaults = new Set(), deleteFaults = new Set();
export const Paths = { document: 'document', cache: { uri: 'cache' } };
export const FileMode = { ReadOnly: 'r' };
export class File {
  constructor(...parts) { this.uri = parts.map(part => part.uri ?? part).join('/'); }
  get name() { return this.uri.split('/').at(-1); }
  get exists() { return files.has(this.uri); }
  get size() { return Buffer.byteLength(files.get(this.uri) ?? ''); }
  get modificationTime() { return 1770000000000; }
  get lastModified() { return 1770000000000; }
  textSync() { if (readFaults.has(this.uri)) throw new Error('Read failed'); if (!this.exists) throw new Error('Missing file'); return files.get(this.uri); }
  open() { let offset = 0; return { readBytes: length => { const bytes = Buffer.from(this.textSync()); const part = bytes.subarray(offset, offset + length); offset += part.length; return part; }, close() {} }; }
  async text() { return this.textSync(); }
  write(text) { if (writeFaults.has(this.uri)) throw new Error('Write failed'); files.set(this.uri, text); }
  writeSync(text) { this.write(text); }
  delete() { if (deleteFaults.has(this.uri)) throw new Error('Delete failed'); files.delete(this.uri); }
  async copy(target, options = {}) {
    if (target.exists && !options.overwrite) throw new Error('Destination exists');
    target.write(this.textSync());
  }
  async move(target, options = {}) {
    if (target.exists && !options.overwrite) throw new Error('Destination exists');
    target.write(files.get(this.uri));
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
export const ui = { repo: null, os: 'ios', hooks: [], cursor: 0, sources: [], dismisses: 0, storyId: '', bookshelfId: undefined, playableSourceResult: null, session: { identity: { role: 'reader', id: 'person-aunt-sarah' } } };
export const jsx = (type, props = {}) => typeof type === 'function' ? type(props) : { type, props };
export const jsxs = jsx, Fragment = 'Fragment';
export const useState = initial => {
  const index = ui.cursor++;
  if (!(index in ui.hooks)) ui.hooks[index] = typeof initial === 'function' ? initial() : initial;
  return [ui.hooks[index], value => { ui.hooks[index] = value; }];
};
export const useRef = value => ({ current: value }), useEffect = () => {}, useCallback = value => value, useMemo = create => create();
export const useFocusEffect = () => {}, clearAutoplayRequest = () => {};
export const useNavigation = () => ({ addListener: () => () => {}, dispatch() {}, getState: () => ({ routes: [], index: 0 }) });
export const usePreventRemove = () => () => {};
export const useSyncExternalStore = (_, get) => get();
export const useEvent = (_, __, initial) => initial, useEventListener = () => {};
export const confirmStoryRemoval = async () => true;
export const safePlaybackErrorMessage = message => message || 'unknown';
export const usePlayableSources = sources => ui.playableSourceResult ?? ({ sources, failed: false, pending: false, retry() {} });
export const useVideoPlayer = source => {
  ui.sources.push(source);
  return { status: 'readyToPlay', addListener: () => ({ remove() {} }) };
};
export const Platform = { get OS() { return ui.os; } }, StyleSheet = { create: value => value };
export const Keyboard = { dismiss() { ui.dismisses++; } };
export const useHeaderHeight = () => 92;
export const useSafeAreaInsets = () => ({ top: 0, right: 0, bottom: 0, left: 0 });
export const addSafeAreaInset = (padding, inset) => padding + Math.max(0, inset);
export const useAuth = () => ({ provider: 'local', status: 'signed-in', session: ui.session });
export const resolveStoryViewer = session => {
  if (session) {
    const role = session.identity.role;
    if (role !== 'parent' && role !== 'reader') return null;
    return { id: session.identity.id, role };
  }
  return null;
};
export const useLocalStories = () => ui.repo.useLocalStories();
export const useAppStories = useLocalStories;
export const useLocalSearchParams = () => ({ id: ui.storyId, bookshelfId: ui.bookshelfId });
export const router = { replace() {} }, storyRepository = { listStoryIds: () => [] };
export const fixtureStoryRepository = storyRepository;
export const resolveRecordingBookshelf = (bookshelves, requestedId) => {
  if (requestedId) {
    const bookshelf = bookshelves.find(item => item.id === requestedId);
    return bookshelf ? { kind: 'selected', bookshelf } : { kind: 'unavailable' };
  }
  if (bookshelves.length === 1) return { kind: 'selected', bookshelf: bookshelves[0] };
  if (bookshelves.length > 1) return { kind: 'pick', bookshelves };
  return { kind: 'unavailable' };
};
export const filterActiveReaderBookshelves = bookshelves => bookshelves.filter(shelf => shelf.viewerRole === 'reader');
export const initialBookshelfSelection = (bookshelves, startedId) => bookshelves.length
  ? [bookshelves.some(shelf => shelf.id === startedId) ? startedId : bookshelves[0].id] : [];
export const restoreBookshelfSelection = (persisted, bookshelves, startedId, reservedId) => {
  const allowed = new Set(bookshelves.map(shelf => shelf.id));
  const selected = [...new Set((persisted ?? []).filter(id => allowed.has(id)))];
  if (reservedId && allowed.has(reservedId) && !selected.includes(reservedId)) selected.unshift(reservedId);
  if (!selected.length) selected.push(...initialBookshelfSelection(bookshelves, startedId));
  return selected;
};
export const shouldShowBookshelfPicker = bookshelves => bookshelves.length > 1;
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
  if (result.includes(id)) return result.length <= 1 ? result : result.filter(value => value !== id);
  return [...result, id];
};
export const canEditStoryTitle = (story, viewer) => Boolean(story && viewer && viewer.role === 'reader' && viewer.id && story.readerId === viewer.id);
export const canEditStoryDetails = canEditStoryTitle;
export const canDeleteStory = (story, viewer) => Boolean(story && viewer && viewer.id && story.readerId === viewer.id);
export const canUnlinkStoryFromBookshelf = (story, viewer, hosted) => Boolean(hosted && viewer?.role === 'parent' && story && !canDeleteStory(story, viewer));
export const displayStoryTitle = (title, fallback) => title?.trim() || fallback?.trim() || 'Untitled Story';
export const confirmDiscard = async () => true, confirmLeaveRecording = async () => true, confirmRecordAgain = async () => true;
export const confirmDismissPendingCheck = async () => true, confirmKeepRecovered = async () => true, confirmStartFresh = async () => true;
export const hapticSuccess = () => {}, hapticLightImpact = () => {};
export const isLocalDevToolsEnabled = () => typeof globalThis.__DEV__ !== 'undefined' && !!globalThis.__DEV__;
export const createDraft = (...args) => ui.repo.createDraft(...args);
export const saveDraftClip = (...args) => ui.repo.saveDraftClip(...args);
export const saveDraftTitle = (...args) => ui.repo.saveDraftTitle(...args);
export const saveDraftBookshelfSelection = (...args) => ui.repo.saveDraftBookshelfSelection(...args);
export const saveDraftStorySelection = (...args) => ui.repo.saveDraftStorySelection(...args);
export const finishDraft = (...args) => ui.repo.finishDraft(...args);
export const submitDraft = async (...args) => ({ storyId: args[0], linkedBookshelfIds: await ui.repo.finishDraft(...args) });
export const discardDraft = (...args) => ui.repo.discardDraft(...args);
export const assignRecoveredRecordingReader = (...args) => ui.repo.assignRecoveredRecordingReader(...args);
export const keepRecoveredRecording = (...args) => ui.repo.keepRecoveredRecording(...args);
export const submitRecoveredRecording = async (...args) => ({ storyId: args[0], linkedBookshelfIds: await ui.repo.finishDraft(...args) });
export const getDraftPlaybackSource = (...args) => ui.repo.getDraftPlaybackSource(...args);
export const attachHlsSource = () => () => {}, hasMediaError = () => false, setMediaFocusable = () => {}, subscribeToMediaElement = () => () => {};
export const playMedia = async () => {}, reloadMedia = async () => {}, restartMedia = async () => {}, loadSourceAndPlay = async () => {};
export const consumeAutoplay = () => false, requestAutoplay = () => {};
export const Palette = {}, SpacingScale = {}, FontFamily = {}, Radii = {}, MaxContentWidth = 800, BookshelfMaxWidth = 800;
export const ActivityIndicator = 'ActivityIndicator', View = 'View', Text = 'Text', TextInput = 'TextInput', Pressable = 'Pressable', ScrollView = 'ScrollView';
export const SafeAreaView = 'SafeAreaView', KeyboardAvoidingView = 'KeyboardAvoidingView', VideoView = 'VideoView';
export const ThemedText = 'ThemedText', ThemedView = 'ThemedView', CameraRecorder = 'CameraRecorder', StorySelection = 'StorySelection';
export const BookshelfPicker = 'BookshelfPicker';
export const PlayerButton = 'PlayerButton', PlayerLinkButton = 'PlayerLinkButton', PlayerButtonRow = 'PlayerButtonRow';
export const ReaderAvatar = 'ReaderAvatar', StoryDate = 'StoryDate';
export const BookshelfHeader = 'BookshelfHeader', EmptyBookshelf = 'EmptyBookshelf', RecoveredRecordingCard = 'RecoveredRecordingCard', StoryCard = 'StoryCard';
export { normalizeStoryTitleInput, STORY_NOTE_MAX_LENGTH, STORY_TITLE_MAX_LENGTH, NeedsCheckError, PENDING_TAKE_CHECK_MESSAGE, PENDING_TAKE_UNSAVED_MESSAGE, PROTECTION_CHECK_MESSAGE } from './local-manifest-core.mjs';
`);
  const uiModules = {
    '@/components/record/draft-review': './ui-draft-review.mjs',
    '@/components/player/source-loading-status': './ui-source-loading-status.mjs',
    '@/components/story-note': './ui-story-note.mjs',
    '@/components/player/story-player': './ui-story-player.mjs',
    '@/components/player/signed-playback': './ui-signed-playback.mjs',
    '@/components/player/player-back': './ui-player-back.mjs',
    '@/components/player/player-back-prevention': './ui-player-back-prevention.mjs',
  };
  for (const [path, output] of [
    ['components/record/draft-review.tsx', 'ui-draft-review.mjs'],
    ['components/player/source-loading-status.tsx', 'ui-source-loading-status.mjs'],
    ['components/story-note.tsx', 'ui-story-note.mjs'],
    ['components/player/story-player.tsx', 'ui-story-player.mjs'],
    ['components/player/signed-playback.ts', 'ui-signed-playback.mjs'],
    ['components/player/player-back.ts', 'ui-player-back.mjs'],
    ['components/player/player-back-prevention.ts', 'ui-player-back-prevention.mjs'],
    ['app/record.tsx', 'ui-record.mjs'],
    ['app/story/[id].tsx', 'ui-details.mjs'],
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
  const { MANIFEST_VERSION, migrateManifest, loadManifest, persistManifest, validManifestRecord, sanitizeStoryNote, sanitizeStoryTitle } = await import(pathToFileURL(join(directory, 'local-manifest-core.mjs')));
  const { displayStoryTitle } = await import(pathToFileURL(join(directory, 'story-summary.mjs')));
  assert.equal(displayStoryTitle(undefined), 'Untitled Story');
  assert.equal(displayStoryTitle('  \n\t '), 'Untitled Story');
  assert.equal(displayStoryTitle('  \n\t ', 'A prompt fallback'), 'A prompt fallback');
  assert.equal(displayStoryTitle('  ', 'The Book Title'), 'The Book Title');
  assert.equal(displayStoryTitle('\t', '  '), 'Untitled Story');
  assert.equal(displayStoryTitle(undefined, 'A prompt fallback'), 'A prompt fallback');
  assert.equal(displayStoryTitle('  A Story  '), 'A Story');
  const { files, writeFaults, readFaults, deleteFaults } = await import(pathToFileURL(join(directory, 'filesystem.mjs')));
  const { fixtureStoryRepository } = await import(pathToFileURL(join(directory, 'story-repository.mjs')));
  const { stories: fixtureStories } = await import(pathToFileURL(join(directory, 'family.mjs')));
  const fixture = fixtureStories.find(story => fixtureStoryRepository.getStory(story.id, testParentViewer));
  fixture.note = privateNote;
  assert.equal(fixtureStoryRepository.getStory(fixture.id, testParentViewer).note, privateNote);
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
    const backupText = () => platform === 'native' ? files.get(backupPath) : storage[backupPath];
    const assertBackupsNoteFree = () => {
      const entries = platform === 'native' ? [...files] : Object.entries(storage);
      for (const [name, text] of entries) {
        if (name === (platform === 'native' ? manifestPath : key)) continue;
        assert.equal(text.includes(privateNote), false, `${platform}: private note outside live manifest at ${name}`);
        assert.equal(text.includes(privateTitle), false, `${platform}: private Story title outside live manifest at ${name}`);
        let parsed;
        try { parsed = JSON.parse(text); } catch { continue; }
        const records = Array.isArray(parsed) ? parsed : parsed?.stories;
        if (Array.isArray(records)) for (const record of records) {
          if (record && typeof record === 'object') {
            assert.equal(Object.hasOwn(record, 'note'), false, `${platform}: note in ${name}`);
            assert.equal(Object.hasOwn(record, 'title'), false, `${platform}: Story title in recovery copy ${name}`);
          }
        }
      }
    };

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
    assert.equal(repo.localStoryRepository.getStory(draft.id, testParentViewer), undefined);
    assert.equal(allPersisted().includes(privateNote), false);
    fault(false);
    await repo.finishDraft(draft.id, base.readerId, { note: ` \n${privateNote}\n ` });
    assert.equal(JSON.parse(persisted()).stories[0].note, privateNote);
    assertBackupsNoteFree();
    const cold = await launch();
    assert.equal(cold.localStoryRepository.getStory(draft.id, testParentViewer).note, privateNote);
    assert.equal(cold.useLocalStories().repository.listStories(base.bookshelfId, testParentViewer).find(story => story.id === draft.id).note, privateNote);

    // Old array/envelope backups, including resolved copies and future records,
    // migrate once without touching live data or unrelated metadata.
    const saved = { ...JSON.parse(persisted()).stories[0], title: privateTitle };
    const other = { ...base, id: 'local-other-note', note: 'Keep this other note', title: privateTitle };
    const future = { ...unknown, note: privateNote, title: privateTitle };
    put(backupPath, JSON.stringify({ version: 99, stories: [saved, other, future], metadata: { keep: true } }));
    await store.clearRecoveryFlags([backupName], false);
    const migrated = await launch();
    assert.equal(migrated.localStoryRepository.getStory(draft.id, testParentViewer).note, privateNote);
    const migratedBackup = JSON.parse(backupText());
    assert.equal(migratedBackup.metadata.keep, true);
    assert.deepEqual(migratedBackup.stories, [
      JSON.parse(JSON.stringify({ ...saved, note: undefined, title: undefined })),
      { ...base, id: other.id }, unknown,
    ]);
    assertBackupsNoteFree();
    const afterMigration = allPersisted();
    fault(true, backupPath + '.tmp');
    await loadManifest(store); // A migrated backup never needs another write.
    assert.equal(allPersisted(), afterMigration);
    fault(false, backupPath + '.tmp');

    // Soft deletion hides the Story while retaining its note for restoration;
    // recovery copies never include that note.
    await assert.rejects(migrated.localStoryRepository.deleteStory(draft.id), {
      message: 'Story unavailable',
    });
    await assert.rejects(migrated.localStoryRepository.deleteStory(draft.id, testParentViewer), {
      message: 'Could not delete this Story. Please try again.',
    });
    await assert.rejects(migrated.localStoryRepository.deleteStory(draft.id, { id: 'person-other-reader', role: 'reader' }), {
      message: 'Could not delete this Story. Please try again.',
    });
    const parentCreator = { id: draft.readerId, role: 'parent' };
    await migrated.localStoryRepository.deleteStory(draft.id, parentCreator);
    assert.equal(migrated.localStoryRepository.getStory(draft.id, parentCreator), undefined);
    assert.equal(allPersisted().includes(privateNote), true);
    assertBackupsNoteFree();
    await migrated.localStoryRepository.restoreDeletedStory(draft.id, parentCreator);
    assert.equal(migrated.localStoryRepository.getStory(draft.id, parentCreator).note, privateNote);
    await migrated.localStoryRepository.deleteStory(draft.id, readerViewerFor(draft));
    assert.equal(allPersisted().includes(privateNote), true);
    assertBackupsNoteFree();
    assert.equal((await launch()).localStoryRepository.getStory(draft.id, testParentViewer), undefined);
    await migrated.restoreOlderStories(base.bookshelfId);
    assert.equal(migrated.localStoryRepository.getStory(draft.id, testParentViewer), undefined); // Tombstones prevent resurrection.
    assert.equal(migrated.localStoryRepository.getStory(other.id, testParentViewer).note, undefined);
    assertBackupsNoteFree();

    // Bad optional values never quarantine or drop an otherwise valid Story.
    const bidiAndZeroWidth = [
      '\u061c', '\u180e',
      ...Array.from({ length: 0x200f - 0x200b + 1 }, (_, index) => String.fromCodePoint(0x200b + index)),
      ...Array.from({ length: 0x202e - 0x202a + 1 }, (_, index) => String.fromCodePoint(0x202a + index)),
      ...Array.from({ length: 0x2064 - 0x2060 + 1 }, (_, index) => String.fromCodePoint(0x2060 + index)),
      ...Array.from({ length: 0x2069 - 0x2066 + 1 }, (_, index) => String.fromCodePoint(0x2066 + index)),
      '\ufeff',
    ].join('');
    const cases = [
      [undefined, undefined], [null, undefined], [42, undefined], [false, undefined],
      [[], undefined], [{ family: privateNote }, undefined], [' \n\t ', undefined],
      ['  A short note.\n ', 'A short note.'], ['x'.repeat(350), 'x'.repeat(280)],
      [' \n' + '❤️'.repeat(150) + '\n ', '❤️'.repeat(140)],
      ['😀'.repeat(300), '😀'.repeat(280)],
      ['x'.repeat(279) + '😀extra', 'x'.repeat(279) + '😀'],
      ['A\u0000\u0001\t\u000b\u001f\u007f\u0080\u0085\u009fB\r\nC\rD\nE', 'AB\nC\nD\nE'],
      [`A${bidiAndZeroWidth}B`, 'AB'],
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
      assert.equal((await launch()).localStoryRepository.getStory(base.id, testParentViewer).note, expected);
    }

    // A new optional title is a safe addition to old and current manifests.
    const titleCases = [
      [undefined, undefined], [null, undefined], [42, undefined], [false, undefined],
      [{ private: privateNote }, undefined], [' \n\t ', undefined],
      ['  A short Story title  ', 'A short Story title'],
      ['A\u0000\u0001\tB\r\nC', 'A B C'],
      ['  ' + 'x'.repeat(60) + '  ', 'x'.repeat(60)],
      ['x'.repeat(61), 'x'.repeat(60)],
      ['😀'.repeat(61), '😀'.repeat(60)],
    ];
    for (const [input, expected] of titleCases) {
      const source = { ...base, ...(input === undefined ? {} : { title: input }) };
      reset([source], MANIFEST_VERSION - 1);
      const result = await loadManifest(store);
      assert.equal(result.needsCheck, false);
      assert.equal(result.records.length, 1, 'a malformed optional title cannot hide a valid Story');
      assert.equal(result.records[0].title, expected);
      assert.equal(validManifestRecord(result.records[0]), true);
      assert.equal(sanitizeStoryTitle(input), expected);
      await persistManifest(store, result.records);
      const persistedTitle = JSON.parse(persisted()).stories[0];
      if (expected === undefined) assert.equal(Object.hasOwn(persistedTitle, 'title'), false);
      else assert.equal(persistedTitle.title, expected);
      const summary = (await launch()).localStoryRepository.getStory(base.id, testParentViewer);
      assert.equal(summary.title, expected ?? 'Untitled Story');
      assert.equal(summary.customTitle, expected);
    }

    // The draft's Book / Personal selection rides onto the finished Story (synthetic titles only).
    for (const [selection, expected] of [
      [{ type: 'book-reading', book: { title: '  Synthetic Book Title  ', author: 'Sample Author', source: 'manual' } },
        { type: 'book-reading', title: 'Synthetic Book Title', author: 'Sample Author' }],
      [{ type: 'book-reading', book: { title: 'Synthetic Curated Book', source: 'curated', bookId: 'book-peter-rabbit' } },
        { type: 'book-reading', title: 'Synthetic Curated Book', author: undefined }],
      [{ type: 'personal', prompt: 'A synthetic prompt about summer' },
        { type: 'personal', title: 'A synthetic prompt about summer', author: undefined }],
      [{ type: 'personal' }, { type: 'personal', title: 'Untitled Story', author: undefined }],
      [undefined, { type: 'personal', title: 'Untitled Story', author: undefined }],
    ]) {
      reset([{ ...base, state: 'draft', title: undefined, ...(selection ? { storySelection: selection } : {}) }]);
      const selected = await launch();
      await selected.finishDraft(base.id, base.readerId);
      const finished = (await launch()).localStoryRepository.getStory(base.id, testParentViewer);
      assert.equal(finished.type, expected.type);
      assert.equal(finished.title, expected.title);
      assert.equal(finished.author, expected.author);
      assert.equal(finished.customTitle, undefined, 'the Book title is a fallback, not a custom title');
    }
    reset([{ ...base, state: 'draft', title: 'Reader title', storySelection: { type: 'book-reading', book: { title: 'Synthetic Book Title', source: 'manual' } } }]);
    const customOverBook = await launch();
    await customOverBook.finishDraft(base.id, base.readerId);
    assert.equal(customOverBook.localStoryRepository.getStory(base.id, testParentViewer).title, 'Reader title');
    assert.equal(customOverBook.localStoryRepository.getStory(base.id, testParentViewer).type, 'book-reading');

    // The Reader may edit a saved title; other Readers and Parents fail closed.
    reset([{ ...base, state: 'draft' }]);
    const titled = await launch();
    await titled.finishDraft(base.id, base.readerId, { title: '  A story to remember  ' });
    let titledStory = titled.localStoryRepository.getStory(base.id, testParentViewer);
    assert.equal(titledStory.title, 'A story to remember');
    assert.equal(titledStory.customTitle, 'A story to remember');
    await assert.rejects(
      titled.localStoryRepository.updateStoryTitle(titledStory, 'Parent edit', testParentViewer),
      /Only the Reader who recorded this Story can change its title\./,
    );
    await assert.rejects(
      titled.localStoryRepository.updateStoryTitle(titledStory, 'Other Reader edit', { id: 'person-grandma', role: 'reader' }),
      /Only the Reader who recorded this Story can change its title\./,
    );
    await titled.localStoryRepository.updateStoryTitle(titledStory, 'A newer title', { id: base.readerId, role: 'reader' });
    titledStory = titled.localStoryRepository.getStory(base.id, testParentViewer);
    assert.equal(titledStory.title, 'A newer title');
    await titled.localStoryRepository.updateStoryTitle(titledStory, undefined, { id: base.readerId, role: 'reader' });
    titledStory = titled.localStoryRepository.getStory(base.id, testParentViewer);
    assert.equal(titledStory.title, 'Untitled Story');
    assert.equal(titledStory.customTitle, undefined);

    // Saving strips every C0/C1 control except newlines, as does read sanitizing.
    const controls = Array.from({ length: 160 }, (_, code) => code)
      .filter(code => (code < 32 || code >= 127) && code !== 10 && code !== 13)
      .map(code => String.fromCodePoint(code)).join('');
    const dirtyNote = ` A${controls}B\r\nC\rD\nE `;
    assert.equal(sanitizeStoryNote(dirtyNote), 'AB\nC\nD\nE');
    assert.equal(sanitizeStoryNote(`A${bidiAndZeroWidth}B`), 'AB');
    reset([{ ...base, state: 'draft' }]);
    const sanitizing = await launch();
    await sanitizing.finishDraft(base.id, base.readerId, { note: dirtyNote });
    assert.equal(JSON.parse(persisted()).stories[0].note, 'AB\nC\nD\nE');
    assert.equal((await launch()).localStoryRepository.getStory(base.id, testParentViewer).note, 'AB\nC\nD\nE');

    // Whitespace-only input is absent after saving; existing callers still work.
    for (const options of [undefined, { note: ' \n\t ' }, { note: { unexpected: true } }]) {
      reset([{ ...base, state: 'draft' }]);
      const current = await launch();
      await current.finishDraft(base.id, base.readerId, options);
      assert.equal(Object.hasOwn(JSON.parse(persisted()).stories[0], 'note'), false);
    }

    // Restoring any old backup brings back Stories without notes, including
    // future records, while keeping the notes of current live Stories.
    reset([{ ...base, note: privateNote }]);
    put(backupPath, JSON.stringify([{ ...other, note: privateNote, title: privateTitle }, { ...unknown, note: privateNote, title: privateTitle }]));
    const restoring = await launch();
    assertBackupsNoteFree();
    await restoring.restoreOlderStories(base.bookshelfId);
    assert.equal(restoring.localStoryRepository.getStory(base.id, testParentViewer).note, privateNote);
    const restoredWithoutTitle = restoring.localStoryRepository.getStory(other.id, testParentViewer);
    assert.equal(restoredWithoutTitle.note, undefined);
    assert.equal(restoredWithoutTitle.title, 'Untitled Story');
    assert.equal(restoredWithoutTitle.customTitle, undefined);
    assert.equal(Object.hasOwn(JSON.parse(persisted()).stories.find(record => record.id === other.id), 'title'), false,
      'restoring a title-free backup keeps the display fallback out of storage');
    assert.deepEqual(JSON.parse(persisted()).stories.find(record => record.id === unknown.id), unknown);
    assertBackupsNoteFree();

    // A saved draft's note disappears on discard, including resolved backups.
    reset([{ ...base, state: 'draft', note: privateNote }]);
    put(backupPath, JSON.stringify([{ ...base, note: privateNote }, other]));
    await store.clearRecoveryFlags([backupName], false);
    const discarding = await launch();
    await discarding.discardDraft(base.id);
    assert.equal(allPersisted().includes(privateNote), false);
    assert.equal(discarding.getActiveDraft(base.readerId, base.bookshelfId), undefined);
    assertBackupsNoteFree();

    // Erase-all writes remove live notes without any per-Story backup work.
    reset([{ ...base, note: privateNote }, other]);
    put(backupPath, JSON.stringify({ version: 1, stories: [{ ...base, note: privateNote }, other, unknown] }));
    await loadManifest(store);
    await persistManifest(store, []);
    const { revision, ...clearedManifest } = JSON.parse(persisted());
    assert.deepEqual(clearedManifest, { version: MANIFEST_VERSION, stories: [] });
    if (platform === 'web') assert.ok(Number.isSafeInteger(revision) && revision > 0);
    assert.equal(allPersisted().includes(privateNote), false);
    assert.equal(allPersisted().includes(other.note), false);
    assert.deepEqual(JSON.parse(backupText()).stories, [base, { ...base, id: other.id }, unknown]);
    assertBackupsNoteFree();

    // Live commits must still fail before publishing deletion or deleting media.
    const failingRecord = {
      ...base, note: privateNote,
      ...(platform === 'native' ? { media: { kind: 'file', relativePath: 'stories/local-note-test-take.mp4' } } : {}),
    };
    reset([failingRecord]);
    if (platform === 'native') files.set('document/' + failingRecord.media.relativePath, 'synthetic media');
    put(backupPath, JSON.stringify({ version: 1, stories: [failingRecord, other, unknown] }));
    await store.clearRecoveryFlags([backupName], false);
    const failing = await launch();
    assert.equal(failing.useLocalStories().needsCheck, false, `${platform}: delete failure fixture must start writable`);
    const originalBackup = backupText();
    fault(true);
    await assert.rejects(failing.localStoryRepository.deleteStory(base.id, readerViewerFor(base)), /Write failed/);
    assert.equal(JSON.parse(persisted()).stories[0].note, privateNote);
    assert.equal(failing.localStoryRepository.getStory(base.id, testParentViewer).note, privateNote);
    assert.equal(backupText(), originalBackup);
    if (platform === 'native') assert.equal(files.has('document/' + failingRecord.media.relativePath), true);
    fault(false);
    await failing.localStoryRepository.deleteStory(base.id, readerViewerFor(base));
    assert.equal(allPersisted().includes(privateNote), true);
    assert.equal(failing.localStoryRepository.getStory(base.id, readerViewerFor(base)), undefined);
    assertBackupsNoteFree();

    // Migration write failures keep the original and its Stories, surface a
    // needs-check state, and can be retried through the Bookshelf Repair action.
    reset([{ ...base, note: privateNote }]);
    put(backupPath, JSON.stringify([other]));
    fault(true, backupPath + '.tmp');
    const migrationFailure = await launch();
    assert.equal(migrationFailure.useLocalStories().needsCheck, true);
    assert.equal(migrationFailure.localStoryRepository.getStory(base.id, testParentViewer).note, privateNote);
    assert.equal(JSON.parse(backupText())[0].note, other.note);
    const migrationReload = await launch();
    assert.equal(migrationReload.useLocalStories().needsCheck, true); // The failed one-time strip remains visible after relaunch.
    fault(false, backupPath + '.tmp');
    await migrationReload.repairProtection();
    assert.equal(migrationReload.useLocalStories().needsCheck, false);
    assert.equal(JSON.parse(backupText())[0].note, undefined);
    assertBackupsNoteFree();

    // Malformed and IO-unreadable backups are quarantined without a startup lock.
    // Old drafts beyond the race guard plus explicit discard/delete remain available.
    for (const action of ['expiry', 'dedupe', 'discard', 'delete']) {
      const expiring = { ...base, state: 'draft', media: null, createdAt: new Date(Date.now() - 15 * 86400000).toISOString(),
        updatedAt: new Date(Date.now() - 15 * 86400000).toISOString(), note: privateNote };
      const duplicate = { ...base, state: 'draft', media: null, updatedAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(), note: privateNote };
      const newest = { ...duplicate, id: 'local-newer-draft', updatedAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(), note: undefined };
      reset(action === 'expiry' ? [expiring] : action === 'dedupe' ? [duplicate, newest] : [{ ...base, state: action === 'discard' ? 'draft' : 'finished', note: privateNote }]);
      put(backupPath, '{broken');
      const removing = await launch();
      if (action === 'discard') await removing.discardDraft(base.id);
      if (action === 'delete') await removing.localStoryRepository.deleteStory(base.id, readerViewerFor(base));
      const removed = JSON.parse(persisted()).stories.find(record => record.id === base.id);
      if (action === 'delete') {
        assert.equal(typeof removed?.removedAt, 'string');
        assert.equal(removing.localStoryRepository.getStory(base.id, readerViewerFor(base)), undefined);
      } else {
        assert.equal(removed, undefined);
      }
      assert.equal(backupText(), undefined);
      const entries = platform === 'native' ? [...files] : Object.entries(storage);
      const badPrefix = platform === 'native' ? backupPath + '.bad-' : backupPath + '.json.bad-';
      const badBackup = entries.find(([name]) => name.startsWith(badPrefix));
      assert.ok(badBackup);
      assert.deepEqual(JSON.parse(badBackup[1]), { quarantined: true, reason: 'parse-failed', at: JSON.parse(badBackup[1]).at });
      assert.equal(badBackup[1].includes('{broken'), false);
      assert.equal(removing.useLocalStories().needsCheck, false);
      assertBackupsNoteFree();
      assert.equal((await launch()).useLocalStories().needsCheck, false);
    }
    reset([{ ...base, note: privateNote }]);
    put(backupPath, JSON.stringify([other.id]));
    const readingFaults = platform === 'native' ? readFaults : webReadFaults;
    readingFaults.add(backupPath);
    const unreadable = await launch();
    assert.equal(unreadable.useLocalStories().needsCheck, false);
    assert.equal(unreadable.localStoryRepository.getStory(base.id, testParentViewer).note, privateNote);
    if (platform === 'native') {
      const unreadableAside = [...files].find(([name]) => name.startsWith(backupPath + '.bad-'));
      assert.ok(unreadableAside);
      assert.equal(unreadableAside[1], JSON.stringify([other.id])); // A failed read keeps the original bytes.
    } else assert.equal(storage[backupPath], JSON.stringify([other.id]));
    readingFaults.delete(backupPath);
    await launch();
    assertBackupsNoteFree();

    // Quarantine and rotation archive note-free copies of even future records.
    const invalid = { ...base, state: 'future', note: ` \u0000${privateNote} `, future: { keep: true } };
    reset([other, invalid]);
    const invalidLoaded = await loadManifest(store);
    assert.deepEqual(invalidLoaded.records[1], invalid); // Live validation stays lossless.
    await persistManifest(store, invalidLoaded.records);
    assert.deepEqual(JSON.parse(persisted()).stories[1], invalid);
    reset([{ ...base, note: privateNote }, invalid], 99);
    const quarantined = await launch();
    assert.deepEqual(JSON.parse(persisted()).stories, []);
    assertBackupsNoteFree();
    await quarantined.restoreOlderStories(base.bookshelfId);
    assert.equal(quarantined.localStoryRepository.getStory(base.id, testParentViewer).note, undefined);
    assertBackupsNoteFree();

    for (const method of ['load', 'save']) {
      reset([{ ...base, note: privateNote }]);
      put(platform === 'native' ? manifestPath + '.tmp' : key + '.tmp',
        JSON.stringify({ version: MANIFEST_VERSION, stories: [other, invalid] }));
      if (method === 'load') await loadManifest(store);
      else await store.writeManifest(JSON.stringify({ version: MANIFEST_VERSION, stories: [{ ...base, note: privateNote }] }));
      assert.equal(JSON.parse(persisted()).stories[0].note, privateNote);
      assertBackupsNoteFree();
      const rotated = (await store.listCorruptBackups(true)).flatMap(backup => {
        const parsed = JSON.parse(backup.json);
        return Array.isArray(parsed) ? parsed : parsed.stories;
      });
      assert.ok(rotated.some(record => record.id === other.id));
      assert.ok(rotated.some(record => record.future?.keep));
    }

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

    // Camera flips and fallback pauses save ordered segments without dropping
    // protection: review plays each segment and discard tombstones all paths.
    if (platform === 'native') {
      reset([]);
      const segmented = await launch();
      const draft = await segmented.createDraft(base.readerId, base.bookshelfId);
      const firstUri = 'cache/Camera/first-segment.mp4';
      const secondUri = 'cache/Camera/second-segment.mp4';
      files.set(firstUri, 'synthetic first segment');
      await segmented.rememberPendingRecording(draft.id, firstUri, 4_000, { replaceExistingMedia: false });
      await segmented.retryPendingTake();
      const firstPath = segmented.getActiveDraft(base.readerId, base.bookshelfId).media.relativePath;
      files.set(secondUri, 'synthetic second segment');
      await segmented.rememberPendingRecording(draft.id, secondUri, 6_000, { replaceExistingMedia: false });
      await segmented.retryPendingTake();
      const record = segmented.getActiveDraft(base.readerId, base.bookshelfId);
      assert.deepEqual(record.media, { kind: 'segments', relativePaths: [firstPath, record.media.relativePaths[1]] });
      assert.equal(record.durationMs, 10_000);
      const playback = segmented.getDraftPlaybackSource(draft.id);
      assert.deepEqual(playback, record.media.relativePaths.map(path => 'document/' + path));
      const secondPath = record.media.relativePaths[1];
      const secondBytes = files.get('document/' + secondPath);
      files.delete('document/' + secondPath);
      assert.equal(segmented.getDraftPlaybackSource(draft.id), undefined, 'missing a segment must not silently truncate a Story');
      await assert.rejects(segmented.finishDraft(draft.id, base.readerId), /Clip unavailable/);
      assert.ok(segmented.getActiveDraft(base.readerId, base.bookshelfId), 'a missing segment keeps the draft available');
      files.set('document/' + secondPath, secondBytes);
      await segmented.finishDraft(draft.id, base.readerId, { title: 'Two camera angles' });
      assert.deepEqual(segmented.localStoryRepository.getStory(draft.id, testParentViewer).playbackSource, playback);
      await segmented.localStoryRepository.deleteStory(draft.id, readerViewerFor(draft));
      assert.ok(record.media.relativePaths.every(path => !store.tombstones().includes(path)));
      assert.ok(record.media.relativePaths.every(path => files.has('document/' + path)));
      assert.equal(store.tombstones().includes(draft.id), false);
      assert.equal(segmented.localStoryRepository.getStory(draft.id, readerViewerFor(draft)), undefined);
    }

    // Real review JSX uses the sample source, live counter, labels and header-aware avoidance.
    reset([{ ...base, state: 'draft' }]);
    ui.repo = await launch();
    ui.os = platform === 'native' ? 'ios' : 'web'; ui.hooks = []; ui.sources = [];
    let returnedRecord = render(Record);
    byId(returnedRecord, 'story-title-input').props.onChangeText('A title that stays with the draft');
    await settle();
    assert.equal(JSON.parse(persisted()).stories[0].title, 'A title that stays with the draft',
      'typing the title persists it on the active draft');
    ui.hooks = []; // Leave Record, as when returning to a Bookshelf.
    ui.repo = await launch();
    returnedRecord = render(Record);
    assert.equal(byId(returnedRecord, 'story-title-input').props.value, 'A title that stays with the draft',
      're-entering Record restores the title from the local draft');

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
      const titleInput = byId(tree, 'story-title-input');
      assert.equal(titleInput.props.maxLength, 60);
      assert.equal(titleInput.props.accessibilityLabel, 'Story title (optional)');
      titleInput.props.onChangeText('😀'.repeat(61));
      tree = render(Record);
      assert.equal(byId(tree, 'story-title-input').props.value, '😀'.repeat(60));
      assert.equal(byId(tree, 'story-title-counter').props.children, '60/60');
      assert.equal(byId(tree, 'story-title-counter').props.accessibilityLabel, '60 of 60 characters used');
      titleInput.props.onChangeText('A\tStory\nTitle');
      tree = render(Record);
      assert.equal(byId(tree, 'story-title-input').props.value, 'A Story Title', 'control whitespace is normalized while typing');
      assert.equal(byId(tree, 'story-title-counter').props.children, '13/60');
      titleInput.props.onChangeText('  A Story at Sunset  ');
      tree = render(Record);
      assert.equal(byId(tree, 'story-title-input').props.value, '  A Story at Sunset  ');
      assert.equal(byId(tree, 'story-title-counter').props.children, '21/60');
      for (const value of ['😀'.repeat(300), 'x'.repeat(279) + '😀extra']) {
        byId(tree, 'story-note-input').props.onChangeText(value);
        tree = render(Record);
        assert.equal(byId(tree, 'story-note-input').props.value, Array.from(value).slice(0, 280).join(''));
        const count = byId(tree, 'story-note-counter');
        assert.equal(count.props.children, '280/280');
        assert.equal(count.props.accessibilityLabel, '280 of 280 characters used');
      }
      input.props.onChangeText('  ' + privateNote + '  ');
      tree = render(Record);
      const counter = byId(tree, 'story-note-counter');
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
      const story = ui.repo.localStoryRepository.getStory(base.id, testParentViewer);
      assert.equal(story.note, privateNote);
      assert.equal(story.title, 'A Story at Sunset');
      assertBackupsNoteFree();
      assert.equal(nodes(StoryNote({ story })).some(node => Object.hasOwn(node.props ?? {}, 'selectable')), false);
      ui.storyId = base.id; ui.bookshelfId = base.bookshelfId; ui.hooks = [];
      let details = render(Details);
      assert.equal(nodes(details).filter(node => node.props?.testID === 'story-note').length, 1);
      assert.equal(nodes(details).some(node => node.props?.testID === 'player-back-to-bookshelf'), false);
      assert.equal(byId(details, 'story-title-edit-input').props.value, 'A Story at Sunset');
      assert.equal(byId(details, 'story-title-edit-input').props.maxLength, 60);
      assert.equal(byId(details, 'story-title-edit-counter').props.children, '17/60');
      byId(details, 'story-title-edit-input').props.onChangeText('x'.repeat(61));
      details = render(Details);
      assert.equal(byId(details, 'story-title-edit-input').props.value, 'x'.repeat(60));
      assert.equal(byId(details, 'story-title-edit-counter').props.children, '60/60');
      byId(details, 'story-title-edit-input').props.onChangeText('Edited in Story details');
      details = render(Details);
      byId(details, 'save-story-title').props.onPress();
      await settle();
      assert.equal(ui.repo.localStoryRepository.getStory(base.id, testParentViewer).title, 'Edited in Story details');
      await assert.rejects(
        ui.repo.localStoryRepository.updateStoryTitle(story, 'Parent edit attempt', testParentViewer),
        /Only the Reader who recorded this Story can change its title\./,
      );
      await assert.rejects(
        ui.repo.localStoryRepository.updateStoryTitle(story, 'Other Reader edit attempt', { id: 'other-reader', role: 'reader' }),
        /Only the Reader who recorded this Story can change its title\./,
      );
      await ui.repo.localStoryRepository.updateStoryTitle(story, undefined, { id: base.readerId, role: 'reader' });
      ui.hooks = [];
      details = render(Details);
      assert.equal(byId(details, 'story-title-edit-input').props.value, '', 'the title editor stays empty when no custom title is stored');
      assert.ok(nodes(details).some(node => node.props?.children === 'Untitled Story'), 'Story details display the shared fallback');
      const noteInput = byId(details, 'story-note-edit-input');
      assert.equal(noteInput.props.accessibilityLabel, 'Note to your listener (optional)');
      assert.equal(noteInput.props.placeholder, 'Add a note for this Story');
      assert.equal(noteInput.props.maxLength, 280);
      assert.equal(noteInput.props.value, privateNote);
      byId(details, 'story-note-edit-input').props.onChangeText('A locally saved note');
      details = render(Details);
      assert.equal(byId(details, 'story-note-edit-counter').props.children, '20/280');
      byId(details, 'save-story-note').props.onPress();
      await settle();
      details = render(Details);
      assert.ok(nodes(details).some(node => node.props?.children === 'Note saved'));
      assert.equal(ui.repo.localStoryRepository.getStory(base.id, testParentViewer).note, 'A locally saved note');
      assert.equal(JSON.parse(persisted()).stories[0].note, 'A locally saved note');
      const noteRelaunch = await launch();
      assert.equal(noteRelaunch.localStoryRepository.getStory(base.id, testParentViewer).note, 'A locally saved note',
        'the edited note survives rehydration from the same local store');
      await assert.rejects(
        ui.repo.localStoryRepository.updateStoryNote(story, 'Parent edit attempt', testParentViewer),
        /Only the Reader who recorded this Story can change its note\./,
      );
      await assert.rejects(
        ui.repo.localStoryRepository.updateStoryNote(story, 'Other Reader edit attempt', { id: 'other-reader', role: 'reader' }),
        /Only the Reader who recorded this Story can change its note\./,
      );
      ui.session = { identity: { role: 'parent', id: 'person-parent' } };
      ui.hooks = [];
      details = render(Details);
      assert.equal(byId(details, 'story-note-edit-input'), undefined, 'Parents see the Story note without an edit control');
      assert.ok(byId(details, 'story-note'), 'Parents still see the read-only Story note');
      ui.session = { identity: { role: 'reader', id: 'other-reader' } };
      ui.hooks = [];
      const originalRepo = ui.repo;
      const originalUseLocalStories = originalRepo.useLocalStories;
      ui.repo = {
        ...originalRepo,
        useLocalStories: () => {
          const current = originalUseLocalStories();
          const source = current.repository;
          return {
            ...current,
            repository: {
              ...source,
              listBookshelves: () => source.listBookshelves(testParentViewer).map(shelf => ({ ...shelf, viewerRole: 'reader' })),
              getStory: (id, _viewer, bookshelfId) => source.getStory(id, testParentViewer, bookshelfId),
              getNextStory: (bookshelfId, id) => source.getNextStory(bookshelfId, id, testParentViewer),
            },
          };
        },
      };
      details = render(Details);
      assert.equal(byId(details, 'story-note-edit-input'), undefined, 'other Readers never receive the note edit control');
      assert.ok(byId(details, 'story-note'), 'other Readers can see the available Story note without editing it');
      ui.repo = originalRepo;
      await ui.repo.localStoryRepository.updateStoryNote(story, ' \n\t ', { id: base.readerId, role: 'reader' });
      assert.equal(ui.repo.localStoryRepository.getStory(base.id, testParentViewer).note, undefined,
        'a blank edit clears the local Story note');
      assert.equal(Object.hasOwn(JSON.parse(persisted()).stories[0], 'note'), false,
        'a cleared note is omitted from the local manifest');
      ui.session = { identity: { role: 'reader', id: base.readerId } };
      ui.hooks = [];
      assert.equal(nodes(render(() => StoryPlayer({ story }))).filter(node => node.props?.testID === 'story-note').length, 1);
      ui.hooks = ['ended'];
      const scopedPlayer = render(() => StoryPlayer({
        story,
        nextStory: { ...story, id: 'local-next-story', title: 'Next Story' },
        bookshelfId: 'bookshelf-sample-b',
      }));
      const nextLink = nodes(scopedPlayer).find(node => node.props?.label === 'Play Next Story');
      assert.equal(nextLink.props.href.params.bookshelfId, 'bookshelf-sample-b');
      assert.equal(byId(scopedPlayer, 'back-to-bookshelf').props.href.params.id, 'bookshelf-sample-b');
      ui.hooks = [];
      assert.equal(byId(render(() => StoryPlayer({ story: { ...story, note: undefined } })), 'story-note'), undefined);
      assert.equal(StoryNote({ story: { ...story, note: undefined } }), null);
      ui.playableSourceResult = { sources: undefined, failed: false, pending: true, retry() {} };
      const pendingReview = DraftReview({ source: 1, listenerName: '  ', title: '', onChangeTitle() {}, note: '', onChangeNote() {}, busy: true });
      const reviewStatus = byId(pendingReview, 'source-loading-status');
      assert.equal(reviewStatus.props.accessibilityLabel, 'Loading Story preview…');
      assert.equal(reviewStatus.props.accessibilityRole, 'progressbar');
      assert.equal(reviewStatus.props.accessibilityState.busy, true);
      assert.equal(reviewStatus.props.accessibilityLiveRegion, 'polite');
      assert.equal(reviewStatus.props.role, os === 'web' ? 'status' : undefined);
      ui.playableSourceResult = null;
      const fallback = DraftReview({ source: 1, listenerName: '  ', title: '', onChangeTitle() {}, note: '', onChangeNote() {}, busy: true });
      assert.equal(byId(fallback, 'story-note-input').props.accessibilityLabel, 'Note to your listener');
      assert.equal(byId(fallback, 'story-note-input').props.editable, false);
      assert.equal(byId(fallback, 'story-title-input').props.value, '', 'the review title input stays empty when there is no saved title');
      ui.playableSourceResult = { sources: undefined, failed: false, pending: true, retry() {} };
      const pendingPlayer = render(() => StoryPlayer({ story }));
      const playerStatus = byId(pendingPlayer, 'source-loading-status');
      assert.equal(playerStatus.props.accessibilityLabel, 'Loading Story…');
      assert.equal(playerStatus.props.accessibilityRole, 'progressbar');
      assert.equal(playerStatus.props.accessibilityState.busy, true);
      let sourceRetries = 0;
      ui.playableSourceResult = { sources: undefined, failed: true, pending: false, retry() { sourceRetries += 1; } };
      const failedPlayer = render(() => StoryPlayer({ story }));
      const retryButton = nodes(failedPlayer).find(node => node.props?.label === 'Try Again');
      assert.ok(retryButton, 'a source resolution failure exposes Try Again');
      retryButton.props.onPress();
      assert.equal(sourceRetries, 1, 'Try Again retries source resolution');
      ui.playableSourceResult = null;
    }
  }
  assert.ok(logs.length > 0, 'Development diagnostics must actually run');
  assert.equal(logs.some(log => log.includes('PRIVATE_FAMILY_NOTE_7a93f2')), false, 'Private family notes must never be logged');
} finally {
  for (const [name, original] of consoles) console[name] = original;
  if (originalWindow === undefined) delete globalThis.window; else globalThis.window = originalWindow;
  if (originalDev === undefined) delete globalThis.__DEV__; else globalThis.__DEV__ = originalDev;
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else delete globalThis.navigator;
  await rm(directory, { recursive: true, force: true });
}
console.info('Story note/title migration, owner-only detail editing, backup exclusion and review UI tests passed (native + web)');
