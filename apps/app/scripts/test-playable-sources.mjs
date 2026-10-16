import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/components/player/resolve-playable-sources.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
});
const { resolvePlayableSources } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

const webSources = [17, 'https://example.test/story.mp4'];
let webLoaderCalls = 0;
assert.deepEqual(await resolvePlayableSources(webSources, 'web', async () => {
  webLoaderCalls += 1;
  throw new Error('web must not load asset modules');
}), webSources);
assert.equal(webLoaderCalls, 0);

const localAsset = await resolvePlayableSources([17], 'android', async (moduleId) => {
  assert.equal(moduleId, 17);
  return { localUri: 'file:///cache/story.mp4', uri: 'https://metro.test/story.mp4' };
});
assert.deepEqual(localAsset, ['file:///cache/story.mp4']);

const remoteFallback = await resolvePlayableSources([23], 'ios', async (moduleId) => {
  assert.equal(moduleId, 23);
  return { localUri: null, uri: 'https://metro.test/story.mp4' };
});
assert.deepEqual(remoteFallback, ['https://metro.test/story.mp4']);

const stringSources = ['file:///draft/story.mp4', 'https://cdn.test/story.mp4'];
let stringLoaderCalls = 0;
assert.deepEqual(await resolvePlayableSources(stringSources, 'android', async () => {
  stringLoaderCalls += 1;
  throw new Error('string sources must pass through');
}), stringSources);
assert.equal(stringLoaderCalls, 0);

await assert.rejects(
  resolvePlayableSources([29], 'android', async () => {
    throw new Error('asset unavailable');
  }),
  /asset unavailable/,
);

// Exercise the hook with a small hook runner so source changes, cleanup, retry,
// and its timeout can be verified without mounting Expo or starting Metro.
const hookSource = await readFile(new URL('../src/components/player/use-playable-sources.ts', import.meta.url), 'utf8');
const hookOutput = ts.transpileModule(hookSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
let cursor = 0;
let state = [];
let effectSlots = new Map();
let scheduledEffects = [];
let stateUpdates = 0;
const assetRequests = [];
const fakeReact = {
  useState(initial) {
    const index = cursor++;
    if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
    return [state[index], (next) => {
      state[index] = typeof next === 'function' ? next(state[index]) : next;
      stateUpdates += 1;
    }];
  },
  useCallback(callback) {
    cursor += 1;
    return callback;
  },
  useEffect(create, deps) {
    const index = cursor++;
    scheduledEffects.push({ index, create, deps });
  },
};
const fakeAsset = {
  fromModule(moduleId) {
    let resolve;
    let reject;
    const download = new Promise((res, rej) => { resolve = res; reject = rej; });
    assetRequests.push({ moduleId, resolve, reject });
    return { localUri: `file:///cache/${moduleId}.mp4`, uri: `https://metro.test/${moduleId}.mp4`, downloadAsync: () => download };
  },
};
const fakePlatform = { OS: 'android' };
const hookModule = { exports: {} };
const hookRequire = (name) => {
  if (name === 'expo-asset') return { Asset: fakeAsset };
  if (name === 'react') return fakeReact;
  if (name === 'react-native') return { Platform: fakePlatform };
  if (name === '@/components/player/resolve-playable-sources') return { resolvePlayableSources };
  throw new Error(`Unexpected hook import: ${name}`);
};
new Function('require', 'module', 'exports', hookOutput)(hookRequire, hookModule, hookModule.exports);
const { usePlayableSources, PLAYABLE_SOURCE_RESOLUTION_TIMEOUT_MS } = hookModule.exports;
const sameDeps = (left, right) => left.length === right.length && left.every((value, index) => Object.is(value, right[index]));
function createHookHarness() {
  state = [];
  effectSlots = new Map();
  stateUpdates = 0;
  return {
    render(sources) {
      cursor = 0;
      scheduledEffects = [];
      const result = usePlayableSources(sources);
      for (const effect of scheduledEffects) {
        const previous = effectSlots.get(effect.index);
        if (previous && sameDeps(previous.deps, effect.deps)) continue;
        previous?.cleanup?.();
        effectSlots.set(effect.index, { deps: effect.deps, cleanup: effect.create() });
      }
      return result;
    },
    unmount() {
      for (const effect of effectSlots.values()) effect.cleanup?.();
      effectSlots.clear();
    },
    get updates() { return stateUpdates; },
  };
}
const getRequest = (moduleId) => {
  const request = [...assetRequests].reverse().find((item) => item.moduleId === moduleId);
  assert.ok(request, `expected asset ${moduleId} to start resolving`);
  return request;
};
const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
};

const changingHook = createHookHarness();
assert.equal(changingHook.render([71]).pending, true);
const staleRequest = getRequest(71);
assert.equal(changingHook.render([72]).pending, true);
const currentRequest = getRequest(72);
staleRequest.resolve();
await flushMicrotasks();
assert.deepEqual(changingHook.render([72]).sources, undefined, 'a previous source resolution cannot replace the current source');
currentRequest.resolve();
await flushMicrotasks();
assert.deepEqual(changingHook.render([72]).sources, ['file:///cache/72.mp4']);
changingHook.unmount();

const cancellingHook = createHookHarness();
cancellingHook.render([73]);
const cancelledRequest = getRequest(73);
const updatesBeforeUnmount = cancellingHook.updates;
cancellingHook.unmount();
cancelledRequest.resolve();
await flushMicrotasks();
assert.equal(cancellingHook.updates, updatesBeforeUnmount, 'unmounted hook ignores a late asset resolution');

const retryHook = createHookHarness();
assert.equal(retryHook.render([74]).pending, true);
getRequest(74).reject(new Error('asset unavailable'));
await flushMicrotasks();
let failedResolution = retryHook.render([74]);
assert.equal(failedResolution.failed, true);
failedResolution.retry();
assert.equal(retryHook.render([74]).pending, true, 'retry starts a new resolution attempt');
const retryRequest = getRequest(74);
retryRequest.resolve();
await flushMicrotasks();
assert.deepEqual(retryHook.render([74]).sources, ['file:///cache/74.mp4']);
retryHook.unmount();

const originalSetTimeout = globalThis.setTimeout;
const originalClearTimeout = globalThis.clearTimeout;
const fakeTimers = [];
globalThis.setTimeout = (callback, delay) => {
  const timer = { callback, delay, cleared: false };
  fakeTimers.push(timer);
  return timer;
};
globalThis.clearTimeout = (timer) => { if (timer) timer.cleared = true; };
try {
  const timeoutHook = createHookHarness();
  assert.equal(timeoutHook.render([75]).pending, true);
  const timedOutRequest = getRequest(75);
  const timer = fakeTimers.at(-1);
  assert.equal(timer.delay, PLAYABLE_SOURCE_RESOLUTION_TIMEOUT_MS);
  timer.callback();
  assert.equal(timeoutHook.render([75]).failed, true, 'a stalled resolution becomes retryable');
  timedOutRequest.resolve();
  await flushMicrotasks();
  assert.equal(timeoutHook.render([75]).failed, true, 'a late result cannot clear the timeout failure');
  timeoutHook.unmount();
} finally {
  globalThis.setTimeout = originalSetTimeout;
  globalThis.clearTimeout = originalClearTimeout;
}

console.info('Playable source tests passed');
