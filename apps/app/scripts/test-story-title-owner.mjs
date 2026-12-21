import assert from 'node:assert/strict';
import { createTsTestLoader, loadTsModule } from './ts-test-loader.mjs';

const { canDeleteStory, canEditStoryDetails, canEditStoryTitle, canUnlinkStoryFromBookshelf } =
  loadTsModule('@/data/story-title-permissions');
const { displayStoryTitle } = loadTsModule('@/data/story-summary');

const state = { calls: 0, client: undefined };
const { supabaseStoryRepository } = loadTsModule('@/data/supabase-story-repository', {
  stubs: {
    '@/data/supabase-client': {
      async getSupabaseClient() { state.calls++; return state.client; },
    },
    '@/data/supabase-story-mappers': {
      mapBookshelfRecord: value => value,
      mapStoryLinkRecord: value => value,
      mapStoryRecord: value => value,
    },
    '@/data/hosted-preview': { assertHostedSampleModule() {}, assertHostedMediaSource() {} },
    '@/data/mux-upload': {
      muxUploader: { async createUpload() { throw new Error('unexpected Mux request'); } },
    },
  },
});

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
    const screenLoader = createTsTestLoader({
      stubs: {
        react,
        'expo-router': {
          Link: 'Link', router: { replace: value => routes.push(value), back() {} },
          useLocalSearchParams: () => ({ id: summary.id, bookshelfId: shelf.id }),
          useNavigation: () => ({ getState: () => ({ routes: [{ name: 'bookshelf/[id]', params: { id: shelf.id } }, { name: 'story/[id]' }], index: 1 }) }),
          usePreventRemove: () => () => {},
          // Keep focus callbacks separate from useEffect (e.g. repository-ref sync) so harness loads stay targeted.
          useFocusEffect: callback => focusEffects.push(callback),
        },
        '@/components/bookshelf/story-card': { ReaderAvatar: 'ReaderAvatar' },
        '@/components/bookshelf/story-date': { StoryDate: 'StoryDate' },
        '@/components/player/player-buttons': { PlayerButton, PlayerLinkButton },
        '@/components/player/story-player': { StoryPlayer: 'StoryPlayer' },
        '@/components/player/player-back': {
          resolvePlayerBack: () => ({ kind: 'back' }),
          playerBackLabel: () => 'Bookshelf',
        },
        '@/components/player/player-back-prevention': {
          releasePlayerBackPrevention() {},
          setPlayerBackPreventionReleaser() {},
        },
        '@/components/story-note': { StoryNote: 'StoryNote' },
        '@/components/confirm': { confirmStoryRemoval: async (...args) => {
          removalConfirmations.push(args);
          return true;
        } },
        '@/auth/auth-provider': { useAuth: () => ({
          session: { identity: activeViewer }, provider: activeMode === 'hosted' ? 'supabase' : 'local', status: 'signed-in',
          authLoadError: activeAuthLoadError, refresh: async () => { authRefreshCalls++; },
        }) },
        '@/auth/story-viewer': { resolveStoryViewer: session => session?.identity ?? null },
        '@/data': {
          STORY_NOTE_MAX_LENGTH: 280, STORY_TITLE_MAX_LENGTH: 60,
          storiesForChild: (childName) => childName ? `Stories for ${childName}` : 'Stories for this child',
          useAppStories: () => ({ repository: activeRepository, hydrated: activeHydrated, loadError: activeLoadError,
            retryLoad: async () => {}, hosted: activeMode === 'hosted' }),
        },
        '@/data/story-repository': {
          canDeleteStory, canEditStoryDetails, canEditStoryTitle, canUnlinkStoryFromBookshelf,
          displayStoryTitle,
          fixtureStoryRepository: { listStoryIds: () => [] },
        },
        '@/components/auth/preview-account-access': { PreviewAccountAccess: 'PreviewAccountAccess' },
        '@/components/dev/optional-dev-login': { DevLoginPanel: null },
        '@/components/garden/garden-artwork': { GardenArtwork: 'GardenArtwork' },
        '@/components/parent-setup/profile-setup-card': { ProfileSetupCard: 'ProfileSetupCard' },
        '@/components/parent-setup/family-avatar-choice': { FamilyAvatarMark: 'FamilyAvatarMark' },
        '@/components/avatar/child-avatar': { ChildAvatar: 'ChildAvatar' },
        '@/data/story-seen-state': {
          EMPTY_SEEN_STORIES: {},
          countNewStoriesForViewer: () => 0,
          getCachedSeenStoryIds: () => ({}),
          isStoryNewForViewer: () => false,
          loadSeenStoryIds: async () => ({}),
          markStorySeen: async () => ({}),
        },
      },
    });
    const storyModule = screenLoader.load('@/app/story/[id]');
    const libraryModule = screenLoader.load('@/components/bookshelf/library-screen');

    let storySlots = [];
    let librarySlots = [];
    const renderStory = () => { activeSlots = storySlots; slotIndex = 0; return resolve(storyModule.default()); };
    const renderLibrary = () => {
      activeSlots = librarySlots; slotIndex = 0; refIndex = 0; activeRefs = []; effects = []; focusEffects = [];
      return resolve(libraryModule.LibraryScreen());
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
  }

console.log('Story title owner checks passed.');
