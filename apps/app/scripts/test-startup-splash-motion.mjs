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
    assert.equal(hasEntranceStyle(first), true, 'entrance frame carries transform style');
    const firstStyles = Array.isArray(first.props.style) ? first.props.style : [first.props.style];
    assert.equal(
      firstStyles.some((item) => item && Object.hasOwn(item, 'opacity')),
      false,
      'native StoryReveal never animates opacity from 0 (prevents RN Fabric invisible screens)',
    );
    assert.equal(first.props.children, childElement, 'child element identity is the one passed in');
    const firstInput = commitChild(first);
    assert.equal(firstInput.props.value, 'reader@example.com');
    emailField.setText('aunt@example.com');

    for (const effect of effects.splice(0)) effect();

    const settled = renderReveal();
    const settledInput = commitChild(settled);
    assert.equal(settled.type, 'AnimatedView', 'settled re-render keeps MotionView');
    assert.equal(settled.type, first.type, 'host type does not change when the entrance settles');
    assert.equal(
      hasEntranceStyle(settled),
      true,
      'settled frame keeps animated style stably bound at value 1 so RN Fabric restoreDefaultValues never reverts it',
    );
    assert.ok(nativeMotionStubs.created.some((value) => value.value === 1), 'settled animated value snaps to resting 1');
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

// 3. RootLayout renders immediately (never null) and hides splash even if useFonts stalls past timeout, and exports ErrorBoundary.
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
      '@expo-google-fonts/cormorant-garamond/500Medium': { CormorantGaramond_500Medium: 'f' },
      '@expo-google-fonts/cormorant-garamond/500Medium_Italic': { CormorantGaramond_500Medium_Italic: 'f' },
      '@expo-google-fonts/cormorant-garamond/600SemiBold': { CormorantGaramond_600SemiBold: 'f' },
      '@expo-google-fonts/lora/400Regular': { Lora_400Regular: 'f' },
      '@expo-google-fonts/lora/500Medium': { Lora_500Medium: 'f' },
      '@expo-google-fonts/lora/500Medium_Italic': { Lora_500Medium_Italic: 'f' },
      '@expo-google-fonts/lora/600SemiBold': { Lora_600SemiBold: 'f' },
      '@expo-google-fonts/lora/700Bold': { Lora_700Bold: 'f' },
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
      '@/data/client-failure-reporting': { installGlobalClientFailureReporting() {}, reportClientFailure() {} },
      '@/components/updates/ota-update-indicator': { OtaUpdateIndicator: () => null },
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
    assert.ok(rootModule.default(), 'renders app shell immediately while fonts load');
    for (const effect of effects.splice(0)) effect();
    assert.equal(hideCalls, 0, 'keeps native splash up until fonts finish or time out');
    assert.equal(typeof scheduledTimer, 'function', 'registers font-load timeout fallback');
    scheduledTimer();
    assert.equal(fontTimedOut, true, 'timeout marks fonts ready');

    const renderedAfterTimeout = rootModule.default();
    assert.ok(renderedAfterTimeout, 'continues rendering app shell once font timeout elapses');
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

// 4. OtaUpdateIndicator formats TestFlight preview labels, resolves banner states, and stays inactive when updates are disabled.
{
  const otaModule = loadTsModule('@/components/updates/ota-update-indicator', {
    stubs: {
      '@/data/client-failure-reporting': { reportClientFailure() {} },
      'expo-updates': { isEnabled: false },
      'react-native': { ...DEFAULT_STUBS['react-native'], Platform: { OS: 'ios', select: (spec) => spec.ios ?? spec.default } },
      '../../../assets/images/icon.png': 1,
      'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) },
      '@/data/hosted-preview': { isHostedPreviewEnabled: () => true },
    },
  });

  assert.equal(otaModule.OtaUpdateIndicator(), null, 'returns null when expo-updates is disabled');
  assert.equal(
    otaModule.formatPreviewBuildLabel({ channel: 'testflight', updateId: '01a25241-a1ed-72b0-abd0-4bca6671f7eb', isEmbeddedLaunch: false }),
    'TestFlight · OTA 671f7eb',
    'formats TestFlight OTA short id from trailing UUIDv7 tail',
  );
  assert.equal(
    otaModule.formatPreviewBuildLabel({ channel: 'testflight', updateId: '4573735d-d5f0', isEmbeddedLaunch: true }),
    'TestFlight · Built-in',
    'marks embedded launches clearly',
  );
  assert.deepEqual(
    otaModule.resolveOtaBannerState({
      isChecking: false,
      isDownloading: true,
      isUpdatePending: false,
      isRestarting: false,
      downloadProgress: 0.64,
      manualCheckActive: false,
      reloadQueued: false,
      reloadFailed: false,
      manualFeedback: null,
    }),
    {
      tone: 'info',
      message: 'Downloading update… 64%',
      showSpinner: true,
      showReloadButton: false,
    },
    'shows download percentage while fetching OTA',
  );
  assert.deepEqual(
    otaModule.resolveOtaBannerState({
      isChecking: false,
      isDownloading: false,
      isUpdatePending: true,
      isRestarting: false,
      manualCheckActive: false,
      reloadQueued: true,
      reloadFailed: false,
      manualFeedback: null,
    }),
    {
      tone: 'ready',
      message: 'Update ready — reloading…',
      showSpinner: true,
      showReloadButton: false,
    },
    'shows reloading state when OTA is pending',
  );
  assert.deepEqual(
    otaModule.resolveOtaBannerState({
      isChecking: false,
      isDownloading: false,
      isUpdatePending: true,
      isRestarting: false,
      manualCheckActive: false,
      reloadQueued: true,
      reloadFailed: true,
      manualFeedback: null,
    }),
    {
      tone: 'ready',
      message: 'Update ready to apply',
      showSpinner: false,
      showReloadButton: true,
    },
    'falls back to manual Reload Now button if auto-reload fails',
  );
}

// 5. GardenArtwork gives Svg explicit bounded container layout instead of passing style onto Svg with width/height=100%.
{
  const gardenModule = loadTsModule('@/components/garden/garden-artwork');

  const sized = gardenModule.GardenArtwork({ variant: 'storybook', style: { width: 196, height: 112 } });
  assert.equal(sized.type, 'View', 'outer container is View so react-native-svg cannot clobber caller dimensions');
  assert.deepEqual(sized.props.style, { width: 196, height: 112 });
  assert.equal(sized.props.children.type, 'Svg');
  assert.equal(sized.props.children.props.width, '100%');
  assert.equal(sized.props.children.props.height, '100%');
  assert.equal(sized.props.children.props.viewBox, '0 0 220 124');
  assert.equal(Object.hasOwn(sized.props.children.props, 'style'), false, 'Svg must not receive caller style');

  const unsized = gardenModule.GardenArtwork({ variant: 'icon-chevron' });
  assert.equal(unsized.type, 'View');
  assert.deepEqual(unsized.props.style, [{ width: '100%', height: '100%' }, undefined]);

  const absStyle = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 };
  const absolute = gardenModule.GardenArtwork({ variant: 'book-cover', style: absStyle });
  assert.equal(absolute.type, 'View');
  assert.deepEqual(absolute.props.style, absStyle);
}

// 6. PreviewAccountAccess uses native iOS Liquid Glass Stack.Toolbar Back button on Log In / Create Account instead of bottom text link.
{
  const slots = [];
  let cursor = 0;
  const reactStub = {
    ...DEFAULT_STUBS.react,
    useState(initial) {
      const idx = cursor++;
      if (!(idx in slots)) {
        slots[idx] = typeof initial === 'function' ? initial() : initial;
      }
      return [
        slots[idx],
        (next) => {
          slots[idx] = typeof next === 'function' ? next(slots[idx]) : next;
        },
      ];
    },
  };
  const ToolbarButton = 'StackToolbarButton';
  const Toolbar = Object.assign('StackToolbar', { Button: ToolbarButton });
  const StackStub = {
    Screen: 'StackScreen',
    Header: 'StackHeader',
    Title: 'StackTitle',
    Toolbar,
  };
  const sentRequests = [];
  const { PreviewAccountAccess } = loadTsModule('@/components/auth/preview-account-access', {
    stubs: {
      react: reactStub,
      'react-native': { ...DEFAULT_STUBS['react-native'], Platform: { OS: 'ios', select: (spec) => spec.ios ?? spec.default } },
      '../../../assets/images/icon.png': 1,
      'expo-router': { ...DEFAULT_STUBS['expo-router'], Stack: StackStub },
      '@/auth/auth-provider': {
        useAuth: () => ({
          provider: 'supabase',
          status: 'signed-out',
          session: null,
          requestMagicLink: async (...args) => { sentRequests.push(args); },
        }),
      },
      '@/components/garden/garden-artwork': { GardenArtwork: 'GardenArtwork' },
      '@/components/player/player-buttons': { PlayerButton: 'PlayerButton' },
    },
  });

  const walk = (node, list = []) => {
    if (Array.isArray(node)) {
      node.forEach((child) => walk(child, list));
    } else if (node && typeof node === 'object') {
      list.push(node);
      walk(node.props?.children, list);
    }
    return list;
  };
  const render = () => {
    cursor = 0;
    return walk(PreviewAccountAccess());
  };

  // Welcome mode renders no Stack.Header or Stack.Toolbar.
  const welcomeNodes = render();
  const { expo } = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8'));
  assert.equal(expo.name, 'Storytime');
  assert.equal(welcomeNodes.find((n) => n.props?.accessibilityRole === 'header')?.props.children, expo.name);
  assert.equal(welcomeNodes.some((n) => n.type === 'StackHeader'), false, 'welcome mode omits StackHeader');
  assert.equal(welcomeNodes.some((n) => n.type === Toolbar), false, 'welcome mode omits StackToolbar');

  // Switch to Log In mode: native iOS glass Back button appears in left Stack.Toolbar, bottom Back PlayerButton removed.
  welcomeNodes.find((n) => n.type === 'PlayerButton' && n.props?.label === 'Log In').props.onPress();
  const loginNodes = render();
  const stackHeader = loginNodes.find((n) => n.type === 'StackHeader');
  assert.ok(stackHeader, 'login mode mounts Stack.Header');
  assert.equal(stackHeader.props.transparent, true);
  const stackTitle = loginNodes.find((n) => n.type === 'StackTitle');
  assert.ok(stackTitle, 'login mode mounts Stack.Title');
  assert.equal(stackTitle.props.children, '');
  const stackToolbar = loginNodes.find((n) => n.type === Toolbar);
  assert.ok(stackToolbar, 'login mode mounts Stack.Toolbar');
  assert.equal(stackToolbar.props.placement, 'left');
  const backToolbarBtn = loginNodes.find((n) => n.type === ToolbarButton);
  assert.ok(backToolbarBtn, 'left Stack.Toolbar contains Stack.Toolbar.Button');
  assert.equal(backToolbarBtn.props.icon, 'chevron.left');
  assert.equal(backToolbarBtn.props.accessibilityLabel, 'Back');
  assert.equal(
    loginNodes.some((n) => n.type === 'PlayerButton' && n.props?.label === 'Back'),
    false,
    'bottom text Back PlayerButton must not render',
  );

  // Tapping Stack.Toolbar.Button returns cleanly to Welcome mode and unmounts Stack.Header / Stack.Toolbar.
  backToolbarBtn.props.onPress();
  const afterBackNodes = render();
  assert.equal(afterBackNodes.some((n) => n.type === 'StackHeader'), false, 'after Back, StackHeader unmounts');
  assert.equal(afterBackNodes.some((n) => n.type === Toolbar), false, 'after Back, StackToolbar unmounts');
  afterBackNodes.find(n => n.props?.label === 'Create an Account').props.onPress();
  render().find(n => n.props?.testID === 'preview-sign-in-email').props.onChangeText('reader@example.com');
  const create = render();
  create.find(n => n.props?.testID === 'preview-sign-in-email').props.onSubmitEditing();
  create.find(n => n.props?.label === 'Send sign-in link').props.onPress();
  await Promise.resolve();
  assert.deepEqual(sentRequests, [['reader@example.com', true]], 'Return and tap in the same frame request one email');
  const library = await readFile(new URL('../src/components/bookshelf/library-screen.tsx', import.meta.url), 'utf8');
  assert.match(library, /<ScrollView\s+keyboardShouldPersistTaps="handled"/);
}

console.log('Startup splash, motion, and OTA indicator tests passed.');
