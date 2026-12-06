import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import Module from 'node:module';

const directory = await mkdtemp(join(tmpdir(), 'pending-invitation-'));
try {
  const source = await readFile(new URL('../src/auth/pending-invitation.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'pending-invitation.mjs');
  await writeFile(modulePath, outputText);
  const {
    cleanupPendingInvitationAtAppStart,
    clearPendingInvitationOnSignOut,
    getPendingInvitationEpoch,
    cleanCallbackUrl,
    clearPendingInvitation,
    declineFailureMapsToExpiredInvitation,
    loadPendingInvitation,
    parseInvitationFragment,
    savePendingInvitation,
    sendSignInLink,
    shouldClearPendingInvitation,
    switchAccount,
  } = await import(pathToFileURL(modulePath));

  const token = 'Abcdefghijklmnopqrstuvwxyz_1234567890-';
  assert.equal(parseInvitationFragment(`#token=${token}`), token, 'parses a leading-hash fragment');
  assert.equal(parseInvitationFragment(`token=${token}&source=email`), token, 'parses a hash without the leading # and ignores other params');
  assert.equal(parseInvitationFragment('source=email'), undefined, 'requires a token fragment parameter');
  assert.equal(parseInvitationFragment(undefined), undefined, 'accepts a missing fragment');
  assert.equal(parseInvitationFragment(`?invitation=${token}`), undefined, 'does not parse a query-string invitation value');
  assert.equal(parseInvitationFragment(`?token=${token}`), undefined, 'does not parse a query-string token');
  assert.equal(parseInvitationFragment(`#token=${'a'.repeat(19)}`), undefined, 'rejects short tokens');
  assert.equal(parseInvitationFragment(`#token=${'a'.repeat(201)}`), undefined, 'rejects long tokens');
  assert.equal(parseInvitationFragment('#token=abcdefghijklmnopqr!'), undefined, 'rejects characters outside base64url');

  assert.equal(
    cleanCallbackUrl('https://app.example.com/auth/callback?code=fake-code&token_hash=fake-hash&type=invite&invitation=fake-invitation&token=fake-token&source=email&next=%2Fbookshelf#token=fake-token'),
    '/auth/callback?source=email&next=%2Fbookshelf',
    'cleans credentials, token query params, and fragments while keeping unrelated query parameters',
  );
  assert.equal(cleanCallbackUrl('/auth/callback#token=fake-token'), '/auth/callback', 'cleans callback fragment-only URLs');
  assert.equal(declineFailureMapsToExpiredInvitation('INVITATION_UNAVAILABLE', ''), true, 'maps unavailable invitation codes to expiry');
  assert.equal(declineFailureMapsToExpiredInvitation(undefined, 'This invitation link has expired.'), true, 'maps an expired-link message to expiry');
  assert.equal(declineFailureMapsToExpiredInvitation(undefined, 'The invitation could not be declined.'), false, 'leaves unrelated decline errors generic');
  assert.equal(shouldClearPendingInvitation('EMAIL_MISMATCH'), true, 'clears the stored token after a wrong-email result (sendSignInLink re-saves it)');
  assert.equal(shouldClearPendingInvitation('accepted'), true, 'clears after successful acceptance');
  assert.equal(shouldClearPendingInvitation('declined'), true, 'clears after successful decline');
  assert.equal(shouldClearPendingInvitation('INVITATION_UNAVAILABLE'), true, 'clears after an unavailable invitation result');
  assert.equal(shouldClearPendingInvitation('NETWORK_ERROR'), false, 'keeps the token after unrelated failures');

  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };

  await savePendingInvitation(token, storage, 1_000);
  assert.equal(await loadPendingInvitation(storage, 1_001), token, 'loads a saved pending invitation');
  assert.deepEqual(JSON.parse(values.values().next().value), {
    token,
    expiresAt: 1_000 + 60 * 60 * 1000,
  });

  assert.equal(await loadPendingInvitation(storage, 1_000 + 60 * 60 * 1000 + 1), undefined, 'ignores an invitation past its one-hour TTL');
  assert.equal(values.size, 0, 'deletes an expired invitation');

  values.set('family-story.pending-invitation', '{not-json');
  assert.equal(await loadPendingInvitation(storage, 1_000), undefined, 'ignores malformed JSON');
  assert.equal(values.size, 0, 'deletes malformed JSON');

  await savePendingInvitation(token, storage, 1_000);
  await clearPendingInvitation(storage);
  assert.equal(values.size, 0, 'clear removes the saved invitation');

  const key = 'family-story.pending-invitation';
  const ttl = 3600000;
  for (const delta of [ttl + 1, ttl * 100]) {
    values.set(key, JSON.stringify({ token, expiresAt: 1000 + delta }));
    assert.equal(await loadPendingInvitation(storage, 1000), undefined);
    assert.equal(values.size, 0);
  }
  values.set(key, JSON.stringify({ token, expiresAt: 1000 + ttl }));
  assert.equal(await loadPendingInvitation(storage, 1000), token);
  values.set(key, JSON.stringify({ token, expiresAt: 1001 + ttl }));
  await cleanupPendingInvitationAtAppStart(storage, true, 1000);
  assert.equal(values.size, 0);
  values.set(key, JSON.stringify({ token, expiresAt: 1000 + ttl + 1 }));
  await cleanupPendingInvitationAtAppStart(storage, true, 1000);
  assert.equal(values.size, 0, 'app-start cleanup removes entries outside the one-hour cap');
  values.set(key, JSON.stringify({ token, expiresAt: 1000 + ttl }));
  await cleanupPendingInvitationAtAppStart(storage, true, 1000);
  assert.equal(await loadPendingInvitation(storage, 1000), token, 'app-start cleanup keeps a fresh invite when Readers is on');
  values.set(key, '{not-json');
  await cleanupPendingInvitationAtAppStart(storage, true, 1000);
  assert.equal(values.size, 0, 'app-start cleanup removes an unparseable entry');
  values.set(key, JSON.stringify({ token, expiresAt: 1000 + ttl }));
  await cleanupPendingInvitationAtAppStart(storage, false, 1000);
  assert.equal(values.size, 0, 'app-start cleanup removes a fresh invite when Readers is off');
  values.set(key, JSON.stringify({ token, expiresAt: 1000 + ttl }));
  await cleanupPendingInvitationAtAppStart(storage, false, 1000, true);
  assert.equal(await loadPendingInvitation(storage, 1000), token, 'app-start cleanup leaves an invite for the auth callback when Readers is off');
  await clearPendingInvitation(storage);
  assert.equal(values.size, 0, 'the callback can clear its invite after showing the unavailable state');
  values.set(key, JSON.stringify({ token, expiresAt: 1000 + ttl + 1 }));
  await cleanupPendingInvitationAtAppStart(storage, true, 1000, true);
  assert.equal(values.size, 0, 'Readers-on startup still removes stale invites on the auth callback route');

  const rootSource = await readFile(new URL('../src/app/_layout.tsx', import.meta.url), 'utf8');
  const authRedirectSource = await readFile(new URL('../src/auth/auth-redirect.ts', import.meta.url), 'utf8');
  const authRedirectModule = new Module('auth-redirect-test');
  authRedirectModule._compile(ts.transpileModule(authRedirectSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, 'auth-redirect-test');
  const readersHelpersSource = await readFile(new URL('../src/components/readers/readers-helpers.ts', import.meta.url), 'utf8');
  const readersHelpersModule = new Module('readers-helpers-test');
  readersHelpersModule._compile(ts.transpileModule(readersHelpersSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, 'readers-helpers-test');
  const rootOutput = ts.transpileModule(rootSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const startupLog = [];
  const originalConsole = Object.fromEntries(['log', 'info', 'warn', 'error'].map((method) => [method, console[method]]));
  for (const method of Object.keys(originalConsole)) console[method] = (...args) => startupLog.push(args);

  async function runRootStartup({ platform, flag, storedValue, pathname, browserPathname }) {
    const startupValues = new Map([[key, storedValue]]);
    let reads = 0;
    let removals = 0;
    const startupStorage = {
      getItem(storageKey) { reads += 1; return startupValues.get(storageKey) ?? null; },
      setItem(storageKey, value) { startupValues.set(storageKey, value); },
      removeItem(storageKey) { removals += 1; startupValues.delete(storageKey); },
    };
    const effects = [];
    const cleanupCalls = [];
    const stubs = {
      '@expo-google-fonts/cormorant-garamond': { CormorantGaramond_500Medium: 'font', CormorantGaramond_500Medium_Italic: 'font', CormorantGaramond_600SemiBold: 'font' },
      '@expo-google-fonts/lora': { Lora_400Regular: 'font', Lora_500Medium: 'font', Lora_500Medium_Italic: 'font', Lora_600SemiBold: 'font', Lora_700Bold: 'font' },
      'expo-font': { useFonts: () => [true, null] },
      'expo-router': { DefaultTheme: {}, router: { replace() {} }, Stack: { Screen: 'Screen' }, ThemeProvider: 'ThemeProvider', usePathname: () => pathname },
      'expo-splash-screen': { preventAutoHideAsync() {}, hideAsync() {} },
      react: { useCallback: (callback) => callback, useEffect: (effect) => effects.push(effect), useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot() },
      'react-native': { BackHandler: {}, Platform: { OS: platform }, Pressable: 'Pressable', StyleSheet: { create: (styles) => styles }, Text: 'Text' },
      'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
      '@/components/animated-icon': { AnimatedSplashOverlay: 'AnimatedSplashOverlay' },
      '@/components/navigation/header-back-button': { HeaderBackButton: 'HeaderBackButton' },
      '@/components/player/player-back': { playerBackLabel() {}, resolvePlayerBack() {} },
      '@/components/player/player-back-prevention': { releasePlayerBackPrevention() {}, setPlayerBackPreventionReleaser() {} },
      '@/auth/auth-provider': { useAuth() {}, AuthProvider: 'AuthProvider' },
      '@/auth/auth-redirect': { isAuthCallbackPath: authRedirectModule.exports.isAuthCallbackPath },
      '@/auth/story-viewer': { resolveStoryViewer() {} },
      '@/constants/theme': { FontFamily: {}, Palette: {} },
      '@/data': { hydrateLocalStories() {}, useLocalStories() {} },
      '@/auth/web-invitation-capture': { getWebInvitationCaptureSnapshot: () => ({ sequence: 0 }), subscribeToWebInvitationCapture() {} },
      '@/auth/pending-invitation': {
        cleanupPendingInvitationAtAppStart: (...args) => {
          const cleanup = cleanupPendingInvitationAtAppStart(...args);
          cleanupCalls.push(cleanup);
          return cleanup;
        },
      },
      '@/auth/pending-invitation-storage': { getPendingInvitationStorage: () => startupStorage },
      '@/components/readers/readers-helpers': { isReadersFeatureEnabled: readersHelpersModule.exports.isReadersFeatureEnabled },
    };
    const originalLoad = Module._load;
    const hadFlag = Object.hasOwn(process.env, 'EXPO_PUBLIC_READERS');
    const previousFlag = process.env.EXPO_PUBLIC_READERS;
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    process.env.EXPO_PUBLIC_READERS = flag;
    if (platform === 'web') globalThis.window = { location: { href: `https://app.example.com${browserPathname ?? pathname}`, pathname: browserPathname ?? pathname } };
    else delete globalThis.window;
    Module._load = function (request, parent, isMain) {
      if (Object.hasOwn(stubs, request)) return stubs[request];
      return originalLoad.call(this, request, parent, isMain);
    };
    try {
      const rootModule = new Module(`root-layout-${platform}-${flag}-${pathname}`);
      rootModule._compile(rootOutput, rootModule.id);
      const rendered = rootModule.exports.default();
      for (const effect of effects) effect();
      await Promise.all(cleanupCalls);
      assert.ok(rendered, 'root layout renders without awaiting startup cleanup');
      assert.equal(cleanupCalls.length, 1, 'root layout invokes startup cleanup exactly once');
      return { values: startupValues, reads, removals, storage: startupStorage };
    } finally {
      Module._load = originalLoad;
      if (hadFlag) process.env.EXPO_PUBLIC_READERS = previousFlag;
      else delete process.env.EXPO_PUBLIC_READERS;
      if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
      else delete globalThis.window;
    }
  }

  try {
    const expiredAtRoot = await runRootStartup({
      platform: 'web', flag: 'on', pathname: '/',
      storedValue: JSON.stringify({ token, expiresAt: Date.now() - 1 }),
    });
    assert.equal(expiredAtRoot.values.has(key), false, 'root startup on plain / clears an expired invite');
    assert.equal(expiredAtRoot.removals, 1);
    for (const platform of ['ios', 'android']) {
      const nativeExpiredAtRoot = await runRootStartup({
        platform, flag: 'on', pathname: '/',
        storedValue: JSON.stringify({ token, expiresAt: Date.now() - 1 }),
      });
      assert.equal(nativeExpiredAtRoot.values.has(key), false, `${platform} root mount clears an expired stored invite`);
      assert.equal(nativeExpiredAtRoot.removals, 1);
    }
    const invalidAtNativeRoot = await runRootStartup({
      platform: 'android', flag: 'on', pathname: '/', storedValue: '{invalid json',
    });
    assert.equal(invalidAtNativeRoot.values.has(key), false, 'native root startup clears an invalid stored invite');
    assert.equal(invalidAtNativeRoot.removals, 1);
    const freshAtRoot = await runRootStartup({
      platform: 'web', flag: 'on', pathname: '/',
      storedValue: JSON.stringify({ token, expiresAt: Date.now() + 60_000 }),
    });
    assert.equal(freshAtRoot.values.has(key), true, 'root startup keeps a fresh invite when Readers is on');
    assert.equal(freshAtRoot.reads, 1, 'root cleanup runs even on the plain / route');
    const nativeFlagOff = await runRootStartup({
      platform: 'ios', flag: 'off', pathname: '/',
      storedValue: JSON.stringify({ token, expiresAt: Date.now() + 60_000 }),
    });
    assert.equal(nativeFlagOff.values.has(key), false, 'native root startup clears any invite when Readers is off');
    assert.equal(nativeFlagOff.removals, 1);
    const nativeCallbackFlagOff = await runRootStartup({
      platform: 'ios', flag: 'off', pathname: '/auth/callback',
      storedValue: JSON.stringify({ token, expiresAt: Date.now() + 60_000 }),
    });
    assert.equal(nativeCallbackFlagOff.values.has(key), true, 'native callback startup preserves the invite for the callback route');
    assert.equal(nativeCallbackFlagOff.removals, 0);
    assert.equal(await loadPendingInvitation(nativeCallbackFlagOff.storage), token, 'native callback can read the preserved invite');
    await clearPendingInvitation(nativeCallbackFlagOff.storage);
    assert.equal(nativeCallbackFlagOff.values.has(key), false, 'native callback clears the invite after showing unavailable');
    const nativeCallbackTrailingSlashFlagOff = await runRootStartup({
      platform: 'ios', flag: 'off', pathname: '/auth/callback/',
      storedValue: JSON.stringify({ token, expiresAt: Date.now() + 60_000 }),
    });
    assert.equal(nativeCallbackTrailingSlashFlagOff.values.has(key), true,
      'native callback startup preserves the invite when the active route has a trailing slash');
    assert.equal(nativeCallbackTrailingSlashFlagOff.removals, 0);
    const webCallbackFlagOff = await runRootStartup({
      platform: 'web', flag: 'off', pathname: '/', browserPathname: '/auth/callback',
      storedValue: JSON.stringify({ token, expiresAt: Date.now() + 60_000 }),
    });
    assert.equal(webCallbackFlagOff.values.has(key), true, 'web callback URL preserves the invite before the router pathname catches up');
    assert.equal(webCallbackFlagOff.removals, 0);
    assert.equal(startupLog.some((args) => args.map(String).join(' ').includes(token)), false, 'startup never logs an invitation token');
  } finally {
    for (const [method, original] of Object.entries(originalConsole)) console[method] = original;
  }

  let finishWrite, writeStarted;
  const started = new Promise((resolve) => { writeStarted = resolve; });
  const delayed = { ...storage, setItem: async (key, value) => {
    writeStarted();
    await new Promise((resolve) => { finishWrite = resolve; });
    values.set(key, value);
  } };
  const epoch = getPendingInvitationEpoch();
  const save = savePendingInvitation(token, delayed, 1000, epoch);
  await started;
  const signOut = clearPendingInvitationOnSignOut(delayed);
  finishWrite();
  await Promise.all([save, signOut]);
  assert.equal(values.size, 0, 'sign-out waits for in-flight writes');
  await savePendingInvitation(token, storage, 1000, epoch);
  assert.equal(values.size, 0, 'stale epoch cannot write');
  const currentEpoch = getPendingInvitationEpoch();
  await savePendingInvitation(token, storage, 1000, currentEpoch);
  assert.equal(await loadPendingInvitation(storage, 1000), token, 'fresh epoch persists after sign-out');
  await clearPendingInvitationOnSignOut(storage);
  assert.equal(values.size, 0);

  // Exercise the same action used by the callback route: the epoch is read
  // before getClient yields, so a sign-out invalidates the in-flight attempt.
  let releaseClient;
  let clientStarted;
  const clientWaiting = new Promise((resolve) => { clientStarted = resolve; });
  let signInCalls = 0;
  let sent = false;
  let signInError = '';
  const linkAttempt = sendSignInLink({
    token,
    email: 'reader-a@example.com',
    sending: false,
    getEpoch: getPendingInvitationEpoch,
    getClient: async () => {
      clientStarted();
      await new Promise((resolve) => { releaseClient = resolve; });
      return { auth: { async signInWithOtp() { signInCalls += 1; return { error: null }; } } };
    },
    getStorage: () => storage,
    resolveCallback: () => 'https://app.example.com/auth/callback',
    now: () => 2_000,
    setSending() {},
    setError(value) { signInError = value; },
    setSent() { sent = true; },
    setInviteSignIn() {},
    clearCode() {},
  });
  await clientWaiting;
  await clearPendingInvitationOnSignOut(storage);
  releaseClient();
  await linkAttempt;
  assert.equal(signInCalls, 0, 'a sign-out while getClient is pending prevents the stale link request');
  assert.equal(sent, false);
  assert.equal(signInError, '');
  assert.equal(values.size, 0, 'the stale link attempt does not save an invitation after sign-out');

  await savePendingInvitation(token, storage, 3_000);
  const order = [];
  let surfacedSignOutError = false;
  await assert.rejects(switchAccount(async () => {
    await clearPendingInvitationOnSignOut(storage);
    order.push('cleared');
  }, async () => {
    assert.equal(values.size, 0, 'pending invitation is cleared before auth client loading');
    order.push('client');
    return { auth: { async signOut() { order.push('signOut'); return { error: new Error('synthetic sign-out failure') }; } } };
  }, () => { surfacedSignOutError = true; }), /synthetic sign-out failure/);
  assert.deepEqual(order, ['cleared', 'client', 'signOut']);
  assert.equal(surfacedSignOutError, true, 'sign-out errors are surfaced to the callback route');
  assert.equal(values.size, 0, 'sign-out failure leaves the invitation cleared');

  await savePendingInvitation(token, storage, 4_000);
  await assert.rejects(switchAccount(() => clearPendingInvitationOnSignOut(storage), async () => {
    assert.equal(values.size, 0, 'a throwing client loader runs only after invitation clear');
    throw new Error('synthetic client-load failure');
  }), /synthetic client-load failure/);
  assert.equal(values.size, 0, 'client loading failure leaves the invitation cleared');

  let finishRemoval, removalStarted;
  const removing = new Promise((resolve) => { removalStarted = resolve; });
  const slowRemoval = { ...storage, removeItem: async (key) => {
    removalStarted();
    await new Promise((resolve) => { finishRemoval = resolve; });
    values.delete(key);
  } };
  const firstCleanup = clearPendingInvitationOnSignOut(slowRemoval);
  await removing;
  const secondCleanup = clearPendingInvitationOnSignOut(storage);
  const freshSave = savePendingInvitation(token, storage, 1000, getPendingInvitationEpoch());
  finishRemoval();
  await Promise.all([firstCleanup, secondCleanup, freshSave]);
  assert.equal(await loadPendingInvitation(storage, 1000), token, 'a new save waits for concurrent sign-out removals');
  await clearPendingInvitationOnSignOut(storage);

  const callbackSource = await readFile(new URL('../src/app/auth/callback.tsx', import.meta.url), 'utf8');
  assert.match(callbackSource, /useEffect\(\(\) => \{\s*if \(status !== 'readers-unavailable' \|\| invitationEpochRef\.current !== getPendingInvitationEpoch\(\)\) return;\s*void clearStoredPendingInvitation\(\);\s*\}, \[status\]\);/,
    'callback clears an unavailable invite after the status commits and only for the current invitation epoch');
  const switchAccountSource = callbackSource.split('async function switchAccount() {')[1]?.split('\n  async function acceptInvitation()')[0];
  assert.match(switchAccountSource ?? '', /await switchInvitationAccount\(\s*\(\) => clearPendingInvitationOnSignOut\(getPendingInvitationStorage\(\)\)/,
    'callback switchAccount is wired to the clear-first helper');
  assert.match(callbackSource, /testID="callback-invited-title"[^\n]*You’ve been invited to be a Reader! ❤️/);
  assert.match(callbackSource, /testID="callback-ready-title"[\s\S]*?You’re ready to read to \$\{acceptedChildName\}! ❤️[\s\S]*?You’re ready to read! ❤️/);
  for (const id of ['callback-accept', 'callback-record-story', 'callback-open-bookshelf', 'callback-ready-library']) assert.ok(callbackSource.includes(id));
  const acceptSource = callbackSource.split('async function acceptInvitation()')[1].split('async function openReadyDestination')[0];
  assert.match(acceptSource, /const \{ data, error \} = await client\.functions\.invoke\('reader-invitations'/);
  assert.match(acceptSource, /typeof data\?\.childName === 'string' \? data\.childName\.trim\(\)/);
  assert.match(acceptSource, /childName\.length <= 60/);
  assert.doesNotMatch(acceptSource, /scheduleBookshelfRedirect/);
  assert.equal((callbackSource.match(/data\??\.childName/g) ?? []).length, 2);
  assert.doesNotMatch(callbackSource, /\.from\(['"](?:children|bookshelves|reader_invitation_bookshelves)['"]\)/);
  assert.match(callbackSource, /await refresh\(\)[\s\S]*?router\.replace\(\{ pathname: '\/record', params: \{ bookshelfId: acceptedBookshelfId \} \}\)/);
  assert.match(callbackSource, /if \(readyNavigationRef\.current\) return;\s*readyNavigationRef\.current = true;[\s\S]*?await refresh\(\)/);
  assert.match(callbackSource, /testID="callback-ready-title"[^>]*accessibilityRole="header"[^>]*accessibilityLiveRegion="polite"/);
  assert.match(callbackSource, /pathname: '\/bookshelf\/\[id\]', params: \{ id: acceptedBookshelfId \}/);
  assert.match(callbackSource, /status === 'expired-invitation' \? \([\s\S]*?testID="callback-back-to-library"[\s\S]*?router\.replace\('\/'\)[\s\S]*?Go to Your Library/);
  assert.ok(callbackSource.includes('Ask the Parent to send a new invitation.'));
  const readersUnavailableBranch = callbackSource.split("if (status === 'readers-unavailable') {")[1]?.split('\n  return (')[0];
  assert.match(readersUnavailableBranch ?? '', /<Pressable\s+accessibilityRole="button"[^>]*onPress=\{\(\) => router\.replace\('\/'\)\}[^>]*>[\s\S]*?Go to Your Library[\s\S]*?<\/Pressable>/, 'readers-unavailable offers an accessible return to Bookshelf button');
  const captureSource = await readFile(new URL('../src/auth/web-invitation-capture.web.ts', import.meta.url), 'utf8');
  const providerSource = await readFile(new URL('../src/auth/supabase-auth-provider.tsx', import.meta.url), 'utf8');
  const localProviderSource = await readFile(new URL('../src/auth/auth-provider.tsx', import.meta.url), 'utf8');
  assert.match(callbackSource, /import \{ getPendingInvitationStorage \} from '@\/auth\/pending-invitation-storage'/, 'callback uses shared invitation storage');
  assert.match(providerSource, /signOut: async \(\) => \{\s*clearInvitePrefills\(\);\s*const cleanup = clearPendingInvitationOnSignOut\(getPendingInvitationStorage\(\)\)/);
  // Mount the real provider with a fake Supabase auth client and storage.
  let authListener;
  let clearedPrefills = 0;
  const effects = [];
  const client = { auth: {
    onAuthStateChange(listener) { authListener = listener; return { data: { subscription: { unsubscribe() {} } } }; },
    async getSession() { return { data: { session: null }, error: null }; },
    startAutoRefresh() {}, stopAutoRefresh() {},
  } };
  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'react') return { useEffect: (fn) => effects.push(fn), useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] };
    if (request === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }) };
    if (request === 'react-native') return { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } };
    if (request === 'expo-linking') return {};
    if (request === '@/auth/auth-context') return { AuthContext: { Provider: 'Provider' } };
    if (request === '@/data/invite-prefill') return { clearInvitePrefills() { clearedPrefills += 1; } };
    if (request === '@/auth/pending-invitation') return { clearPendingInvitationOnSignOut };
    if (request === '@/auth/pending-invitation-storage') return { getPendingInvitationStorage: () => storage };
    if (request === '@/auth/auth-redirect') return {};
    if (request === '@/data/supabase-client') return { getSupabaseClient: async () => client };
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    const compiled = new Module('provider-test');
    compiled._compile(ts.transpileModule(providerSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, 'provider-test');
    compiled.exports.SupabaseAuthProvider({ children: null });
    const cleanup = effects[0]();
    await new Promise((resolve) => setImmediate(resolve));
    authListener('SIGNED_IN', { user: { id: 'reader-a' } });
    authListener('TOKEN_REFRESHED', { user: { id: 'reader-a' } });
    authListener('SIGNED_IN', { user: { id: 'reader-a' } });
    assert.equal(clearedPrefills, 0, 'same-user refresh and sign-in preserve prefill');
    authListener('SIGNED_IN', { user: { id: 'reader-b' } });
    assert.equal(clearedPrefills, 1, 'different signed-in user clears prefill');
    await savePendingInvitation(token, storage, 1000);
    authListener('SIGNED_OUT', null);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(values.size, 0, 'SIGNED_OUT clears pending invitation through the provider listener');
    cleanup();
  } finally { Module._load = originalLoad; }
  assert.match(localProviderSource, /signOut: async \(\) => \{\s*clearInvitePrefills\(\);\s*const cleanup = clearPendingInvitationOnSignOut\(getPendingInvitationStorage\(\)\)/);
  assert.match(callbackSource, /savePendingInvitation\(incomingInvitationToken, storage, Date\.now\(\), invitationEpochRef\.current\)/);
  assert.match(callbackSource, /useEffect\(\(\) => subscribePendingInvitationEpoch\(\(\) => \{[\s\S]*?setInvitationToken\(undefined\);[\s\S]*?setAcceptedChildName\(undefined\)/,
    'mounted callback clears token and accepted child context when another tab signs out');
  assert.match(callbackSource, /const epoch = getPendingInvitationEpoch\(\);[\s\S]*?await loadPendingInvitation\(getPendingInvitationStorage\(\)\)[\s\S]*?if \(!active \|\| epoch !== getPendingInvitationEpoch\(\)\) return/,
    'stored token load is discarded when the sign-out epoch changes during the await');
  assert.equal(callbackSource.includes("searchParams.set('invitation'"), false, 'does not add the invitation token to a query string');
  const callbackHelpersSource = await readFile(new URL('../src/auth/auth-callback-helpers.ts', import.meta.url), 'utf8');
  assert.equal((callbackHelpersSource.match(/Platform\.OS !== 'web' \? \{ '#': undefined \} : \{\}/g) ?? []).length, 2, 'clears router fragments only on native');
  assert.match(callbackSource, /Platform\.OS !== 'web' \? firstParam\(params\['#'\]\) : undefined/, 'reads the router fragment only on native');
  assert.equal(/params\.token(?!_hash)/.test(callbackSource), false, 'does not read an invitation token from query params');
  assert.match(callbackSource, /useSyncExternalStore\(/, 'subscribes to captures so a reopened link restarts the invitation flow');
  assert.match(callbackSource, /from '@\/auth\/auth-callback-helpers'/, 'callback route uses extracted auth helpers');
  assert.match(callbackHelpersSource, /authCallbackRemountState/, 'remount-surviving callback state lives in auth helpers');
  assert.match(captureSource, /replaceState\(window\.history\.state, '', `\$\{url\.pathname\}\$\{url\.search\}`\)/, 'strips the web fragment while retaining auth query params');
  assert.match(captureSource, /addEventListener\('hashchange'/, 'captures same-document fragment navigation');
  assert.match(captureSource, /addEventListener\('popstate'/, 'captures browser history navigation');
  const inviteRouteSource = await readFile(new URL('../src/app/bookshelf/[id]/readers/invite.tsx', import.meta.url), 'utf8');
  assert.match(inviteRouteSource, /useState\(\(\) => available \? peekInvitePrefill\(bookshelfId\) : undefined\)/);
  assert.match(inviteRouteSource, /useEffect\(\(\) => \{\s*if \(available\) consumeInvitePrefill\(bookshelfId\);\s*return \(\) => \{ consumeInvitePrefill\(bookshelfId\); \};/,
    'Invite consumes its prefill on mount and again on unmount');
  const invitationHelperSource = await readFile(new URL('../src/auth/pending-invitation.ts', import.meta.url), 'utf8');
  assert.match(invitationHelperSource, /options:\s*\{\s*emailRedirectTo:\s*callback,\s*shouldCreateUser:\s*true/s, 'uses the plain callback URL as emailRedirectTo');
  assert.equal((callbackSource.match(/body:\s*\{\s*action:\s*'(?:accept|decline)',\s*token:\s*invitationToken/g) ?? []).length, 2, 'sends the token in accept and decline request bodies');

  console.log('Pending invitation helper passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
