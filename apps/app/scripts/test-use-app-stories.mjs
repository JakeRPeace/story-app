import assert from 'node:assert/strict';
import { loadTsModule } from './ts-test-loader.mjs';

const shelf = { id: 'shelf-a', childName: 'Synthetic Child', name: "Synthetic Child’s Bookshelf", viewerRole: 'parent' };
const storyA = { id: 'story-a', title: 'Synthetic A', readerId: 'user-a' };
const storyB = { id: 'story-b', title: 'Synthetic B', readerId: 'user-a' };

let focusEffects = [];
let currentHook;
let listCalls = 0;
let holdInflight = false;
let releaseInflight;
let titleWrites = 0;
let noteWrites = 0;
let deleteWrites = 0;
let restoreWrites = 0;
let restoreDeletedWrites = 0;
let currentViewerId = 'user-a';

const { useAppStories, invalidateLibraryRemoteCache } = loadTsModule('@/data/use-app-stories', {
  stubs: {
    '@/data/hosted-preview': { supabaseStoriesSelected: true },
    '@/data/client-failure-reporting': {
      reportClientFailure() {},
      withFailurePhase(phase, error) {
        const err = error instanceof Error ? error : new Error(String(error?.message ?? error));
        err.phase = phase;
        return err;
      },
    },
    '@/auth/story-viewer': {
      resolveStoryViewer(session) {
        if (!session?.identity?.id) return undefined;
        return { id: session.identity.id, role: 'parent' };
      },
    },
    '@/auth/auth-provider': {
      useAuth() {
        return {
          session: {
            identity: {
              id: currentViewerId,
              bookshelfRoles: { 'shelf-a': 'parent' },
            },
          },
        };
      },
    },
    '@/data/local-story-repository': {
      useLocalStories() {
        return {
          hydrated: true,
          loadError: false,
          async retryLoad() {},
          getActiveDraft() {},
          listRecoveredRecordings() { return []; },
        };
      },
      async updateStoryNote() {},
    },
    '@/data/supabase-story-repository': {
      supabaseStoryRepository: {
        async listBookshelves() {
          listCalls += 1;
          if (holdInflight) {
            await new Promise((resolve) => { releaseInflight = resolve; });
          }
          return [{ ...shelf }];
        },
        async listStories() {
          return [{ ...storyA }, { ...storyB }];
        },
        async getStory(id) {
          return id === storyA.id ? { ...storyA } : id === storyB.id ? { ...storyB } : undefined;
        },
        async updateStoryTitle() { titleWrites += 1; },
        async updateStoryNote() { noteWrites += 1; },
        async deleteStory() { deleteWrites += 1; },
        async restoreStory() { restoreWrites += 1; },
        async listDeletedStories() { return []; },
        async restoreDeletedStory() { restoreDeletedWrites += 1; },
      },
    },
    'expo-router': {
      useFocusEffect(callback) {
        focusEffects.push(callback);
      },
    },
    react: {
      useState(initial) {
        const hook = currentHook;
        const index = hook.stateIndex++;
        if (hook.states[index] === undefined) {
          hook.states[index] = typeof initial === 'function' ? initial() : initial;
        }
        return [hook.states[index], (value) => {
          hook.states[index] = typeof value === 'function' ? value(hook.states[index]) : value;
        }];
      },
      useReducer(reducer, initial) {
        const hook = currentHook;
        const index = hook.reducerIndex++;
        if (hook.reducers[index] === undefined) hook.reducers[index] = initial;
        return [hook.reducers[index], () => {
          hook.reducers[index] = reducer(hook.reducers[index]);
        }];
      },
      useRef(initial) {
        const hook = currentHook;
        const index = hook.refIndex++;
        if (hook.refs[index] === undefined) hook.refs[index] = { current: initial };
        return hook.refs[index];
      },
      useEffect(effect, deps) {
        const hook = currentHook;
        const index = hook.effectIndex++;
        const previous = hook.effects[index];
        if (!previous || deps.some((value, depIndex) => value !== previous[depIndex])) {
          hook.effects[index] = deps;
          effect();
        }
      },
      useMemo(factory) { return factory(); },
      useCallback(fn) { return fn; },
    },
  },
});

function renderHook(storyId) {
  const hook = { stateIndex: 0, reducerIndex: 0, refIndex: 0, effectIndex: 0, states: [], reducers: [], refs: [], effects: [] };
  const run = () => {
    hook.stateIndex = 0;
    hook.reducerIndex = 0;
    hook.refIndex = 0;
    hook.effectIndex = 0;
    currentHook = hook;
    focusEffects = [];
    const result = useAppStories(storyId);
    return { result, focusEffect: focusEffects[0] };
  };
  const first = run();
  assert.equal(typeof first.focusEffect, 'function', 'hosted hook registers one focus effect');
  return {
    run,
    async focus() {
      const { focusEffect } = run();
      focusEffect();
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));
      return run().result;
    },
  };
}

const library = renderHook(undefined);
let libraryResult = await library.focus();
assert.equal(libraryResult.hosted, true);
assert.equal(libraryResult.hydrated, true);
assert.ok(libraryResult.repository.listStories('shelf-a', { id: 'user-a', role: 'parent' }).length >= 1);
const listAfterLibrary = listCalls;
assert.ok(listAfterLibrary >= 1, 'Library focus loads remote shelves');

const storyScreen = renderHook('story-a');
let storyResult = await storyScreen.focus();
assert.equal(storyResult.hydrated, true);
const listAfterStory = listCalls;
assert.ok(listAfterStory > listAfterLibrary, 'Story screen uses a distinct cache key and fetches');

libraryResult = await library.focus();
assert.equal(listCalls, listAfterStory, 'fresh Library cache skips network within TTL');

await storyResult.repository.deleteStory('story-a', { id: 'user-a', role: 'parent' }, 'shelf-a');
assert.equal(deleteWrites, 1);
storyResult = await storyScreen.focus();
const listAfterDelete = listCalls;
assert.ok(listAfterDelete > listAfterStory, 'write forces the current screen to refetch');

libraryResult = await library.focus();
assert.ok(listCalls > listAfterDelete, 'Library refetches after write even inside TTL');

holdInflight = true;
const slow = renderHook('story-b');
const slowFocusPromise = slow.focus();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(typeof releaseInflight, 'function', 'slow fetch is waiting');
invalidateLibraryRemoteCache();
const callsAtInvalidate = listCalls;
holdInflight = false;
releaseInflight();
await slowFocusPromise;
await slow.focus();
assert.ok(listCalls > callsAtInvalidate, 'post-write focus does not reuse pre-write in-flight fetch');

const beforeTitle = listCalls;
await libraryResult.repository.updateStoryTitle(
  { id: 'story-b', readerId: 'user-a' },
  'Renamed Synthetic',
  { id: 'user-a', role: 'parent' },
);
assert.equal(titleWrites, 1);
await library.focus();
assert.ok(listCalls > beforeTitle, 'rename clears the whole library remote cache');

const beforeNote = listCalls;
await libraryResult.repository.updateStoryNote(
  { id: 'story-b', readerId: 'user-a' },
  'Synthetic updated note',
  { id: 'user-a', role: 'parent' },
);
assert.equal(noteWrites, 1);
await library.focus();
assert.ok(listCalls > beforeNote, 'note update clears the whole library remote cache');

const beforeRestore = listCalls;
libraryResult = await library.focus();
await libraryResult.repository.restoreDeletedStory('story-a', { id: 'user-a', role: 'parent' });
assert.equal(restoreDeletedWrites, 1);
await library.focus();
assert.ok(listCalls > beforeRestore, 'restoreDeleted clears the whole library remote cache');

const beforeViewerChange = listCalls;
currentViewerId = 'user-b';
await library.focus();
assert.ok(listCalls > beforeViewerChange, 'changing viewer clears prior viewer snapshots');
const beforeSignOut = listCalls;
currentViewerId = undefined;
await library.focus();
currentViewerId = 'user-a';
await library.focus();
assert.ok(listCalls > beforeSignOut, 'signing out clears snapshots before a later sign-in');

assert.equal(restoreWrites, 0);
console.info('useAppStories library remote cache hook tests passed');
