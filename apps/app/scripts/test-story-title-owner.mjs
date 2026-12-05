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
  const storySummarySource = await readFile(new URL('../src/data/story-summary.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'story-summary.mjs'), ts.transpileModule(storySummarySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);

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
  await writeFile(join(directory, 'story-summary.mjs'), `
export const READER_FALLBACK_NAME = 'someone special';
export const UNTITLED_STORY_TITLE = 'Untitled Story';
export function displayStoryTitle(title, fallback) { return title?.trim() || fallback?.trim() || UNTITLED_STORY_TITLE; }
`);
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
  await writeFile(join(directory, 'hosted-preview.mjs'), `export const assertHostedSampleModule = () => {}; export const assertHostedMediaSource = () => {};`);
  await writeFile(join(directory, 'story-media.mjs'), `
export const STORY_MEDIA_BUCKET = 'story-media';
export const STORY_MEDIA_MAX_BYTES = 1;
export const STORY_MEDIA_MAX_SEGMENTS = 1;
export const MUX_PUBLICATION_TIMEOUT_SAMPLE_MS = 180000;
export const MUX_PUBLICATION_TIMEOUT_CAMERA_MS = 1200000;
export const STORY_MEDIA_URL_TTL_SECONDS = 1;
export const storyMediaPath = () => '';
`);
  await writeFile(join(directory, 'mux-upload.mjs'), 'export const muxUploader = { async createUpload() { throw new Error("unexpected Mux request"); } };');

  const { canDeleteStory, canEditStoryDetails, canEditStoryTitle, canUnlinkStoryFromBookshelf } = await import(pathToFileURL(join(directory, 'story-title-permissions.mjs')));
  const { displayStoryTitle } = await import(pathToFileURL(join(directory, 'story-summary.mjs')));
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
    let activeStory;
    let activeHydrated = true;
    let activeLoadError = false;
    let activeAuthLoadError = false;
    let authRefreshCalls = 0;
    let activeSlots = [];
    let activeRefs = [];
    let slotIndex = 0;
    let refIndex = 0;
    let effects = [];
    let focusEffects = [];
    const routes = [];
    const removalConfirmations = [];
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
    const makeRepository = ({ holdDelete = false, deleteFailure = false, listFailureCount = 0 } = {}) => {
      let visible = true;
      let deletedRows = [];
      let restoreFailure;
      let deletedListCalls = 0;
      let releaseDelete;
      const repository = {
        listBookshelves(viewer) { return [{ ...shelf, viewerRole: viewer.role, storyCount: visible ? 1 : 0 }]; },
        getBookshelf() { return shelf; },
        getStory() { return visible ? activeStory : undefined; },
        listStories() { return visible ? [activeStory] : []; },
        getNextStory() { return undefined; },
        updateStoryTitle: async () => {}, updateStoryNote: async () => {}, restoreStory: async () => {},
        async deleteStory(id, viewer, bookshelfId) {
          assert.equal(id, activeStory.id);
          assert.equal(bookshelfId, shelf.id);
          assert.equal(viewer.id, activeViewer.id);
          if (deleteFailure) throw new Error('Synthetic deletion failure');
          if (holdDelete) await new Promise(resolve => { releaseDelete = resolve; });
          visible = false;
          deletedRows = [{ id: activeStory.id, title: activeStory.title, requestedAt: new Date().toISOString(),
            restoreUntil: new Date(Date.now() + 86400000).toISOString() }];
        },
        async listDeletedStories() {
          deletedListCalls++;
          if (listFailureCount > 0) { listFailureCount--; throw new Error('Synthetic list failure'); }
          return deletedRows;
        },
        async restoreDeletedStory(id) {
          assert.ok(deletedRows.some(row => row.id === id), 'Restore receives a currently listed row');
          if (restoreFailure) {
            const failure = restoreFailure;
            restoreFailure = undefined;
            if (failure.removeRow) { visible = true; deletedRows = []; }
            throw new Error(failure.message);
          }
          visible = true; deletedRows = [];
        },
        isVisible() { return visible; },
        get deletedRows() { return deletedRows; },
        finishDelete() { releaseDelete?.(); },
        simulateDeletedStories(ids) {
          deletedRows = ids.map((id, index) => ({ id, title: `Juniper Test Story ${index + 1}`,
            requestedAt: new Date().toISOString(), restoreUntil: new Date(Date.now() + 86400000).toISOString() }));
        },
        simulateRestoreFailure(message, removeRow = false) { restoreFailure = { message, removeRow }; },
        simulateRestoreConflict() {
          visible = false;
          restoreFailure = { message: 'Story unavailable', removeRow: true };
          deletedRows = [{ id: activeStory.id, title: activeStory.title, requestedAt: new Date().toISOString(),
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
        Link: 'Link', router: { replace: value => routes.push(value), back() {} },
        useLocalSearchParams: () => ({ id: summary.id, bookshelfId: shelf.id }),
        useNavigation: () => ({ getState: () => ({ routes: [{ name: 'bookshelf/[id]', params: { id: shelf.id } }, { name: 'story/[id]' }], index: 1 }) }),
        usePreventRemove: () => () => {},
        // Keep focus callbacks separate from useEffect (e.g. repository-ref sync) so harness loads stay targeted.
        useFocusEffect: callback => focusEffects.push(callback),
      };
      if (request === '@react-native-async-storage/async-storage') return {};
      if (request === '@/components/navigation/header-back-button') return { HeaderBackButton: 'HeaderBackButton' };
      if (request === '@/components/bookshelf/story-card') return { ReaderAvatar: 'ReaderAvatar' };
      if (request === '@/components/bookshelf/story-date') return { StoryDate: 'StoryDate' };
      if (request === '@/components/player/player-buttons') return { PlayerButton, PlayerLinkButton };
      if (request === '@/components/player/story-player') return { StoryPlayer: 'StoryPlayer' };
      if (request === '@/components/player/player-back') return {
        resolvePlayerBack: () => ({ kind: 'back' }),
        playerBackLabel: () => 'Bookshelf',
      };
      if (request === '@/components/player/player-back-prevention') return {
        releasePlayerBackPrevention() {},
        setPlayerBackPreventionReleaser() {},
      };
      if (request === '@/components/story-note') return { StoryNote: 'StoryNote' };
      if (request === '@/components/confirm') return { confirmStoryRemoval: async (...args) => {
        removalConfirmations.push(args);
        return true;
      } };
      if (request === '@/components/themed-text') return { ThemedText: 'ThemedText' };
      if (request === '@/components/themed-view') return { ThemedView: 'ThemedView' };
      if (request === '@/constants/theme') return {
        FontFamily: themeNumber, Palette: themeColor, MaxContentWidth: 700, BookshelfMaxWidth: 700,
        Radii: themeNumber, Shadows: {}, SpacingScale: themeNumber,
      };
      if (request === '@/auth/auth-provider') return { useAuth: () => ({
        session: { identity: activeViewer }, provider: activeMode === 'hosted' ? 'supabase' : 'local', status: 'signed-in',
        authLoadError: activeAuthLoadError, refresh: async () => { authRefreshCalls++; },
      }) };
      if (request === '@/auth/story-viewer') return { resolveStoryViewer: session => session?.identity ?? null };
      if (request === '@/data') return {
        STORY_NOTE_MAX_LENGTH: 280, STORY_TITLE_MAX_LENGTH: 60,
        storiesForChild: (childName) => childName ? `Stories for ${childName}` : 'Stories for this child',
        useAppStories: () => ({ repository: activeRepository, hydrated: activeHydrated, loadError: activeLoadError,
          retryLoad: async () => {}, hosted: activeMode === 'hosted' }),
      };
      if (request === '@/data/story-repository') return {
        canDeleteStory, canEditStoryDetails, canEditStoryTitle, canUnlinkStoryFromBookshelf,
        displayStoryTitle,
        fixtureStoryRepository: { listStoryIds: () => [] },
      };
      if (request === '@/lib/safe-area-content') return { addSafeAreaInset: value => value };
      if (request === '@/components/auth/preview-account-access') return { PreviewAccountAccess: 'PreviewAccountAccess' };
      if (request === '@/components/dev/optional-dev-login') return { DevLoginPanel: null };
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

      let storySlots = [];
      let librarySlots = [];
      const renderStory = () => { activeSlots = storySlots; slotIndex = 0; return resolve(storyModule.exports.default()); };
      const renderLibrary = () => {
        activeSlots = librarySlots; slotIndex = 0; refIndex = 0; activeRefs = []; effects = []; focusEffects = [];
        return resolve(libraryModule.exports.LibraryScreen());
      };
      const runLibraryFocus = () => {
        assert.equal(focusEffects.length, 1, 'Library registers one useFocusEffect for Recently Deleted');
        focusEffects[0]();
      };
      const tick = () => new Promise(resolve => setImmediate(resolve));
      const hashId = id => {
        let hash = 2166136261;
        for (const character of id) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
        return (hash >>> 0).toString(36);
      };

      for (const mode of ['hosted', 'local']) {
        let nodes;
        for (const creatorRole of ['parent', 'reader']) {
          activeMode = mode;
          activeViewer = { id: 'creator-parent', role: creatorRole, displayName: 'Juniper Test' };
          activeStory = summary;
          activeRepository = makeRepository();
          activeSlots = []; activeRefs = []; effects = [];
          storySlots = [];
          activeHydrated = false;
          nodes = walk(renderStory());
          const player = nodes.find(node => node.type === 'StoryPlayer');
          assert.ok(player, `${mode}: an available Story renders its Player while hydration is incomplete`);
          assert.equal(player.props.isReloading, false, `${mode}: Player retry busy state does not mirror hydration`);
          activeHydrated = true;

          activeStory = { ...summary, title: '  Juniper Test Story  ' };
          nodes = walk(renderStory());
          const remove = findPressable(nodes, 'remove-story');
          assert.ok(remove, `${mode}: creator sees the Delete control`);
          assert.equal(remove.props.accessibilityRole, 'button');
          assert.equal(remove.props.accessibilityLabel, 'Delete Juniper Test Story');
          assert.equal(remove.props.children, 'Delete Story');
          assert.deepEqual(nodes.filter(node => node.props?.testID).map(node => node.props.testID).filter(id =>
            id === 'remove-story' || id === 'story-delete-confirm-delete' || id === 'story-delete-confirm-cancel').length,
          1, 'confirmation IDs appear only after opening the confirmation');
          remove.props.onPress();
          nodes = walk(renderStory());
          assert.ok(nodes.some(node => node.props?.children === 'Delete “Juniper Test Story”?'), `${mode}: confirm title trims the card title`);
          assert.ok(nodes.some(node => node.props?.children === 'It will be deleted from every Bookshelf, for everyone. You can restore it for 30 days.'));
          const trigger = findPressable(nodes, 'remove-story');
          const confirmDelete = findPressable(nodes, 'story-delete-confirm-delete');
          assert.equal(trigger.props.children, confirmDelete.props.children, 'the visible Delete Story copy is retained on both buttons');
          assert.equal(trigger.props.accessibilityLabel, 'Delete Juniper Test Story');
          assert.equal(confirmDelete.props.accessibilityLabel, 'Delete Story', 'the confirmation button has a distinct accessible name');
          for (const [id, label] of [['story-delete-confirm-delete', 'Delete Story'], ['story-delete-confirm-cancel', 'Cancel']]) {
            const control = findPressable(nodes, id);
            assert.ok(control && control.props.accessibilityRole === 'button' && control.props.accessibilityLabel === label,
              `${mode}: ${id} is an accessible button`);
          }
          findPressable(nodes, 'story-delete-confirm-cancel').props.onPress();
          nodes = walk(renderStory());
          assert.equal(findPressable(nodes, 'story-delete-confirm-delete'), undefined, `${mode}: Cancel closes confirmation`);

          activeStory = { ...summary, title: '   ' };
          findPressable(nodes, 'remove-story').props.onPress();
          nodes = walk(renderStory());
          assert.ok(nodes.some(node => node.props?.children === 'Delete “Untitled Story”?'), `${mode}: blank title uses the card fallback`);
          assert.equal(findPressable(nodes, 'remove-story').props.accessibilityLabel, 'Delete Untitled Story');
          findPressable(nodes, 'story-delete-confirm-cancel').props.onPress();
          activeStory = summary;

          findPressable(walk(renderStory()), 'remove-story').props.onPress();
          nodes = walk(renderStory());
          findPressable(nodes, 'story-delete-confirm-delete').props.onPress();
          await tick();
          assert.equal(activeRepository.isVisible(), false, `${mode}: confirmed delete hides the Story`);
          assert.deepEqual(routes.at(-1), '/', `${mode}: confirmed delete returns to Your Library`);
          nodes = walk(renderStory());
          assert.ok(nodes.some(node => node.props?.children === 'We couldn’t find this Story.'), `${mode}: hidden Story no longer renders in player`);

          activeSlots = []; activeRefs = []; effects = []; focusEffects = [];
          librarySlots = [];
          nodes = walk(renderLibrary());
          assert.ok(nodes.some(node => node.props?.children === 'Recently Deleted'), `${mode}: first load shows the section heading`);
          assert.ok(findPressable(nodes, 'library-recently-deleted-loading'), `${mode}: first load shows loading before the focus request`);
          runLibraryFocus();
          await tick();
          nodes = walk(renderLibrary());
          assert.ok(nodes.some(node => node.props?.children === 'Recently Deleted'));
          const restore = nodes.find(node => node.props?.testID === `library-recently-deleted-restore-${summary.id}`);
          assert.ok(restore && restore.props.accessibilityRole === 'button' && restore.props.accessibilityLabel === 'Restore Juniper Test Story, 1 day left',
            `${mode}: Recently Deleted exposes an accessible Restore control`);
          restore.props.onPress();
          await tick();
          nodes = walk(renderLibrary());
          assert.equal(nodes.some(node => node.props?.testID === `library-recently-deleted-restore-${summary.id}`), false,
            `${mode}: restored Story leaves Recently Deleted`);
          assert.equal(nodes.some(node => node.props?.children === 'Recently Deleted'), false,
            `${mode}: empty Recently Deleted section stays hidden after loading`);
          assert.equal(activeRepository.isVisible(), true, `${mode}: Restore makes the Story visible again`);

          activeRepository.simulateRestoreConflict();
          nodes = walk(renderLibrary());
          const callsBeforeConflictRefresh = activeRepository.deletedListCalls;
          runLibraryFocus();
          await tick();
          nodes = walk(renderLibrary());
          const staleRestore = findPressable(nodes, `library-recently-deleted-restore-${summary.id}`);
          assert.ok(staleRestore, `${mode}: a stale deletion row can be restored`);
          staleRestore.props.onPress();
          await tick();
          nodes = walk(renderLibrary());
          assert.equal(nodes.some(node => node.props?.testID === `library-recently-deleted-restore-${summary.id}`), false,
            `${mode}: a restore conflict re-reads and removes the stale row`);
          assert.ok(nodes.some(node => node.props?.children === 'This Story was already restored, or is no longer available.'),
            `${mode}: 42501/local-unavailable maps to the approved restore message`);
          assert.ok(activeRepository.deletedListCalls > callsBeforeConflictRefresh,
            `${mode}: a restore conflict triggers a fresh deleted list read`);

          activeAuthLoadError = true;
          activeStory = summary;
          activeRepository = makeRepository();
          nodes = walk(renderStory());
          assert.ok(nodes.some(node => node.props?.children === 'We couldn’t load your account.'));
          assert.equal(nodes.some(node => node.props?.children === 'We couldn’t find this Story.'), false,
            `${mode}: auth load failure does not fall through to Story not-found`);
          findPressable(nodes, 'retry-account-access').props.onPress();
          await tick();
          assert.ok(authRefreshCalls > 0, `${mode}: account Retry calls auth refresh`);
          activeAuthLoadError = false;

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

        // Creator deletion failure and busy copy on the Story controls.
        activeMode = mode;
        activeViewer = { id: 'creator-parent', role: 'parent', displayName: 'Juniper Test' };
        activeStory = summary;
        activeRepository = makeRepository({ deleteFailure: true });
        storySlots = []; activeRefs = []; effects = [];
        findPressable(walk(renderStory()), 'remove-story').props.onPress();
        findPressable(walk(renderStory()), 'story-delete-confirm-delete').props.onPress();
        await tick();
        nodes = walk(renderStory());
        assert.ok(nodes.some(node => node.props?.children === 'We couldn’t delete this Story. Try again.'),
          `${mode}: creator Delete failure uses its approved copy`);

        activeRepository = makeRepository({ holdDelete: true });
        storySlots = []; activeRefs = []; effects = [];
        findPressable(walk(renderStory()), 'remove-story').props.onPress();
        findPressable(walk(renderStory()), 'story-delete-confirm-delete').props.onPress();
        nodes = walk(renderStory());
        assert.equal(findPressable(nodes, 'remove-story').props.children, 'Deleting…', `${mode}: creator Delete has a deleting busy label`);
        activeRepository.finishDelete();
        await tick();

        if (mode === 'hosted') {
          activeViewer = { id: 'other-parent', role: 'parent', displayName: 'Juniper Test' };
          activeStory = { ...summary, readerId: 'other-reader' };
          activeRepository = makeRepository({ holdDelete: true });
          storySlots = []; activeRefs = []; effects = [];
          findPressable(walk(renderStory()), 'remove-story').props.onPress();
          await tick();
          nodes = walk(renderStory());
          assert.equal(findPressable(nodes, 'remove-story').props.children, 'Removing…', 'Parent Remove has a removing busy label');
          activeRepository.finishDelete();
          await tick();

          activeRepository = makeRepository({ deleteFailure: true });
          storySlots = []; activeRefs = []; effects = [];
          findPressable(walk(renderStory()), 'remove-story').props.onPress();
          await tick();
          nodes = walk(renderStory());
          assert.ok(nodes.some(node => node.props?.children === 'We couldn’t remove this Story. Try again.'),
            'Parent Remove failure uses its approved copy');

          activeStory = { ...summary, readerId: 'other-reader', title: '  \n\t  ' };
          activeRepository = makeRepository({ deleteFailure: true });
          storySlots = []; activeRefs = []; effects = [];
          findPressable(walk(renderStory()), 'remove-story').props.onPress();
          await tick();
          assert.deepEqual(removalConfirmations.at(-1), ['Untitled Story', true, true],
            'a Parent removing a blank-titled Story confirms with its display fallback');
        }

        // Recently Deleted list errors retry cleanly, and restore errors never expose provider/FS details.
        activeViewer = { id: 'creator-parent', role: 'parent', displayName: 'Juniper Test' };
        activeStory = summary;
        activeRepository = makeRepository({ listFailureCount: 1 });
        librarySlots = []; activeRefs = []; effects = []; focusEffects = [];
        nodes = walk(renderLibrary());
        runLibraryFocus();
        await tick();
        nodes = walk(renderLibrary());
        assert.ok(nodes.some(node => node.props?.children === 'We couldn’t load Recently Deleted Stories.'));
        const retryDeleted = findPressable(nodes, 'library-recently-deleted-retry');
        assert.ok(retryDeleted && retryDeleted.props.children === 'Try Again', `${mode}: Recently Deleted list error exposes Retry`);
        retryDeleted.props.onPress();
        await tick();
        nodes = walk(renderLibrary());
        assert.equal(nodes.some(node => node.props?.children === 'Recently Deleted'), false,
          `${mode}: Retry hides the empty section after a successful empty response`);

        activeRepository = makeRepository();
        activeRepository.simulateDeletedStories(['restore-unavailable']);
        librarySlots = []; activeRefs = []; effects = []; focusEffects = [];
        nodes = walk(renderLibrary());
        runLibraryFocus(); await tick(); nodes = walk(renderLibrary());
        activeRepository.simulateRestoreFailure('Story unavailable', true);
        findPressable(nodes, 'library-recently-deleted-restore-restore-unavailable').props.onPress();
        await tick(); nodes = walk(renderLibrary());
        assert.ok(nodes.some(node => node.props?.children === 'This Story was already restored, or is no longer available.'));

        activeRepository.simulateDeletedStories(['restore-storage-error']);
        librarySlots = []; activeRefs = []; effects = []; focusEffects = [];
        nodes = walk(renderLibrary());
        runLibraryFocus(); await tick(); nodes = walk(renderLibrary());
        activeRepository.simulateRestoreFailure('Synthetic filesystem failure');
        findPressable(nodes, 'library-recently-deleted-restore-restore-storage-error').props.onPress();
        await tick(); nodes = walk(renderLibrary());
        assert.ok(nodes.some(node => node.props?.children === 'We couldn’t restore this Story. Try again.'));
        assert.equal(nodes.some(node => node.props?.children === 'Synthetic filesystem failure'), false,
          `${mode}: raw local storage errors are never shown`);

        activeRepository.simulateDeletedStories(['collision/a', 'collision?a']);
        librarySlots = []; activeRefs = []; effects = []; focusEffects = [];
        nodes = walk(renderLibrary());
        runLibraryFocus(); await tick(); nodes = walk(renderLibrary());
        const collisionIds = ['collision/a', 'collision?a'].map(id =>
          `library-recently-deleted-restore-collision-a-${hashId(id)}`);
        for (const id of collisionIds) assert.ok(findPressable(nodes, id), `${mode}: collision testID has a stable hash suffix`);
        assert.equal(new Set(collisionIds).size, 2);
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
