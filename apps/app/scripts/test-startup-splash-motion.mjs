import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_STUBS, loadTsModule } from './ts-test-loader.mjs';

// 1. Native AnimatedSplashOverlay must never mount a Reanimated/expo-image full-screen overlay.
const animatedIconSource = await readFile(new URL('../src/components/animated-icon.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(animatedIconSource, /(?:from|require\()\s*['"](?:react-native-reanimated|react-native-worklets|expo-image)['"]/, 'native splash overlay stays free of Reanimated/worklets/expo-image imports');
const animatedIconModule = loadTsModule('@/components/animated-icon');
assert.equal(animatedIconModule.AnimatedSplashOverlay(), null, 'native AnimatedSplashOverlay returns null');

// 2. StoryReveal must always settle to a visible View on interrupted or stalled native-driver animations.
function runStoryRevealCase(mode) {
  let setValueCalls = [];
  let settledState = false;
  let stateIndex = 0;
  let startedCallback = null;
  let stopped = false;
  let scheduledTimer = null;
  let clearedTimer = false;
  const effects = [];

  class FakeAnimatedValue {
    constructor(initial) {
      this.value = initial;
    }
    setValue(next) {
      this.value = next;
      setValueCalls.push(next);
    }
    interpolate() {
      return 0;
    }
  }

  const fakeReactNative = {
    ...DEFAULT_STUBS['react-native'],
    Platform: { OS: 'ios', select: (spec) => spec.ios ?? spec.default },
    AccessibilityInfo: {
      isReduceMotionEnabled: () => Promise.resolve(false),
      addEventListener: () => ({ remove() {} }),
    },
    Animated: {
      Value: FakeAnimatedValue,
      View: 'AnimatedView',
      timing: (_value, _config) => ({
        start(cb) {
          startedCallback = cb ?? null;
          if (mode === 'interrupted') cb?.({ finished: false });
        },
        stop() {
          stopped = true;
        },
      }),
      spring: () => ({ start() {}, stop() {} }),
    },
    Easing: { out: (fn) => fn, cubic: (t) => t },
  };

  const fakeReact = {
    ...DEFAULT_STUBS.react,
    useEffect: (fn) => effects.push(fn),
    useState: (initial) => {
      const idx = stateIndex++;
      const value = typeof initial === 'function' ? initial() : initial;
      if (idx === 1) {
        return [settledState, (next) => { settledState = next; }];
      }
      return [value, () => {}];
    },
  };

  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  globalThis.setTimeout = (fn) => {
    scheduledTimer = fn;
    return 42;
  };
  globalThis.clearTimeout = (id) => {
    if (id === 42) clearedTimer = true;
  };

  try {
    const motion = loadTsModule('@/components/ui/motion', {
      stubs: {
        react: fakeReact,
        'react-native': fakeReactNative,
      },
    });
    const element = motion.StoryReveal({ children: 'Welcome', delay: 70, duration: 320 });
    assert.equal(element.type, 'AnimatedView', 'initial render animates when motion is active');
    const cleanups = effects.map((effect) => effect()).filter((cleanup) => typeof cleanup === 'function');

    if (mode === 'stalled') {
      assert.ok(startedCallback, 'animation.start receives completion callback');
      assert.equal(settledState, false, 'not settled before fallback fires');
      assert.equal(typeof scheduledTimer, 'function', 'schedules fallback timer');
      scheduledTimer();
    }

    assert.equal(settledState, true, `${mode}: StoryReveal settles to visible View`);
    assert.deepEqual(setValueCalls, [1], `${mode}: snaps Animated.Value to 1`);

    cleanups.forEach((cleanup) => cleanup());
    assert.equal(clearedTimer, true, `${mode}: clears fallback timer on cleanup`);
    assert.equal(stopped, true, `${mode}: stops animation on cleanup`);
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
}

runStoryRevealCase('interrupted');
runStoryRevealCase('stalled');

// 3. RootLayout renders and hides splash even if useFonts stalls past timeout, and exports ErrorBoundary.
{
  let fontTimedOut = false;
  let hideCalls = 0;
  let scheduledTimer = null;
  const effects = [];

  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  globalThis.setTimeout = (fn) => {
    scheduledTimer = fn;
    return 99;
  };
  globalThis.clearTimeout = () => {};

  try {
    const stubs = {
      '@expo-google-fonts/cormorant-garamond': { CormorantGaramond_500Medium: 'f', CormorantGaramond_500Medium_Italic: 'f', CormorantGaramond_600SemiBold: 'f' },
      '@expo-google-fonts/lora': { Lora_400Regular: 'f', Lora_500Medium: 'f', Lora_500Medium_Italic: 'f', Lora_600SemiBold: 'f', Lora_700Bold: 'f' },
      'expo-font': { useFonts: () => [false, null] },
      'expo-router': { ...DEFAULT_STUBS['expo-router'], usePathname: () => '/' },
      'expo-splash-screen': {
        preventAutoHideAsync: () => Promise.resolve(true),
        hideAsync: () => {
          hideCalls += 1;
          return Promise.resolve();
        },
      },
      react: {
        ...DEFAULT_STUBS.react,
        useEffect: (effect) => effects.push(effect),
        useState: (initial) => [fontTimedOut || initial, (next) => { fontTimedOut = Boolean(next); }],
      },
      'react-native': { ...DEFAULT_STUBS['react-native'], Platform: { OS: 'ios' } },
      '@/components/player/player-back': { playerBackLabel() {}, resolvePlayerBack() {} },
      '@/components/player/player-back-prevention': { releasePlayerBackPrevention() {}, setPlayerBackPreventionReleaser() {} },
      '@/auth/auth-provider': { useAuth() {}, AuthProvider: 'AuthProvider' },
      '@/auth/auth-redirect': { isAuthCallbackPath: () => false },
      '@/auth/story-viewer': { resolveStoryViewer() {} },
      '@/data': { hydrateLocalStories() {}, useLocalStories() {} },
      '@/auth/web-invitation-capture': { getWebInvitationCaptureSnapshot: () => ({ sequence: 0 }), subscribeToWebInvitationCapture() {} },
      '@/auth/pending-invitation': { cleanupPendingInvitationAtAppStart: () => Promise.resolve() },
      '@/auth/pending-invitation-storage': { getPendingInvitationStorage: () => ({}) },
      '@/components/readers/readers-helpers': { isReadersFeatureEnabled: () => true },
    };

    const rootModule = loadTsModule('@/app/_layout', { stubs });
    assert.equal(rootModule.default(), null, 'waits while fonts are loading before timeout');
    for (const effect of effects.splice(0)) effect();
    assert.equal(typeof scheduledTimer, 'function', 'registers font-load timeout fallback');
    scheduledTimer();
    assert.equal(fontTimedOut, true, 'timeout marks fonts ready');

    const renderedAfterTimeout = rootModule.default();
    assert.ok(renderedAfterTimeout, 'renders app shell once font timeout elapses');
    for (const effect of effects.splice(0)) effect();
    assert.equal(hideCalls, 1, 'hides native splash once font timeout elapses');

    assert.equal(typeof rootModule.ErrorBoundary, 'function', 'exports root ErrorBoundary');
    const boundaryTree = rootModule.ErrorBoundary({ error: new Error('boom'), retry: () => {} });
    assert.ok(boundaryTree, 'ErrorBoundary renders fallback UI');
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
}

console.log('Startup splash and motion safety tests passed.');
