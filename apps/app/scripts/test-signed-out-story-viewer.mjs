import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTsModule } from './ts-test-loader.mjs';

const { resolveStoryViewer } = loadTsModule('@/auth/story-viewer');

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
    let refreshCalls = 0;
    const { BookshelfScreen } = loadTsModule('@/components/bookshelf/bookshelf-screen', {
      stubs: {
        '@/components/confirm': { confirmDiscard() {}, confirmDismissPendingCheck() {}, confirmStartFresh() {} },
        '@/components/bookshelf/bookshelf-header': { BookshelfHeader: 'BookshelfHeader' },
        '@/components/bookshelf/empty-bookshelf': { EmptyBookshelf: 'EmptyBookshelf' },
        '@/components/bookshelf/recovered-recording-card': { RecoveredRecordingCard: 'RecoveredRecordingCard' },
        '@/components/bookshelf/story-card': { StoryCard: 'StoryCard' },
        '@/components/bookshelf/story-time-view': { StoryTimeView: 'StoryTimeView' },
        '@/data/story-seen-state': { EMPTY_SEEN_STORIES: {}, getCachedSeenStoryIds: () => ({}), isStoryNewForViewer: () => false, loadSeenStoryIds: async () => ({}) },
        '@/components/dev/optional-dev-login': { DevLoginPanel: null },
        '@/components/player/autoplay-intent': { clearAutoplayRequest() {} },
        '@/auth/auth-provider': { useAuth: () => ({ session: null, provider: 'supabase', status: 'signed-in', authLoadError: true, refresh: async () => { refreshCalls++; } }) },
        '@/auth/story-viewer': { resolveStoryViewer: () => null },
        '@/components/player/player-buttons': { PlayerButton: 'PlayerButton', PlayerLinkButton: 'PlayerLinkButton' },
        '@/components/readers/readers-helpers': { isReadersFeatureEnabled: () => false },
        '@/data': {
          discardDraft() {}, assignRecoveredRecordingReader() {}, NeedsCheckError: class NeedsCheckError {},
          PENDING_TAKE_CHECK_MESSAGE: '', PENDING_TAKE_UNSAVED_MESSAGE: '', PROTECTION_CHECK_MESSAGE: '',
          storiesForChild: (childName) => childName ? `Stories for ${childName}` : 'Stories for this child',
          useAppStories: () => ({ repository: {}, hydrated: true, getActiveDraft() {}, listRecoveredRecordings() { return []; },
            olderRecordingsBytes: 0, loadError: false, retryLoad: async () => { throw new Error('wrong retry path'); },
            recoveryNotice: null, dismissRecoveryNotice() {}, recoveryPending: false, needsCheck: false,
            pendingStoryRemovalRepair: null, repairProtection() {}, restoreOlderStories() {}, startFreshKeepingFiles() {},
            pendingTake: null, pendingTakeNeedsCheck: false, pendingTakeWriteFailed: false, recoverPendingTake() {},
            dismissPendingTakeCheck() {}, retryPendingTake() {}, discardPendingTake() {} }),
        },
        '@/data/draft-expiry-notice': { dismissDraftReminder() {}, DRAFT_EXPIRY_COPY: {}, draftExpiryDays() {}, draftNotice() {}, isDraftReminderDismissed: async () => false, shouldShowDraftExpiryRow: () => false },
      },
    });
    const tree = BookshelfScreen({ bookshelfId: 'shelf-a' });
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
  }

  console.log('Signed-out Story viewer and Bookshelf auth error behavior tests passed.');
