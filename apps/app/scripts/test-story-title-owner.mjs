import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import Module from 'node:module';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'story-title-owner-'));
try {
  const helperSource = await readFile(new URL('../src/data/story-title-permissions.ts', import.meta.url), 'utf8');
  const { outputText: helper } = ts.transpileModule(helperSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  await writeFile(join(directory, 'story-title-permissions.mjs'), helper);

  const repositorySource = await readFile(new URL('../src/data/supabase-story-repository.ts', import.meta.url), 'utf8');
  const { outputText: repository } = ts.transpileModule(repositorySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  await writeFile(join(directory, 'supabase-story-repository.mjs'), repository
    .replaceAll("'./story-title-permissions'", "'./story-title-permissions.mjs'")
    .replaceAll("'@/data/story-repository'", "'./story-repository.mjs'")
    .replaceAll("'@/domain/family-setup'", "'./family-setup.mjs'")
    .replaceAll("'./story-summary'", "'./story-summary.mjs'")
    .replaceAll("'@/data/supabase-client'", "'./supabase-client.mjs'")
    .replaceAll("'@/data/supabase-story-mappers'", "'./supabase-story-mappers.mjs'")
    .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'")
    .replaceAll("'./hosted-preview'", "'./hosted-preview.mjs'")
    .replaceAll("'./story-media'", "'./story-media.mjs'")
    .replaceAll("'./mux-upload'", "'./mux-upload.mjs'"));
  await writeFile(join(directory, 'story-repository.mjs'), `export { canDeleteStory, canEditStoryDetails, canEditStoryTitle, canUnlinkStoryFromBookshelf } from './story-title-permissions.mjs';`);
  await writeFile(join(directory, 'family-setup.mjs'), `export const isFamilyAvatarKey = value => ['flower', 'leaf', 'bird', 'book'].includes(value);`);
  await writeFile(join(directory, 'story-summary.mjs'), `export const READER_FALLBACK_NAME = 'someone special';`);
  await writeFile(join(directory, 'supabase-client.mjs'), `
export const state = { calls: 0, client: undefined };
export async function getSupabaseClient() { state.calls++; return state.client; }
`);
  await writeFile(join(directory, 'supabase-story-mappers.mjs'), `
export const mapBookshelfRecord = value => value;
export const mapStoryLinkRecord = value => value;
export const mapStoryRecord = value => value;
`);
  await writeFile(join(directory, 'local-manifest-core.mjs'), `
export const sanitizeStoryTitle = value => value?.trim() || undefined;
`);
  await writeFile(join(directory, 'hosted-preview.mjs'), `export const assertHostedSampleModule = () => {};`);
  await writeFile(join(directory, 'story-media.mjs'), `
export const STORY_MEDIA_BUCKET = 'story-media';
export const STORY_MEDIA_MAX_BYTES = 1;
export const STORY_MEDIA_MAX_SEGMENTS = 1;
export const STORY_MEDIA_URL_TTL_SECONDS = 1;
export const storyMediaPath = () => '';
`);
  await writeFile(join(directory, 'mux-upload.mjs'), 'export const muxUploader = { async createUpload() { throw new Error("unexpected Mux request"); } };');

  const { canDeleteStory, canEditStoryDetails, canEditStoryTitle, canUnlinkStoryFromBookshelf } = await import(pathToFileURL(join(directory, 'story-title-permissions.mjs')));
  const story = { id: 'synthetic-story', readerId: 'owning-reader' };
  const owner = { id: 'owning-reader', role: 'reader' };
  assert.equal(canEditStoryDetails(story, { ...owner, role: 'parent' }), true, 'a Parent who recorded the Story retains creator edits');
  assert.equal(canEditStoryDetails(story, owner), true, 'the Reader who recorded the Story can edit its details');
  assert.equal(canEditStoryDetails(story, { id: 'parent', role: 'parent' }), false, 'a Parent cannot edit Story details');
  assert.equal(canEditStoryDetails(story, { id: 'other-reader', role: 'reader' }), false, 'another Reader cannot edit Story details');
  assert.equal(canEditStoryDetails(story, null), false, 'a signed-out viewer cannot edit Story details');
  assert.equal(canEditStoryTitle(story, owner), true, 'the Reader who recorded the Story can edit its title');
  assert.equal(canEditStoryTitle(story, { id: 'parent', role: 'parent' }), false, 'a Parent cannot edit the title');
  assert.equal(canEditStoryTitle(story, { id: 'other-reader', role: 'reader' }), false, 'another Reader cannot edit the title');
  assert.equal(canEditStoryTitle(story, null), false, 'a signed-out viewer cannot edit the title');
  assert.equal(canDeleteStory(story, owner), true, 'a Reader creator can delete their Story');
  assert.equal(canDeleteStory(story, { ...owner, role: 'parent' }), true, 'a Parent creator can delete their Story');
  assert.equal(canDeleteStory(story, { id: 'parent', role: 'parent' }), false, 'a non-creator Parent cannot delete the Story');
  assert.equal(canDeleteStory(story, { id: 'other-reader', role: 'reader' }), false, 'a non-creator Reader cannot delete the Story');
  assert.equal(canUnlinkStoryFromBookshelf(story, { id: 'parent', role: 'parent' }, true), true,
    'a hosted non-creator Parent keeps the per-Bookshelf unlink action');
  assert.equal(canUnlinkStoryFromBookshelf(story, { ...owner, role: 'parent' }, true), false,
    'a Parent creator gets Delete instead of unlink');
  assert.equal(canUnlinkStoryFromBookshelf(story, { id: 'parent', role: 'parent' }, false), false,
    'local mode does not offer a remote Bookshelf unlink');

  const { state } = await import(pathToFileURL(join(directory, 'supabase-client.mjs')));
  const { supabaseStoryRepository } = await import(pathToFileURL(join(directory, 'supabase-story-repository.mjs')));
  await assert.rejects(
    supabaseStoryRepository.updateStoryTitle(story, 'Unauthorized title', { id: 'other-reader', role: 'reader' }),
    /Only the Reader who recorded this Story can change its title\./,
  );
  await assert.rejects(
    supabaseStoryRepository.updateStoryTitle(story, 'Unauthorized title', { id: 'parent', role: 'parent' }),
    /Only the Reader who recorded this Story can change its title\./,
  );
  assert.equal(state.calls, 0, 'non-owner requests are refused before the Supabase client is accessed');

  // Render the real Story and Library screens through delete, hide, restore, and show.
  {
    const storySource = await readFile(new URL('../src/app/story/[id].tsx', import.meta.url), 'utf8');
    const librarySource = await readFile(new URL('../src/components/bookshelf/library-screen.tsx', import.meta.url), 'utf8');
    const storyPath = new URL('../src/app/story/[id].tsx', import.meta.url).pathname;
    const libraryPath = new URL('../src/components/bookshelf/library-screen.tsx', import.meta.url).pathname;
    const originalLoad = Module._load;
    const oldDev = globalThis.__DEV__;
    globalThis.__DEV__ = false;
    let activeViewer;
    let activeMode;
    let activeRepository;
    let activeSlots = [];
    let activeRefs = [];
    let slotIndex = 0;
    let refIndex = 0;
    let effects = [];
    const routes = [];
    const react = {
      useState(initial) {
        const index = slotIndex++;
        if (!(index in activeSlots)) activeSlots[index] = typeof initial === 'function' ? initial() : initial;
        return [activeSlots[index], value => { activeSlots[index] = typeof value === 'function' ? value(activeSlots[index]) : value; }];
      },
      useRef(initial) {
        const index = refIndex++;
        return activeRefs[index] ??= { current: initial };
      },
      useEffect(effect) { effects.push(effect); },
      useMemo(factory) { return factory(); },
      useCallback(callback) { return callback; },
    };
    const jsx = {
      jsx: (type, props, key) => ({ type, props, key }),
      jsxs: (type, props, key) => ({ type, props, key }),
      Fragment: 'Fragment',
    };
    const native = {
      ScrollView: 'ScrollView', StyleSheet: { create: value => value }, TextInput: 'TextInput', View: 'View',
      Pressable: 'Pressable',
    };
    const themeNumber = new Proxy({}, { get: () => 8 });
    const themeColor = new Proxy({}, { get: () => '#f8f4e9' });
    const PlayerButton = ({ label, accessibilityLabel, ...props }) => ({ type: 'Pressable', props: {
      ...props, accessibilityRole: 'button', accessibilityLabel: accessibilityLabel ?? label, children: label,
    } });
    const PlayerLinkButton = ({ label, accessibilityLabel, ...props }) => ({ type: 'Pressable', props: {
      ...props, accessibilityRole: 'link', accessibilityLabel: accessibilityLabel ?? label, children: label,
    } });
    const resolve = value => Array.isArray(value) ? value.map(resolve) : value && typeof value === 'object'
      ? typeof value.type === 'function' ? resolve(value.type(value.props))
        : { ...value, props: { ...value.props, children: resolve(value.props?.children) } }
      : value;
    const walk = (value, found = []) => {
      if (Array.isArray(value)) value.forEach(child => walk(child, found));
      else if (value && typeof value === 'object') { found.push(value); walk(value.props?.children, found); }
      return found;
    };
    const findPressable = (nodes, id) => nodes.find(node => node.props?.testID === id);
    const summary = {
      id: '20000000-0000-4000-8000-000000000055', readerId: 'creator-parent', title: 'Juniper Test Story',
      createdAt: '2026-10-01T12:00:00.000Z', readerName: 'Juniper Test', readerNameMissing: false,
      titleEditable: false, noteEditable: false,
    };
    const shelf = { id: '20000000-0000-4000-8000-000000000010', name: 'Juniper Test Bookshelf', childName: 'Juniper Test', storyCount: 1 };
    const makeRepository = () => {
      let visible = true;
      let deletedRows = [];
      let restoreConflict = false;
      let deletedListCalls = 0;
      const repository = {
        listBookshelves(viewer) { return [{ ...shelf, viewerRole: viewer.role, storyCount: visible ? 1 : 0 }]; },
        getBookshelf() { return shelf; },
        getStory() { return visible ? summary : undefined; },
        listStories() { return visible ? [summary] : []; },
        getNextStory() { return undefined; },
        updateStoryTitle: async () => {}, updateStoryNote: async () => {}, restoreStory: async () => {},
        async deleteStory(id, viewer, bookshelfId) {
          assert.equal(id, summary.id);
          assert.equal(bookshelfId, shelf.id);
          assert.equal(viewer.id, 'creator-parent');
          visible = false;
          deletedRows = [{ id: summary.id, title: summary.title, requestedAt: new Date().toISOString(),
            restoreUntil: new Date(Date.now() + 86400000).toISOString() }];
        },
        async listDeletedStories() { deletedListCalls++; return deletedRows; },
        async restoreDeletedStory(id) {
          assert.equal(id, summary.id);
          if (restoreConflict) {
            restoreConflict = false;
            visible = true;
            deletedRows = [];
            throw new Error('This Story was already restored, or is no longer available.');
          }
          visible = true; deletedRows = [];
        },
        isVisible() { return visible; },
        get deletedRows() { return deletedRows; },
        simulateRestoreConflict() {
          visible = false;
          restoreConflict = true;
          deletedRows = [{ id: summary.id, title: summary.title, requestedAt: new Date().toISOString(),
            restoreUntil: new Date(Date.now() + 86400000).toISOString() }];
        },
        get deletedListCalls() { return deletedListCalls; },
      };
      return repository;
    };
    const originalLoadHandler = Module._load;
    Module._load = function (request, parentModule, isMain) {
      if (request === 'react') return react;
      if (request === 'react/jsx-runtime') return jsx;
      if (request === 'react-native') return native;
      if (request === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) };
      if (request === 'expo-router') return {
        Link: 'Link', router: { replace: value => routes.push(value) },
        useLocalSearchParams: () => ({ id: summary.id, bookshelfId: shelf.id }),
        useFocusEffect: callback => effects.push(callback),
      };
      if (request === '@react-native-async-storage/async-storage') return {};
      if (request === '@/components/bookshelf/story-card') return { ReaderAvatar: 'ReaderAvatar' };
      if (request === '@/components/bookshelf/story-date') return { StoryDate: 'StoryDate' };
      if (request === '@/components/player/player-buttons') return { PlayerButton, PlayerLinkButton };
      if (request === '@/components/player/story-player') return { StoryPlayer: 'StoryPlayer' };
      if (request === '@/components/story-note') return { StoryNote: 'StoryNote' };
      if (request === '@/components/confirm') return { confirmStoryRemoval: async () => true };
      if (request === '@/components/themed-text') return { ThemedText: 'ThemedText' };
      if (request === '@/components/themed-view') return { ThemedView: 'ThemedView' };
      if (request === '@/constants/theme') return {
        FontFamily: themeNumber, Palette: themeColor, MaxContentWidth: 700, BookshelfMaxWidth: 700,
        Radii: themeNumber, Shadows: {}, SpacingScale: themeNumber,
      };
      if (request === '@/auth/auth-provider') return { useAuth: () => ({
        session: { identity: activeViewer }, provider: activeMode === 'hosted' ? 'supabase' : 'local', status: 'signed-in',
      }) };
      if (request === '@/auth/story-viewer') return { resolveStoryViewer: session => session?.identity ?? null };
      if (request === '@/data') return {
        STORY_NOTE_MAX_LENGTH: 280, STORY_TITLE_MAX_LENGTH: 60,
        useAppStories: () => ({ repository: activeRepository, hydrated: true, loadError: false,
          retryLoad: async () => {}, hosted: activeMode === 'hosted' }),
      };
      if (request === '@/data/story-repository') return {
        canDeleteStory, canEditStoryDetails, canEditStoryTitle, canUnlinkStoryFromBookshelf,
        fixtureStoryRepository: { listStoryIds: () => [] },
      };
      if (request === '@/lib/safe-area-content') return { addSafeAreaInset: value => value };
      if (request === '@/components/auth/preview-account-access') return { PreviewAccountAccess: 'PreviewAccountAccess' };
      if (request === '@/components/garden/garden-artwork') return { GardenArtwork: 'GardenArtwork' };
      if (request === '@/components/parent-setup/profile-setup-card') return { ProfileSetupCard: 'ProfileSetupCard' };
      if (request === '@/components/parent-setup/family-avatar-choice') return { FamilyAvatarMark: 'FamilyAvatarMark' };
      return originalLoadHandler.call(this, request, parentModule, isMain);
    };
    try {
      const storyModule = new Module(storyPath);
      storyModule.filename = storyPath;
      storyModule.paths = Module._nodeModulePaths(directory);
      storyModule._compile(ts.transpileModule(storySource, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      }).outputText, storyPath);
      const libraryModule = new Module(libraryPath);
      libraryModule.filename = libraryPath;
      libraryModule.paths = Module._nodeModulePaths(directory);
      libraryModule._compile(ts.transpileModule(librarySource, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      }).outputText, libraryPath);

      for (const mode of ['hosted', 'local']) for (const creatorRole of ['parent', 'reader']) {
        activeMode = mode;
        activeViewer = { id: 'creator-parent', role: creatorRole, displayName: 'Juniper Test' };
        activeRepository = makeRepository();
        activeSlots = []; activeRefs = []; effects = [];
        const renderStory = () => { activeSlots = storySlots; slotIndex = 0; return resolve(storyModule.exports.default()); };
        const storySlots = [];
        let nodes = walk(renderStory());
        const remove = findPressable(nodes, 'remove-story');
        assert.ok(remove, `${mode}: creator sees the Delete control`);
        assert.equal(remove.props.accessibilityRole, 'button');
        assert.equal(remove.props.accessibilityLabel, 'Delete Story');
        assert.equal(remove.props.children, 'Delete Story');
        assert.deepEqual(nodes.filter(node => node.props?.testID).map(node => node.props.testID).filter(id =>
          id === 'remove-story' || id === 'story-delete-confirm-delete' || id === 'story-delete-confirm-cancel').length,
        1, 'confirmation IDs appear only after opening the confirmation');
        remove.props.onPress();
        nodes = walk(renderStory());
        assert.ok(nodes.some(node => node.props?.children === 'Delete this Story?'));
        assert.ok(nodes.some(node => node.props?.children === 'It will be deleted from every Bookshelf, for everyone. You can restore it for 30 days.'));
        for (const [id, label] of [['story-delete-confirm-delete', 'Delete Story'], ['story-delete-confirm-cancel', 'Cancel']]) {
          const control = findPressable(nodes, id);
          assert.ok(control && control.props.accessibilityRole === 'button' && control.props.accessibilityLabel === label,
            `${mode}: ${id} is an accessible button`);
        }
        findPressable(nodes, 'story-delete-confirm-cancel').props.onPress();
        nodes = walk(renderStory());
        assert.equal(findPressable(nodes, 'story-delete-confirm-delete'), undefined, `${mode}: Cancel closes confirmation`);
        findPressable(nodes, 'remove-story').props.onPress();
        nodes = walk(renderStory());
        findPressable(nodes, 'story-delete-confirm-delete').props.onPress();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(activeRepository.isVisible(), false, `${mode}: confirmed delete hides the Story`);
        assert.deepEqual(routes.at(-1), '/', `${mode}: confirmed delete returns to Your Library`);
        nodes = walk(renderStory());
        assert.ok(nodes.some(node => node.props?.children === 'We couldn’t find this Story.'), `${mode}: hidden Story no longer renders in player`);

        activeSlots = []; activeRefs = []; effects = [];
        const renderLibrary = () => {
          activeSlots = librarySlots; slotIndex = 0; refIndex = 0; effects = [];
          return resolve(libraryModule.exports.LibraryScreen());
        };
        const librarySlots = [];
        nodes = walk(renderLibrary());
        const [loadRecentlyDeleted] = effects;
        loadRecentlyDeleted();
        await new Promise(resolve => setImmediate(resolve));
        nodes = walk(renderLibrary());
        assert.ok(nodes.some(node => node.props?.children === 'Recently deleted'));
        const restore = nodes.find(node => node.props?.testID === `library-recently-deleted-restore-${summary.id}`);
        assert.ok(restore && restore.props.accessibilityRole === 'button' && restore.props.accessibilityLabel === 'Restore Juniper Test Story, 1 day left',
          `${mode}: Recently deleted exposes an accessible Restore control`);
        restore.props.onPress();
        await new Promise(resolve => setImmediate(resolve));
        nodes = walk(renderLibrary());
        assert.equal(nodes.some(node => node.props?.testID === `library-recently-deleted-restore-${summary.id}`), false,
          `${mode}: restored Story leaves Recently deleted`);
        assert.equal(activeRepository.isVisible(), true, `${mode}: Restore makes the Story visible again`);
        nodes = walk(renderStory());
        assert.ok(nodes.some(node => node.props?.children === 'Juniper Test Story'), `${mode}: restored Story appears in player again`);

        activeRepository.simulateRestoreConflict();
        nodes = walk(renderLibrary());
        const [refreshConflictList] = effects;
        const callsBeforeConflictRefresh = activeRepository.deletedListCalls;
        refreshConflictList();
        await new Promise(resolve => setImmediate(resolve));
        nodes = walk(renderLibrary());
        const staleRestore = findPressable(nodes, `library-recently-deleted-restore-${summary.id}`);
        assert.ok(staleRestore, `${mode}: a stale deletion row can be restored`);
        staleRestore.props.onPress();
        await new Promise(resolve => setImmediate(resolve));
        nodes = walk(renderLibrary());
        assert.equal(nodes.some(node => node.props?.testID === `library-recently-deleted-restore-${summary.id}`), false,
          `${mode}: a restore conflict re-reads and removes the stale row`);
        assert.ok(nodes.some(node => node.props?.children === 'This Story was already restored, or is no longer available.'),
          `${mode}: a restore conflict remains visible after the list refresh`);
        assert.ok(activeRepository.deletedListCalls > callsBeforeConflictRefresh,
          `${mode}: a restore conflict triggers a fresh deleted list read`);

        for (const viewer of [{ id: 'other-parent', role: 'parent' }, { id: 'other-reader', role: 'reader' }]) {
          activeViewer = viewer;
          nodes = walk(renderStory());
          assert.equal(nodes.some(node => node.props?.testID === 'remove-story' && node.props?.children === 'Delete Story'), false,
            `${mode}: a non-creator never sees Delete`);
          if (viewer.role === 'parent' && mode === 'hosted') {
            assert.equal(findPressable(nodes, 'remove-story')?.props?.children, 'Remove from this Bookshelf',
              'a hosted non-creator Parent keeps the unlink action');
          } else assert.equal(findPressable(nodes, 'remove-story'), undefined,
            `${mode}: non-creator Readers and local Parents get no delete control`);
        }
      }
    } finally {
      Module._load = originalLoad;
      if (oldDev === undefined) delete globalThis.__DEV__; else globalThis.__DEV__ = oldDev;
    }
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}

console.log('Story title owner checks passed.');
