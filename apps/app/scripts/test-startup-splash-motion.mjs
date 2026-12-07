import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_STUBS, loadTsModule } from './ts-test-loader.mjs';

// 1. Native AnimatedSplashOverlay must never mount a Reanimated/expo-image full-screen overlay.
const animatedIconSource = await readFile(new URL('../src/components/animated-icon.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(animatedIconSource, /(?:from|require\()\s*['"](?:react-native-reanimated|react-native-worklets|expo-image)['"]/, 'native splash overlay stays free of Reanimated/worklets/expo-image imports');
const animatedIconModule = loadTsModule('@/components/animated-icon');
assert.equal(animatedIconModule.AnimatedSplashOverlay(), null, 'native AnimatedSplashOverlay returns null');

// 2. StoryReveal must settle on interrupted or stalled native-driver animations, and stay on MotionView.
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
      // Slot 0 is the reduce-motion preference. These cases allow motion.
      if (idx === 0) return [false, () => {}];
      if (idx === 1) {
        return [settledState, (next) => { settledState = typeof next === 'function' ? next(settledState) : next; }];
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

function hasEntranceStyle(element) {
  const styles = Array.isArray(element?.props?.style) ? element.props.style : [element?.props?.style];
  return styles.some((item) => item && (Object.hasOwn(item, 'opacity') || Object.hasOwn(item, 'transform')));
}

function nativeMotionStubs(reduceMotionEnabled) {
  return {
    Platform: { OS: 'ios', select: (spec) => spec.ios ?? spec.default },
    AccessibilityInfo: {
      isReduceMotionEnabled: () => Promise.resolve(reduceMotionEnabled),
      addEventListener: () => ({ remove() {} }),
    },
    Animated: {
      Value: class FakeAnimatedValue {
        constructor(initial) {
          this.value = initial;
          nativeMotionStubs.created.push(this);
        }
        setValue(next) {
          this.value = next;
        }
        interpolate() {
          return 0;
        }
      },
      View: 'AnimatedView',
      timing: () => ({
        start(cb) {
          cb?.({ finished: false });
        },
        stop() {},
      }),
      spring: () => ({ start() {}, stop() {} }),
    },
    Easing: { out: (fn) => fn, cubic: (t) => t },
  };
}
nativeMotionStubs.created = [];

// Settling re-renders StoryReveal without remounting its child, so typed input state survives.
{
  const owners = new Map();
  let owner = 'reveal';
  let cursor = 0;
  const effects = [];
  let hostType = null;
  let childMounts = 0;
  let emailField = null;
  const childElement = { type: EmailField, props: { testID: 'account-email' } };

  function EmailField() {
    const [text, setText] = useState(() => {
      childMounts += 1;
      return 'reader@example.com';
    });
    emailField = { text, setText };
    return { type: 'TextInput', props: { value: text, testID: 'account-email' } };
  }

  function useState(initial) {
    let slots = owners.get(owner);
    if (!slots) {
      slots = [];
      owners.set(owner, slots);
    }
    if (cursor === slots.length) {
      let value = typeof initial === 'function' ? initial() : initial;
      if (owner === 'reveal' && cursor === 0) value = false;
      slots.push(value);
    }
    const index = cursor;
    cursor += 1;
    return [slots[index], (next) => {
      slots[index] = typeof next === 'function' ? next(slots[index]) : next;
    }];
  }

  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  globalThis.setTimeout = () => 7;
  globalThis.clearTimeout = () => {};

  try {
    nativeMotionStubs.created = [];
    const motion = loadTsModule('@/components/ui/motion', {
      stubs: {
        react: {
          ...DEFAULT_STUBS.react,
          useEffect: (fn) => effects.push(fn),
          useState,
        },
        'react-native': {
          ...DEFAULT_STUBS['react-native'],
          ...nativeMotionStubs(false),
        },
      },
    });

    const renderReveal = () => {
      owner = 'reveal';
      cursor = 0;
      return motion.StoryReveal({ children: childElement, delay: 0, duration: 320 });
    };
    const commitChild = (element) => {
      if (hostType !== element.type) {
        if (hostType !== null) owners.delete('child');
        hostType = element.type;
      }
      owner = 'child';
      cursor = 0;
      return element.props.children.type(element.props.children.props);
    };

    const first = renderReveal();
    assert.equal(first.type, 'AnimatedView', 'entrance renders MotionView');
    assert.equal(hasEntranceStyle(first), true, 'entrance frame carries animated styles');
    assert.equal(first.props.children, childElement, 'child element identity is the one passed in');
    const firstInput = commitChild(first);
    assert.equal(firstInput.props.value, 'reader@example.com');
    emailField.setText('aunt@example.com');

    for (const effect of effects.splice(0)) effect();

    const settled = renderReveal();
    const settledInput = commitChild(settled);
    assert.equal(settled.type, 'AnimatedView', 'settled re-render keeps MotionView');
    assert.equal(settled.type, first.type, 'host type does not change when the entrance settles');
    assert.equal(hasEntranceStyle(settled), false, 'settled frame drops animated styles');
    assert.equal(settled.props.children, childElement, 'settled re-render keeps the same child element');
    assert.equal(childMounts, 1, 'settled re-render does not remount the child');
    assert.equal(settledInput.props.value, 'aunt@example.com', 'child input state survives the settled re-render');
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
}

// Reduce Motion already on: the first frame is the resting pose, still on MotionView.
{
  nativeMotionStubs.created = [];
  const motion = loadTsModule('@/components/ui/motion', {
    stubs: {
      react: DEFAULT_STUBS.react,
      'react-native': {
        ...DEFAULT_STUBS['react-native'],
        ...nativeMotionStubs(true),
      },
    },
  });
  await Promise.resolve();
  const element = motion.StoryReveal({ children: 'Welcome', delay: 70, duration: 320 });
  assert.equal(element.type, 'AnimatedView', 'reduced motion still uses MotionView');
  assert.equal(hasEntranceStyle(element), false, 'reduced motion does not paint the from-frame');
  assert.ok(nativeMotionStubs.created.some((value) => value.value === 1), 'reduced motion starts at the final animated value');
}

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
    const hidesBeforeBoundary = hideCalls;
    const boundaryTree = rootModule.ErrorBoundary({ error: new Error('boom'), retry: () => {} });
    assert.ok(boundaryTree, 'ErrorBoundary renders fallback UI');
    for (const effect of effects.splice(0)) effect();
    assert.equal(hideCalls, hidesBeforeBoundary + 1, 'root ErrorBoundary calls SplashScreen.hideAsync');
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
}

console.log('Startup splash and motion safety tests passed.');
