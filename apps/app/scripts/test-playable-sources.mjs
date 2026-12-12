import assert from 'node:assert/strict';
import { loadTsModule } from './ts-test-loader.mjs';

const { resolvePlayableSources } = loadTsModule('@/components/player/resolve-playable-sources');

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

const { createSignedPlaybackSession } = loadTsModule('@/components/player/signed-playback');
let clock = 1000;
let signings = 0;
let rejectSigning = false;
const signedSession = createSignedPlaybackSession({
  playbackSource: ['https://media.example/old-0', 'https://media.example/old-1'],
  playbackExpiresAt: 2000,
  async refreshPlayback() {
    signings++;
    if (rejectSigning) throw new Error('Could not open this Story media');
    return { source: [`https://media.example/new-${signings}-0`, `https://media.example/new-${signings}-1`], expiresAt: clock + 1000 };
  },
}, () => clock);
await signedSession.resolve('expired');
assert.equal(signings, 0, 'a valid signed URL is reused');
clock = 2000;
assert.equal(signedSession.isExpired(), true);
assert.deepEqual(await signedSession.resolve('expired'), ['https://media.example/new-1-0', 'https://media.example/new-1-1']);
assert.equal(signedSession.isExpired(), false);
await signedSession.resolve('error');
assert.equal(signings, 2, 'a playback error forces signing even before expiry');
await signedSession.resolve('retry');
assert.equal(signings, 3, 'Try Again always forces signing');
const concurrent = await Promise.all([signedSession.resolve('error'), signedSession.resolve('retry')]);
assert.equal(signings, 4, 'overlapping playback recovery shares one signing request');
assert.deepEqual(concurrent[0], concurrent[1]);
rejectSigning = true;
await assert.rejects(signedSession.resolve('retry'), /Could not open this Story media/);
rejectSigning = false;
await signedSession.resolve('retry');
assert.equal(signings, 6, 'a failed signing attempt remains retryable');
const localSession = createSignedPlaybackSession({ playbackSource: 17 }, () => clock);
assert.equal(await localSession.resolve('retry'), 17, 'local sample playback does not require signing');
const expiredResult = createSignedPlaybackSession({ playbackSource: 'old', playbackExpiresAt: 0,
  async refreshPlayback() { return { source: 'still-expired', expiresAt: clock }; },
}, () => clock);
await assert.rejects(expiredResult.resolve('expired'), /Could not open this Story media/);

await assert.rejects(
  resolvePlayableSources([29], 'android', async () => {
    throw new Error('asset unavailable');
  }),
  /asset unavailable/,
);

// Exercise the hook with a small hook runner so source changes, cleanup, retry,
// and its timeout can be verified without mounting Expo or starting Metro.
let cursor = 0;
let state = [];
let effectSlots = new Map();
let scheduledEffects = [];
let stateUpdates = 0;
const assetRequests = [];
const fakeReact = {
  useRef(initial) {
    const index = cursor++;
    return state[index] ??= { current: initial };
  },
  useMemo(create, deps) {
    const index = cursor++;
    if (!state[index] || !sameDeps(state[index].deps, deps)) state[index] = { deps, value: create() };
    return state[index].value;
  },
  useSyncExternalStore(_subscribe, get) { cursor++; return get(); },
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
const { usePlayableSources, PLAYABLE_SOURCE_RESOLUTION_TIMEOUT_MS } = loadTsModule(
  '@/components/player/use-playable-sources',
  {
    defaultStubs: false,
    stubs: {
      'expo-asset': { Asset: fakeAsset },
      react: fakeReact,
      'react-native': { Platform: fakePlatform },
      '@/components/player/resolve-playable-sources': { resolvePlayableSources },
    },
  },
);
const sameDeps = (left, right) => left.length === right.length && left.every((value, index) => Object.is(value, right[index]));
function createHookHarness(renderHook = usePlayableSources) {
  state = [];
  effectSlots = new Map();
  stateUpdates = 0;
  return {
    render(sources) {
      cursor = 0;
      scheduledEffects = [];
      const result = renderHook(sources);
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

// Exercise the actual Player's expiry effect, playback error, and Try Again.
const element = (type, props) => ({ type, props });
const players = new Map();
let player;
let replacements = 0;
const stageListeners = {};
const loadedSegments = [];
const hlsAttachments = [];
const { StoryPlayer } = loadTsModule('@/components/player/story-player', {
  dev: false,
  stubs: {
    react: fakeReact,
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-native': { Platform: { OS: 'web' }, StyleSheet: { create: value => value }, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView' },
    expo: { useEventListener(_target, event, callback) { stageListeners[event] = callback; } },
    'expo-video': {
      VideoView: 'VideoView',
      useVideoPlayer(source) {
        if (!players.has(source)) players.set(source, {
          status: 'readyToPlay', addListener: () => ({ remove() {} }),
          async replaceAsync() { replacements++; this.status = 'readyToPlay'; },
        });
        return player = players.get(source);
      },
    },
    '@/components/player/signed-playback': { createSignedPlaybackSession },
    '@/components/player/use-playable-sources': { usePlayableSources: sources => ({ sources, pending: false, failed: false, retry() {} }) },
    '@/components/player/media-element': {
      attachHlsSource(_container, source) { hlsAttachments.push(source); return () => {}; },
      hasMediaError: () => false, setMediaFocusable() {}, async playMedia() {},
      async loadSourceAndPlay(_player, _container, source) { loadedSegments.push(source); },
    },
    '@/components/player/player-buttons': { PlayerButton: 'PlayerButton', PlayerButtonRow: 'PlayerButtonRow', PlayerLinkButton: 'PlayerLinkButton' },
    '@/components/player/source-loading-status': { SourceLoadingStatus: 'SourceLoadingStatus' },
    '@/components/player/autoplay-intent': { consumeAutoplay: () => false, requestAutoplay() {} },
    '@/components/player/safe-playback-error-message': { safePlaybackErrorMessage: (m) => m || 'unknown' },
    '@/components/story-note': { StoryNote: 'StoryNote' },
    '@/constants/theme': { FontFamily: {}, Palette: {}, Radii: {}, SpacingScale: {} },
    '@/lib/haptics': { hapticLightImpact() {} },
  },
});
const findElement = (node, match) => {
  if (!node || typeof node !== 'object') return undefined;
  if (match(node)) return node;
  for (const child of [node.props?.children].flat()) {
    const found = findElement(child, match);
    if (found) return found;
  }
};
const StoryPlayerStage = findElement(StoryPlayer({ story: { id: 'probe' } }), (node) => typeof node.type === 'function')?.type;
assert.equal(typeof StoryPlayerStage, 'function', 'StoryPlayer renders StoryPlayerStage');
const originalNow = Date.now;
const hadDev = Object.hasOwn(globalThis, '__DEV__');
const originalDev = globalThis.__DEV__;
let stageClock = 10_000;
let stageSignings = 0;
let stageSigningFails = false;
const stageTimers = [];
globalThis.__DEV__ = false;
globalThis.setTimeout = (callback, delay) => { const timer = { callback, delay, cleared: false }; stageTimers.push(timer); return timer; };
globalThis.clearTimeout = timer => { if (timer) timer.cleared = true; };
Date.now = () => stageClock;
const stageHarness = createHookHarness(StoryPlayerStage);
const sameSignedSource = 'https://media.example/same-signed-url';
const stageProps = { story: {
  id: 'signed-story', title: 'Synthetic Story', readerName: 'Test Reader', playbackSource: sameSignedSource,
  playbackExpiresAt: stageClock + 1000,
  async refreshPlayback() {
    stageSignings++;
    if (stageSigningFails) throw new Error('Synthetic signing failure');
    return { source: sameSignedSource, expiresAt: stageClock + 1000 };
  },
} };
try {
  stageHarness.render(stageProps);
  const expiryTimer = stageTimers.find(timer => !timer.cleared);
  assert.equal(expiryTimer.delay, 1000);
  stageClock += 1000;
  expiryTimer.callback();
  await flushMicrotasks();
  stageHarness.render(stageProps);
  assert.equal(stageSignings, 1, 'an idle hosted Player re-signs at URL expiry');
  assert.ok(replacements > 0, 'a refreshed URL reloads even when signing returns the same string');

  // A person pressing Play permits one automatic recovery for that attempt.
  const ready = stageHarness.render(stageProps);
  findElement(ready, node => node.props?.accessibilityLabel?.startsWith('Play Synthetic')).props.onPress();
  stageClock += 1000; // The signature can expire while a buffered segment plays.
  player.status = 'error';
  stageHarness.render(stageProps);
  await flushMicrotasks();
  stageHarness.render(stageProps);
  assert.equal(stageSignings, 2, 'the hosted Player automatically re-signs on playback error');
  player.status = 'error';
  const failed = stageHarness.render(stageProps);
  const retryButton = findElement(failed, node => node.props?.label === 'Try Again');
  assert.ok(retryButton, 'repeated errors offer an explicit retry without a signing loop');
  stageSigningFails = true;
  retryButton.props.onPress();
  await flushMicrotasks();
  const signingFailedTree = stageHarness.render(stageProps);
  assert.equal(stageSignings, 3, 'Try Again requests a fresh signature');
  stageSigningFails = false;
  findElement(signingFailedTree, node => node.props?.label === 'Try Again').props.onPress();
  await flushMicrotasks();
  stageHarness.render(stageProps);
  stageHarness.render(stageProps);
  assert.equal(stageSignings, 4, 'signing failures remain retryable without duplicate error refreshes');
} finally {
  stageHarness.unmount();
  Date.now = originalNow;
  globalThis.setTimeout = originalSetTimeout;
  globalThis.clearTimeout = originalClearTimeout;
}

// Multi-segment Stories on Mux are a list of HLS sources: playToEnd hands the next one to the platform
// helper in order (hls.js on web, replaceAsync natively) and only the last one ends the Story.
{
  const segmentUrls = ['a', 'b', 'c'].map((id) => `https://stream.mux.com/segment-${id}.m3u8?token=synthetic-token`);
  const segmentHarness = createHookHarness(StoryPlayerStage);
  const segmentProps = { story: {
    id: 'segmented-story', title: 'Synthetic Story', readerName: 'Test Reader',
    playbackSource: segmentUrls, playbackExpiresAt: Date.now() + 45 * 60 * 1000,
  } };
  loadedSegments.length = 0;
  hlsAttachments.length = 0;
  try {
    segmentHarness.render(segmentProps);
    assert.deepEqual(hlsAttachments, [segmentUrls[0]], 'hls.js attaches to the first segment; later segments reuse it');
    stageListeners.playToEnd();
    stageListeners.playToEnd();
    await flushMicrotasks();
    assert.deepEqual(loadedSegments, [segmentUrls[1], segmentUrls[2]], 'segments are loaded one at a time, in order');
    const beforeEnd = segmentHarness.render(segmentProps);
    assert.equal(findElement(beforeEnd, (node) => node.props?.accessibilityLabel === 'The End'), undefined,
      'the Story is not over before the last segment ends');
    stageListeners.playToEnd();
    const ended = segmentHarness.render(segmentProps);
    assert.ok(findElement(ended, (node) => node.props?.accessibilityLabel === 'The End'), 'the last segment ends the Story');
    assert.deepEqual(loadedSegments, [segmentUrls[1], segmentUrls[2]], 'nothing is loaded after the last segment');
  } finally {
    segmentHarness.unmount();
    if (hadDev) globalThis.__DEV__ = originalDev;
    else delete globalThis.__DEV__;
  }
}

// If a signed URL expires at the boundary between segments, continue with the
// next segment after re-signing instead of restarting the whole Story.
{
  let clock = 20_000;
  const originalNow = Date.now;
  const hadDev = Object.hasOwn(globalThis, '__DEV__');
  const originalDev = globalThis.__DEV__;
  globalThis.__DEV__ = false;
  Date.now = () => clock;
  const segmentUrls = ['a', 'b', 'c'].map((id) => `https://media.example/old-${id}`);
  const refreshedUrls = ['a', 'b', 'c'].map((id) => `https://media.example/new-${id}`);
  const segmentHarness = createHookHarness(StoryPlayerStage);
  const segmentProps = { story: {
    id: 'expired-segment-story', title: 'Synthetic Story', readerName: 'Test Reader',
    playbackSource: segmentUrls, playbackExpiresAt: clock + 1000,
    async refreshPlayback() { return { source: refreshedUrls, expiresAt: clock + 60_000 }; },
  } };
  loadedSegments.length = 0;
  try {
    segmentHarness.render(segmentProps);
    clock += 1000;
    stageListeners.playToEnd();
    await flushMicrotasks();
    const ready = segmentHarness.render(segmentProps);
    assert.equal(loadedSegments.length, 0, 'the next segment waits for the re-signed source');
    findElement(ready, node => node.props?.accessibilityLabel === 'Play Synthetic Story, read by Test Reader').props.onPress();
    assert.deepEqual(loadedSegments, [refreshedUrls[1]], 'resuming after expiry starts at the next segment');
  } finally {
    segmentHarness.unmount();
    Date.now = originalNow;
    if (hadDev) globalThis.__DEV__ = originalDev;
    else delete globalThis.__DEV__;
  }
}

// The web helper gives the next segment to the hls.js instance that owns the <video>.
{
  class Hls {
    static instances = [];
    static Events = { MANIFEST_PARSED: 'manifest', ERROR: 'error' };
    static isSupported() { return true; }
    constructor() { this.loaded = []; this.destroyed = false; Hls.instances.push(this); }
    on() {}
    attachMedia() {}
    loadSource(source) { this.loaded.push(source); }
    destroy() { this.destroyed = true; }
  }
  try {
    const { attachHlsSource, loadSourceAndPlay } = loadTsModule('@/components/player/media-element.web', {
      stubs: { 'hls.js': { __esModule: true, default: Hls } },
    });
    class FakeVideo extends EventTarget {
      dataset = {}; isConnected = true; plays = 0;
      canPlayType() { return ''; }
      play() { this.plays += 1; return Promise.resolve(); }
    }
    class FakeElement { constructor(video) { this.video = video; } querySelector() { return this.video; } }
    const video = new FakeVideo();
    globalThis.HTMLElement = FakeElement;
    globalThis.window = {};
    const fakePlayer = { replaced: [], plays: 0,
      async replaceAsync(source) { this.replaced.push(source); }, play() { this.plays += 1; } };
    const container = new FakeElement(video);
    const first = 'https://stream.mux.com/segment-a.m3u8?token=t';
    const second = 'https://stream.mux.com/segment-b.m3u8?token=t';
    const flush = () => new Promise((resolve) => setImmediate(resolve));

    // Without hls.js the source is simply replaced.
    await loadSourceAndPlay(fakePlayer, container, first);
    assert.deepEqual(fakePlayer.replaced, [first]);
    assert.equal(fakePlayer.plays, 1);

    const detach = attachHlsSource(container, first);
    await flush();
    assert.equal(Hls.instances.length, 1);
    assert.deepEqual(Hls.instances[0].loaded, [first]);
    const loading = loadSourceAndPlay(fakePlayer, container, second);
    assert.deepEqual(Hls.instances[0].loaded, [first, second], 'the next segment goes to the same hls.js instance');
    assert.deepEqual(fakePlayer.replaced, [first], 'the media source is not replaced behind hls.js');
    assert.equal(video.plays, 0, 'playback waits for the next segment to have data');
    video.dispatchEvent(new Event('loadeddata'));
    await loading;
    assert.equal(video.plays, 1);

    video.dataset.hlsError = 'true';
    const failing = loadSourceAndPlay(fakePlayer, container, first);
    assert.equal(video.dataset.hlsError, undefined, 'a new segment clears the previous hls error');
    video.dispatchEvent(new Event('error'));
    await assert.rejects(failing, /Playback failed/);

    detach();
    assert.equal(Hls.instances[0].destroyed, true);
    await loadSourceAndPlay(fakePlayer, container, second);
    assert.deepEqual(fakePlayer.replaced, [first, second], 'after hls.js is detached the source is replaced again');
  } finally {
    delete globalThis.HTMLElement;
    delete globalThis.window;
  }
}

console.info('Playable source tests passed');
