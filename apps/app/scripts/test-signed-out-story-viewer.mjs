import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import Module from 'node:module';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'story-viewer-'));

try {
  const source = await readFile(new URL('../src/auth/story-viewer.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'story-viewer.mjs');
  await writeFile(modulePath, outputText);
  const { resolveStoryViewer } = await import(pathToFileURL(modulePath));

  assert.equal(resolveStoryViewer(null), null, 'signed-out state has no viewer for every provider');

  const readerSession = {
    identity: { id: 'person-grandma', role: 'reader', displayName: 'Grandma' },
  };
  assert.deepEqual(resolveStoryViewer(readerSession), {
    id: 'person-grandma',
    role: 'reader',
  });
  assert.deepEqual(resolveStoryViewer(readerSession), {
    id: 'person-grandma',
    role: 'reader',
  });

  const rolelessSession = {
    identity: { id: 'supabase-user', displayName: 'Signed-in account' },
  };
  assert.equal(
    resolveStoryViewer(rolelessSession),
    null,
    'Supabase sessions without a role must not become Parent',
  );
  assert.equal(
    resolveStoryViewer(rolelessSession),
    null,
    'signed-in without role fails closed even in local mode',
  );

  const parentSession = {
    identity: { id: 'person-parent', role: 'parent', displayName: 'Sample Parent' },
  };
  assert.deepEqual(resolveStoryViewer(parentSession), {
    id: 'person-parent',
    role: 'parent',
  }, 'an explicit local demo Parent session grants the Parent viewer');

  const mixedSession = { identity: {
    id: 'test-cloud-account', displayName: 'Signed-in account',
    bookshelfRoles: { 'test-parent-shelf': 'parent', 'test-reader-shelf': 'reader' },
  } };
  // Global (no bookshelfId): prefer Parent when both roles exist so Library counts stay correct; per-shelf still uses bookshelfRoles.
  assert.deepEqual(resolveStoryViewer(mixedSession), { id: 'test-cloud-account', role: 'parent' });
  assert.deepEqual(resolveStoryViewer(mixedSession, 'test-parent-shelf'), { id: 'test-cloud-account', role: 'parent' });
  assert.deepEqual(resolveStoryViewer(mixedSession, 'test-reader-shelf'), { id: 'test-cloud-account', role: 'reader' });
  assert.equal(resolveStoryViewer(mixedSession, 'other-shelf'), null, 'membership never grants access to another Bookshelf');
  assert.equal(resolveStoryViewer({ identity: { ...mixedSession.identity, role: 'parent', bookshelfRoles: {} } }), null,
    'empty hosted membership must not fall back to a local/global role');

  const bookshelfScreen = await readFile(new URL('../src/components/bookshelf/bookshelf-screen.tsx', import.meta.url), 'utf8');
  assert.match(bookshelfScreen, /Sign in to see this Bookshelf\.[\s\S]*?Your Stories will appear here after you sign in\./,
    'signed-out Bookshelf has a sign-in prompt');
  assert.match(bookshelfScreen, /We couldn’t find this Bookshelf\./,
    'signed-in user without access sees the not-found state');
  const storyPlayer = await readFile(new URL('../src/components/player/story-player.tsx', import.meta.url), 'utf8');
  assert.match(storyPlayer, /testID="story-player-no-clip-retry"[\s\S]*?onPress=\{onRetryLoad\}/,
    'no-clip retry button calls its reload callback');
  assert.match(storyPlayer, /onRetryLoad && <PlayerButton[\s\S]*?testID="story-player-no-clip-retry"/,
    'no-clip retry button is hidden without a handler');
  const storyRoute = await readFile(new URL('../src/app/story/[id].tsx', import.meta.url), 'utf8');
  assert.match(storyRoute, /const \{ repository, hydrated, loadError, retryLoad, hosted \} = useAppStories\(id\)[\s\S]*?const retryStoryLoad = async \(\) => \{[\s\S]*?await retryLoad\(\);[\s\S]*?isReloading=\{storyRetryBusy\}[\s\S]*?onRetryLoad=\{\(\) => void retryStoryLoad\(\)\}/,
    'story route wires the no-clip retry button through its load-busy wrapper');

  // Render the real Bookshelf screen with an account loading error and exercise its retry control.
  {
    const screenSource = await readFile(new URL('../src/components/bookshelf/bookshelf-screen.tsx', import.meta.url), 'utf8');
    const screenPath = new URL('../src/components/bookshelf/bookshelf-screen.tsx', import.meta.url).pathname;
    const previousLoad = Module._load;
    const oldDev = globalThis.__DEV__;
    globalThis.__DEV__ = false;
    let refreshCalls = 0;
    const react = {
      useCallback: fn => fn,
      useEffect() {},
      useRef: value => ({ current: value }),
      useState: value => [typeof value === 'function' ? value() : value, () => {}],
    };
    const native = {
      Platform: { OS: 'web' }, Pressable: 'Pressable', ScrollView: 'ScrollView', View: 'View',
      RefreshControl: 'RefreshControl', StyleSheet: { create: value => value },
    };
    const jsx = {
      jsx: (type, props, key) => ({ type, props, key }),
      jsxs: (type, props, key) => ({ type, props, key }),
      Fragment: 'Fragment',
    };
    Module._load = function (request, parent, isMain) {
      if (request === 'react') return react;
      if (request === 'react/jsx-runtime') return jsx;
      if (request === 'react-native') return native;
      if (request === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) };
      if (request === 'expo-router') return { router: {}, useFocusEffect() {} };
      if (request === '@react-native-async-storage/async-storage') return {};
      if (request === '@/lib/haptics') return { hapticLightImpact() {}, hapticSuccess() {} };
      if (request === '@/components/confirm') return { confirmDiscard() {}, confirmDismissPendingCheck() {}, confirmStartFresh() {} };
      if (request === '@/components/navigation/header-back-button') return { HeaderBackButton: 'HeaderBackButton' };
      if (request === '@/components/bookshelf/bookshelf-header') return { BookshelfHeader: 'BookshelfHeader' };
      if (request === '@/components/bookshelf/empty-bookshelf') return { EmptyBookshelf: 'EmptyBookshelf' };
      if (request === '@/components/bookshelf/recovered-recording-card') return { RecoveredRecordingCard: 'RecoveredRecordingCard' };
      if (request === '@/components/bookshelf/story-card') return { StoryCard: 'StoryCard' };
      if (request === '@/components/dev/optional-dev-login') return { DevLoginPanel: null };
      if (request === '@/components/player/autoplay-intent') return { clearAutoplayRequest() {} };
      if (request === '@/components/themed-text') return { ThemedText: 'ThemedText' };
      if (request === '@/components/themed-view') return { ThemedView: 'ThemedView' };
      if (request === '@/constants/theme') return { BookshelfMaxWidth: 700, FontFamily: {}, Palette: {}, Radii: {}, SpacingScale: { xxl: 0 } };
      if (request === '@/auth/auth-provider') return { useAuth: () => ({ session: null, provider: 'supabase', status: 'signed-in', authLoadError: true, refresh: async () => { refreshCalls++; } }) };
      if (request === '@/auth/story-viewer') return { resolveStoryViewer: () => null };
      if (request === '@/components/player/player-buttons') return { PlayerButton: 'PlayerButton', PlayerLinkButton: 'PlayerLinkButton' };
      if (request === '@/components/readers/readers-helpers') return { isReadersFeatureEnabled: () => false };
      if (request === '@/data') return {
        discardDraft() {}, assignRecoveredRecordingReader() {}, NeedsCheckError: class NeedsCheckError {},
        PENDING_TAKE_CHECK_MESSAGE: '', PENDING_TAKE_UNSAVED_MESSAGE: '', PROTECTION_CHECK_MESSAGE: '',
        storiesForChild: (childName) => childName ? `Stories for ${childName}` : 'Stories for this child',
        useAppStories: () => ({ repository: {}, hydrated: true, getActiveDraft() {}, listRecoveredRecordings() { return []; },
          olderRecordingsBytes: 0, loadError: false, retryLoad: async () => { throw new Error('wrong retry path'); },
          recoveryNotice: null, dismissRecoveryNotice() {}, recoveryPending: false, needsCheck: false,
          pendingStoryRemovalRepair: null, repairProtection() {}, restoreOlderStories() {}, startFreshKeepingFiles() {},
          pendingTake: null, pendingTakeNeedsCheck: false, pendingTakeWriteFailed: false, recoverPendingTake() {},
          dismissPendingTakeCheck() {}, retryPendingTake() {}, discardPendingTake() {} }),
      };
      if (request === '@/data/draft-expiry-notice') return { dismissDraftReminder() {}, DRAFT_EXPIRY_COPY: {}, draftExpiryDays() {}, draftNotice() {}, isDraftReminderDismissed: async () => false, shouldShowDraftExpiryRow: () => false };
      if (request === '@/lib/safe-area-content') return { addSafeAreaInset: value => value };
      return previousLoad.call(this, request, parent, isMain);
    };
    try {
      const compiled = new Module(screenPath);
      compiled.filename = screenPath;
      compiled.paths = Module._nodeModulePaths(directory);
      compiled._compile(ts.transpileModule(screenSource, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      }).outputText, screenPath);
      const tree = compiled.exports.BookshelfScreen({ bookshelfId: 'shelf-a' });
      const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object'
        ? [value, ...nodes(value.props?.children)] : [];
      const rendered = nodes(tree);
      assert.ok(rendered.some(node => node.props?.children === 'We couldn’t load your account.'));
      assert.ok(!rendered.some(node => node.props?.children === 'We couldn’t find this Bookshelf.'),
        'authLoadError does not render a not-found message underneath');
      const retry = rendered.find(node => node.type === 'PlayerButton' && node.props?.label === 'Try Again');
      assert.ok(retry, 'authLoadError renders the account retry action');
      retry.props.onPress();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(refreshCalls, 1, 'retry refreshes auth');
    } finally {
      Module._load = previousLoad;
      if (oldDev === undefined) delete globalThis.__DEV__; else globalThis.__DEV__ = oldDev;
    }
  }

  console.log('Signed-out Story viewer and Bookshelf auth error behavior tests passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
