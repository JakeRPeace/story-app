import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'use-app-stories-'));

try {
  const writeTs = async (name, source, replacements = []) => {
    let text = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    for (const [from, to] of replacements) text = text.replaceAll(from, to);
    await writeFile(join(directory, name), text);
  };

  const cacheSource = await readFile(new URL('../src/data/library-remote-cache.ts', import.meta.url), 'utf8');
  await writeTs('library-remote-cache.mjs', cacheSource);

  const snapshotSource = await readFile(new URL('../src/data/remote-story-snapshot.ts', import.meta.url), 'utf8');
  await writeTs('remote-story-snapshot.mjs', snapshotSource, [
    ["'./story-repository'", "'./story-repository.mjs'"],
  ]);
  await writeFile(join(directory, 'story-repository.mjs'), 'export {};');

  const shelf = { id: 'shelf-a', childName: 'Synthetic Child', name: "Synthetic Child’s Bookshelf", viewerRole: 'parent' };
  const storyA = { id: 'story-a', title: 'Synthetic A', readerId: 'user-a' };
  const storyB = { id: 'story-b', title: 'Synthetic B', readerId: 'user-a' };

  await writeFile(join(directory, 'hosted-preview.mjs'), 'export const supabaseStoriesSelected = true;');
  await writeFile(join(directory, 'story-viewer.mjs'), `
export function resolveStoryViewer(session) {
  if (!session?.identity?.id) return undefined;
  return { id: session.identity.id, role: 'parent' };
}
`);
  await writeFile(join(directory, 'auth-provider.mjs'), `
export function useAuth() {
  return {
    session: {
      identity: {
        id: 'user-a',
        bookshelfRoles: { 'shelf-a': 'parent' },
      },
    },
  };
}
`);
  await writeFile(join(directory, 'local-story-repository.mjs'), `
export function useLocalStories() {
  return {
    hydrated: true,
    loadError: false,
    async retryLoad() {},
    getActiveDraft() {},
    listRecoveredRecordings() { return []; },
  };
}
export async function updateStoryNote() {}
`);
  await writeFile(join(directory, 'supabase-story-repository.mjs'), `
const shelf = ${JSON.stringify(shelf)};
const storyA = ${JSON.stringify(storyA)};
const storyB = ${JSON.stringify(storyB)};
export const supabaseStoryRepository = {
  async listBookshelves() {
    globalThis.__listCalls = (globalThis.__listCalls ?? 0) + 1;
    if (globalThis.__holdInflight) {
      await new Promise((resolve) => { globalThis.__releaseInflight = resolve; });
    }
    return [{ ...shelf }];
  },
  async listStories() {
    return [{ ...storyA }, { ...storyB }];
  },
  async getStory(id) {
    return id === storyA.id ? { ...storyA } : id === storyB.id ? { ...storyB } : undefined;
  },
  async updateStoryTitle() { globalThis.__titleWrites = (globalThis.__titleWrites ?? 0) + 1; },
  async deleteStory() { globalThis.__deleteWrites = (globalThis.__deleteWrites ?? 0) + 1; },
  async restoreStory() { globalThis.__restoreWrites = (globalThis.__restoreWrites ?? 0) + 1; },
  async listDeletedStories() { return []; },
  async restoreDeletedStory() { globalThis.__restoreDeletedWrites = (globalThis.__restoreDeletedWrites ?? 0) + 1; },
};
`);
  await writeFile(join(directory, 'expo-router.mjs'), `
export function useFocusEffect(callback) {
  globalThis.__focusEffects.push(callback);
}
`);
  await writeFile(join(directory, 'react.mjs'), `
export function useState(initial) {
  const hook = globalThis.__currentHook;
  const index = hook.stateIndex++;
  if (hook.states[index] === undefined) hook.states[index] = typeof initial === 'function' ? initial() : initial;
  return [hook.states[index], (value) => {
    hook.states[index] = typeof value === 'function' ? value(hook.states[index]) : value;
  }];
}
export function useReducer(reducer, initial) {
  const hook = globalThis.__currentHook;
  const index = hook.reducerIndex++;
  if (hook.reducers[index] === undefined) hook.reducers[index] = initial;
  return [hook.reducers[index], () => {
    hook.reducers[index] = reducer(hook.reducers[index]);
  }];
}
export function useRef(initial) {
  const hook = globalThis.__currentHook;
  const index = hook.refIndex++;
  if (hook.refs[index] === undefined) hook.refs[index] = { current: initial };
  return hook.refs[index];
}
export function useMemo(factory) { return factory(); }
export function useCallback(fn) { return fn; }
`);

  const hookSource = await readFile(new URL('../src/data/use-app-stories.ts', import.meta.url), 'utf8');
  await writeTs('use-app-stories.mjs', hookSource, [
    ["'./library-remote-cache'", "'./library-remote-cache.mjs'"],
    ["'./hosted-preview'", "'./hosted-preview.mjs'"],
    ["'./local-story-repository'", "'./local-story-repository.mjs'"],
    ["'./remote-story-snapshot'", "'./remote-story-snapshot.mjs'"],
    ["'./supabase-story-repository'", "'./supabase-story-repository.mjs'"],
    ["'./story-repository'", "'./story-repository.mjs'"],
    ["'@/auth/auth-provider'", "'./auth-provider.mjs'"],
    ["'@/auth/story-viewer'", "'./story-viewer.mjs'"],
    ["'expo-router'", "'./expo-router.mjs'"],
    ['from "react"', 'from "./react.mjs"'],
    ["from 'react'", "from './react.mjs'"],
  ]);

  globalThis.__focusEffects = [];
  globalThis.__listCalls = 0;
  globalThis.__holdInflight = false;
  globalThis.__titleWrites = 0;
  globalThis.__deleteWrites = 0;
  globalThis.__restoreWrites = 0;
  globalThis.__restoreDeletedWrites = 0;

  const { useAppStories, invalidateLibraryRemoteCache } = await import(
    pathToFileURL(join(directory, 'use-app-stories.mjs'))
  );

  function renderHook(storyId) {
    const hook = { stateIndex: 0, reducerIndex: 0, refIndex: 0, states: [], reducers: [], refs: [] };
    const run = () => {
      hook.stateIndex = 0;
      hook.reducerIndex = 0;
      hook.refIndex = 0;
      globalThis.__currentHook = hook;
      globalThis.__focusEffects = [];
      const result = useAppStories(storyId);
      return { result, focusEffect: globalThis.__focusEffects[0] };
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
  const listAfterLibrary = globalThis.__listCalls;
  assert.ok(listAfterLibrary >= 1, 'Library focus loads remote shelves');

  const storyScreen = renderHook('story-a');
  let storyResult = await storyScreen.focus();
  assert.equal(storyResult.hydrated, true);
  const listAfterStory = globalThis.__listCalls;
  assert.ok(listAfterStory > listAfterLibrary, 'Story screen uses a distinct cache key and fetches');

  libraryResult = await library.focus();
  assert.equal(globalThis.__listCalls, listAfterStory, 'fresh Library cache skips network within TTL');

  await storyResult.repository.deleteStory('story-a', { id: 'user-a', role: 'parent' }, 'shelf-a');
  assert.equal(globalThis.__deleteWrites, 1);
  storyResult = await storyScreen.focus();
  const listAfterDelete = globalThis.__listCalls;
  assert.ok(listAfterDelete > listAfterStory, 'write forces the current screen to refetch');

  libraryResult = await library.focus();
  assert.ok(globalThis.__listCalls > listAfterDelete, 'Library refetches after write even inside TTL');

  globalThis.__holdInflight = true;
  const slow = renderHook('story-b');
  const slowFocusPromise = slow.focus();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(typeof globalThis.__releaseInflight, 'function', 'slow fetch is waiting');
  invalidateLibraryRemoteCache();
  const callsAtInvalidate = globalThis.__listCalls;
  globalThis.__holdInflight = false;
  globalThis.__releaseInflight();
  await slowFocusPromise;
  await slow.focus();
  assert.ok(globalThis.__listCalls > callsAtInvalidate, 'post-write focus does not reuse pre-write in-flight fetch');

  const beforeTitle = globalThis.__listCalls;
  await libraryResult.repository.updateStoryTitle(
    { id: 'story-b', readerId: 'user-a' },
    'Renamed Synthetic',
    { id: 'user-a', role: 'parent' },
  );
  assert.equal(globalThis.__titleWrites, 1);
  await library.focus();
  assert.ok(globalThis.__listCalls > beforeTitle, 'rename clears the whole library remote cache');

  const beforeRestore = globalThis.__listCalls;
  libraryResult = await library.focus();
  await libraryResult.repository.restoreDeletedStory('story-a', { id: 'user-a', role: 'parent' });
  assert.equal(globalThis.__restoreDeletedWrites, 1);
  await library.focus();
  assert.ok(globalThis.__listCalls > beforeRestore, 'restoreDeleted clears the whole library remote cache');

  console.info('useAppStories library remote cache hook tests passed');
} finally {
  await rm(directory, { recursive: true, force: true });
}
