import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_STUBS, loadTsModule } from './ts-test-loader.mjs';

const {
  getInitialSelectedBookshelfIds,
  invitationFlowMode,
  isReaderActionErrorForCard,
  isReadersFeatureEnabled,
  isReaderListLoading,
  shouldShowReaderEmptyState,
} = loadTsModule('@/components/readers/readers-helpers');

  assert.equal(isReadersFeatureEnabled(undefined), false, 'unset Readers flag is off');
  assert.equal(isReadersFeatureEnabled('off'), false, 'off Readers flag is off');
  assert.equal(isReadersFeatureEnabled('ON '), false, 'Readers flag parsing is case and whitespace sensitive');
  assert.equal(isReadersFeatureEnabled('on'), true, 'exact on Readers flag is enabled');
  assert.equal(invitationFlowMode('on', true), 'enabled', 'invitation flow is enabled when the flag is on');
  assert.equal(invitationFlowMode('off', true), 'unavailable', 'invitation flow is unavailable when the flag is off');
  assert.equal(invitationFlowMode(undefined, false), 'none', 'no invitation token means no invitation flow');

  assert.equal(shouldShowReaderEmptyState(false, false), true, 'shows an empty state after a successful empty load');
  assert.equal(shouldShowReaderEmptyState(false, true), false, 'hides an empty state when the list failed to load');
  assert.equal(isReaderListLoading(false, 'parent', true, 'shelf-b', 'shelf-a'), true,
    'shows loading rather than No Readers while switching Bookshelf');
  assert.equal(isReaderListLoading(false, 'parent', true, 'shelf-b', 'shelf-a', false), true,
    'a failure from another Bookshelf does not end the current Bookshelf loading state');
  assert.equal(isReaderListLoading(false, 'parent', true, 'shelf-b', 'shelf-b'), false,
    'shows the empty list only after the requested Bookshelf has loaded');
  assert.equal(isReaderListLoading(false, 'parent', true, 'shelf-b', undefined, true), false,
    'a failed list load stops showing a pending loading state before rows are available');
  assert.equal(isReaderListLoading(false, 'parent', false, 'shelf-b', undefined), false,
    'a disabled Readers flow does not stay in a loading state');
  assert.equal(isReaderActionErrorForCard('reader-a', 'reader-a', false), true, 'shows an action error on its affected card');
  assert.equal(isReaderActionErrorForCard('reader-b', 'reader-a', false), false, 'does not show an action error on another card');
  assert.equal(isReaderActionErrorForCard('reader-a', 'reader-a', true), false, 'leaves list-load errors at the top of the list');

  assert.deepEqual(getInitialSelectedBookshelfIds('owned-shelf', ['owned-shelf', 'another-shelf']), ['owned-shelf']);
  assert.deepEqual(getInitialSelectedBookshelfIds('not-owned', ['owned-shelf']), [], 'drops an initial Bookshelf the Parent does not own');
  assert.deepEqual(getInitialSelectedBookshelfIds('', ['owned-shelf']), [], 'does not select when no initial Bookshelf is provided');

  const { setInvitePrefill, peekInvitePrefill, consumeInvitePrefill, clearInvitePrefills } = loadTsModule('@/data/invite-prefill');
  const entry = { bookshelfId: 'shelf-a', email: 'reader@example.com', displayName: 'Reader A' };
  setInvitePrefill(entry, 1000);
  assert.equal(peekInvitePrefill('shelf-b', 1001), undefined);
  assert.deepEqual(peekInvitePrefill('shelf-a', 1001), entry);
  assert.deepEqual(peekInvitePrefill('shelf-a', 1001), entry, 'StrictMode repeated initializers see the same value');
  assert.deepEqual(consumeInvitePrefill('shelf-a', 1001), entry);
  assert.equal(consumeInvitePrefill('shelf-a', 1001), undefined);
  setInvitePrefill(entry, 1000);
  assert.equal(consumeInvitePrefill('shelf-a', 61000), undefined);
  setInvitePrefill(entry, 1000);
  setInvitePrefill({ bookshelfId: 'shelf-b', email: 'other@example.com' }, 1000);
  clearInvitePrefills();
  assert.equal(peekInvitePrefill('shelf-a', 1001), undefined);
  assert.equal(peekInvitePrefill('shelf-b', 1001), undefined, 'sign-out clears every shelf');
  const screen = await readFile(new URL('../src/components/readers/readers-screen.tsx', import.meta.url), 'utf8');
  const route = await readFile(new URL('../src/app/bookshelf/[id]/readers.tsx', import.meta.url), 'utf8');
  const inviteRoute = await readFile(new URL('../src/app/bookshelf/[id]/readers/invite.tsx', import.meta.url), 'utf8');
  assert.match(screen, /label="Resend invitation"[\s\S]*?onPress=\{\(\) => runReaderAction\(invitation, onResend\)\}/);
  assert.match(screen, /invitation.status === 'expired' \|\| invitation.status === 'declined' \|\| invitation.status === 'removed'[\s\S]*?Invite again[\s\S]*?Send a new invitation[\s\S]*?accessibilityHint="Opens Invite a Reader for this Bookshelf\."[\s\S]*?onPress=\{\(\) => onInviteAgain\(invitation\)\}/);
  assert.match(route, /onInviteAgain=\{\(invitation\) => \{[\s\S]*?setInvitePrefill\([\s\S]*?router.push\(\{ pathname: '\/bookshelf\/\[id\]\/readers\/invite', params: \{ id: bookshelfId \} \}\)/);
  assert.match(inviteRoute, /available \? peekInvitePrefill\(bookshelfId\) : undefined/);
  assert.match(inviteRoute, /useEffect\(\(\) => \{\s*if \(available\) consumeInvitePrefill\(bookshelfId\)/);
  assert.match(inviteRoute, /<InviteReaderForBookshelf key=\{JSON\.stringify\(\[bookshelfId, session\?\.identity\.id\]\)\}/, 'changing shelf or account resets the form and prefill');
  const inviteScreen = await readFile(new URL('../src/components/readers/invite-reader-screen.tsx', import.meta.url), 'utf8');
  assert.match(screen, /childName \? `The people who can add Stories to \$\{childName\}’s Bookshelf\.` : 'The people who can add Stories to this Bookshelf\.'/);
  assert.match(screen, /childName \? `Who’s reading to \$\{childName\}\?` : 'No Readers yet'/);
  assert.match(screen, /childName \? 'Invite family and friends to add their own Stories\.' : 'Invite someone special to add their own Stories\.'/);
  assert.match(inviteScreen, /const childName = initialShelf\?\.childName;/);
  assert.match(inviteScreen, /childName \? `Invite a loved one to read a Story to \$\{childName\}` : 'Invite a Reader'/);
  assert.match(inviteScreen, /childName \? `Add someone special to \$\{childName\}’s Bookshelf\.` : 'Add someone special to this Bookshelf\.'/);
  assert.doesNotMatch(screen, /remove-reader-|cancel-invitation-|invite-again-|testID=\{`readers-row-\$\{invitation\.status\}-action`\}/);

  // Execute the exported TSX screen with small host/component stubs, then inspect and
  // interact with the rendered element tree without adding a renderer dependency.
  let slots = [];
  let cursor = 0;
  const reactStub = {
    ...DEFAULT_STUBS.react,
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], (value) => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
  };
  const text = ({ children, ...props }) => ({ type: 'Text', props: { ...props, children } });
  const ui = {
    ReaderAccessMessage: ({ children }) => children,
    ReaderCard: ({ children }) => ({ type: 'View', props: { children } }), ReaderNotice: ({ children }) => ({ type: 'View', props: { children } }),
    ReaderPageHeading: () => null, ReaderSectionHeading: ({ children }) => text({ children }), ReadersPage: ({ children }) => ({ type: 'View', props: { children } }),
    readersUiStyles: { section: {}, actionRow: {} },
  };
  let rendered;
  {
    const { ReaderActionButton } = loadTsModule('@/components/readers/readers-ui', {
      stubs: { react: reactStub, '@/components/themed-text': { ThemedText: text } },
    });
    ui.ReaderActionButton = ReaderActionButton;
    const { ReadersScreen } = loadTsModule('@/components/readers/readers-screen', {
      stubs: {
        react: reactStub,
        '@/components/themed-text': { ThemedText: text },
        '@/data/reader-invitation-repository': {},
        '@/components/readers/readers-helpers': { isReaderActionErrorForCard: () => false, shouldShowReaderEmptyState: () => false },
        '@/components/readers/readers-ui': ui,
      },
    });
    const row = (id, status) => ({ id, status, email: `${id}@example.com`, displayName: id, storyCount: 0 });
    const linkRow = { id: 'inv-link', status: 'pending', email: '', storyCount: 0 };
    const data = [row('reader:r4', 'active'), row('reader-b', 'active'), row('inv-p1', 'pending'), row('invite-b', 'pending'), linkRow, row('invite-old', 'expired'), row('invite-declined', 'declined'), row('invite-removed', 'removed'), row('reader:a', 'active'), row('reader?a', 'active')];
    const calls = [];
    const props = { access: 'parent', available: true, readers: data, loading: false, canRetryListLoad: false, onBack() {}, onInvite() {}, onShareLink() { calls.push(['shareLink']); }, onRetry() {}, onCancel(row) { calls.push(['cancel', row]); }, onResend(row) { calls.push(['resend', row]); }, onInviteAgain(row) { calls.push(['again', row]); }, onRemove(row) { calls.push(['remove', row]); }, onViewStories() {} };
    const resolve = (node) => {
      if (Array.isArray(node)) return node.map(resolve);
      if (!node || typeof node !== 'object') return node;
      if (typeof node.type === 'function') return resolve(node.type(node.props));
      if (node.props?.children !== undefined) return { ...node, props: { ...node.props, children: resolve(node.props.children) } };
      return node;
    };
    const render = () => { cursor = 0; rendered = resolve(ReadersScreen(props)); return rendered; };
    const walk = (node, acc = []) => { if (Array.isArray(node)) node.forEach((child) => walk(child, acc)); else if (node && typeof node === 'object') { acc.push(node); walk(node.props?.children, acc); } return acc; };
    const all = () => walk(rendered);
    render();
    const expected = ['readers-row-active-action-reader-r4', 'readers-row-active-action-reader-b', 'readers-row-pending-action-inv-p1', 'readers-row-pending-action-invite-b', 'readers-row-pending-action-inv-link', 'readers-row-expired-action-invite-old'];
    let nodes = all();
    for (const id of expected) assert.ok(nodes.some((n) => n.props?.testID === id && n.props?.accessibilityRole === 'button' && typeof n.props?.onPress === 'function'), `${id} is on a pressable button`);
    assert.ok(nodes.some((n) => n.props?.children === 'Invite link'), 'link invite renders fallback title');
    assert.ok(nodes.some((n) => n.props?.children === 'One-time share link'), 'link invite renders fallback subtitle');
    assert.ok(!nodes.some((n) => n.props?.testID === 'readers-row-pending-resend-inv-link'), 'link invite does not render Resend button');
    assert.ok(nodes.some((n) => n.props?.testID === 'readers-share-link' && n.props?.accessibilityRole === 'button'), 'renders Share invite link button');
    const ids = nodes.map((n) => n.props?.testID).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, 'all rendered testIDs are unique');
    assert.ok(!ids.some((id) => /^readers-row-(active|pending|expired)-action$/.test(id)), 'action row container has no status action testID');
    const invoke = (id) => { const target = all().find((n) => n.props?.testID === id); assert.ok(target && typeof target.props.onPress === 'function', `${id} is pressable`); target.props.onPress(); render(); };
    invoke('readers-share-link');
    invoke(expected[0]);
    for (const id of ['readers-row-active-keep', 'readers-row-active-confirm-remove']) assert.ok(all().some((n) => n.props?.testID === id && n.props?.accessibilityRole === 'button' && typeof n.props?.onPress === 'function'), `${id} renders on a pressable`);
    invoke('readers-row-active-confirm-remove');
    invoke(expected[2]);
    for (const id of ['readers-row-pending-keep', 'readers-row-pending-confirm-cancel']) assert.ok(all().some((n) => n.props?.testID === id && n.props?.accessibilityRole === 'button' && typeof n.props?.onPress === 'function'), `${id} renders on a pressable`);
    invoke('readers-row-pending-confirm-cancel');
    invoke('readers-row-pending-action-inv-link');
    assert.ok(all().some((n) => n.props?.children === 'Cancel this invite link? No one will be able to use it.'), 'link invite cancel confirmation uses link copy');
    invoke('readers-row-pending-keep');
    invoke('readers-row-pending-resend-invite-b');
    invoke(expected[5]);
    invoke('readers-row-declined-action-invite-declined');
    invoke('readers-row-removed-action-invite-removed');
    assert.deepEqual(calls, [['shareLink'], ['remove', data[0]], ['cancel', data[2]], ['resend', data[3]], ['again', data[5]], ['again', data[6]], ['again', data[7]]]);
    assert.equal(ids.filter((id) => /^readers-row-active-action-reader-a-/.test(id)).length, 2);
    assert.ok(ids.includes('view-reader-stories-reader-r4'));
    assert.ok(ids.includes('readers-row-pending-resend-inv-p1'));
    props.readers = [...data].reverse(); render();
    assert.deepEqual(all().map((n) => n.props?.testID).filter((id) => id && /^readers-row-active-action-reader-a-/.test(id)).sort(), ids.filter((id) => /^readers-row-active-action-reader-a-/.test(id)).sort());
  }
  for (const id of ['reader-name', 'reader-email', 'send-reader-invitation', 'invite-back']) assert.ok(inviteScreen.includes(`testID="${id}"`), `Invite control has ${id}`);
  assert.match(route, /storyRepository\.getBookshelf\(bookshelfId, \{ id: viewerId, role: viewerRole \}\)\)[\s\S]*?if \(!cancelled\) setChildContext\(\{ bookshelfId, viewerId, name: shelf\?\.childName \}\)/);
  assert.match(route, /return \(\) => \{ cancelled = true; \}/);
  assert.match(route, /childContext\?\.bookshelfId === bookshelfId && childContext\.viewerId === viewerId \? childContext\.name : undefined/);
  assert.match(route, /useAsyncLoad<ReaderInvitation\[\]>\(\{[\s\S]*?key: bookshelfId,/,
    'Readers route loads invitations through the cancellation-safe useAsyncLoad hook keyed by bookshelfId');
  assert.match(route, /readersLoad\.loadedKey !== bookshelfId \|\| !readers\.includes\(invitation\)/,
    'rows and Invite-again prefill are scoped to the current Bookshelf');
  const selection = await readFile(new URL('../src/components/record/story-selection.tsx', import.meta.url), 'utf8');
  const recordRoute = await readFile(new URL('../src/app/record.tsx', import.meta.url), 'utf8');
  assert.match(selection, /childName \? `A favorite memory with \$\{childName\}` : 'A favorite memory together'/);
  assert.match(recordRoute, /childName=\{requestedId \|\| bookshelfOptions\.length === 1 \? selectedBookshelf\.childName : undefined\}/);
  for (const path of ['../src/components/record/draft-review.tsx', '../src/app/story/[id].tsx']) {
    const titleScreen = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.match(titleScreen, /placeholder="Give your Story a name"/);
    assert.match(titleScreen, /testID="story-title-(?:edit-)?input"/);
  }
  // Mount the Readers route with both feature flag states and count data calls.
  {
    const previousFlag = process.env.EXPO_PUBLIC_READERS;
    let effectQueue = [], shelfCalls = 0, listCalls = 0, failNextListCall = false;
    const routeReact = { ...reactStub, useRef: (value) => ({ current: value }), useCallback: (fn) => fn, useEffect: (fn) => effectQueue.push(fn) };
    try {
      const routeModule = loadTsModule('@/app/bookshelf/[id]/readers', {
        stubs: {
          react: routeReact,
          'expo-router': { Stack: { Screen: 'Screen' }, router: {}, useLocalSearchParams: () => ({ id: 'shelf-a' }) },
          '@/auth/auth-provider': { useAuth: () => ({ provider: 'supabase', status: 'signed-in', session: {} }) },
          '@/auth/story-viewer': { resolveStoryViewer: () => ({ id: 'parent-a', role: 'parent' }) },
          '@/components/readers/readers-helpers': { isReadersFeatureEnabled, isReaderListLoading },
          '@/components/readers/readers-screen': { ReadersScreen: 'ReadersScreen' },
          '@/components/readers/readers-ui': { ReadersUnavailableScreen: 'ReadersUnavailableScreen' },
          '@/data/invite-prefill': { setInvitePrefill() {} },
          '@/data': { storyRepository: { getBookshelf() { shelfCalls++; return Promise.resolve({}); } } },
          '@/data/reader-invitation-repository': { readerInvitationRepository: { available: true, async listForBookshelf() {
            listCalls++;
            if (failNextListCall) { failNextListCall = false; throw new Error('synthetic list failure'); }
            return [{ id: 'reader-a', email: 'reader@example.com', status: 'active' }];
          } } },
          '@/lib/share-bookshelf-invite-link': { shareBookshelfInviteLink: async () => ({ outcome: 'shared', message: 'Invite link ready.' }) },
        },
      });
      const findNode = (node, type) => {
        if (Array.isArray(node)) { for (const child of node) { const found = findNode(child, type); if (found) return found; } return undefined; }
        if (!node || typeof node !== 'object') return undefined;
        if (node.type === type) return node;
        return findNode(node.props?.children, type);
      };
      for (const flag of ['off', 'on']) {
        process.env.EXPO_PUBLIC_READERS = flag;
        slots = []; cursor = 0; effectQueue = [];
        failNextListCall = flag === 'on';
        routeModule.default();
        effectQueue.forEach((effect) => effect());
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(shelfCalls, flag === 'on' ? 1 : 0);
        assert.equal(listCalls, flag === 'on' ? 1 : 0);
        if (flag === 'on') {
          cursor = 0; effectQueue = [];
          const failedScreen = findNode(routeModule.default(), 'ReadersScreen');
          assert.equal(failedScreen.props.loading, false, 'failed current Bookshelf load no longer appears to be pending');
          assert.equal(failedScreen.props.canRetryListLoad, true, 'failed current Bookshelf load enables retry');
          assert.equal(failedScreen.props.error, 'Check your connection, then try again. No access was changed.');

          failedScreen.props.onRetry();
          await new Promise((resolve) => setImmediate(resolve));
          cursor = 0; effectQueue = [];
          const retriedScreen = findNode(routeModule.default(), 'ReadersScreen');
          assert.equal(listCalls, 2, 'retry makes exactly one additional Bookshelf list request');
          assert.equal(retriedScreen.props.loading, false);
          assert.equal(retriedScreen.props.canRetryListLoad, false);
          assert.equal(retriedScreen.props.readers.length, 1, 'successful retry renders the returned Reader row');
        }
      }
    } finally {
      if (previousFlag === undefined) delete process.env.EXPO_PUBLIC_READERS; else process.env.EXPO_PUBLIC_READERS = previousFlag;
    }
  }

  // Signed-in PreviewAccountAccess stays hidden; Account & Settings owns sign-out and shows errors cleanly.
  {
    slots = []; cursor = 0;
    const { PreviewAccountAccess } = loadTsModule('@/components/auth/preview-account-access', {
      stubs: {
        react: reactStub,
        '@/auth/auth-provider': { useAuth: () => ({ provider: 'supabase', status: 'signed-in', session: { identity: {} }, requestMagicLink: async () => {} }) },
        '@/components/player/player-buttons': { PlayerButton: 'Button' },
      },
    });
    assert.equal(PreviewAccountAccess(), null, 'signed-in users manage sign-out from Account & Settings');

    slots = []; cursor = 0;
    let attempts = 0;
    const { ParentSettingsScreen } = loadTsModule('@/components/settings/parent-settings-screen', {
      stubs: {
        react: reactStub,
        'expo-router': { router: { push() {}, replace() {} } },
        'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) },
        '@/auth/auth-provider': {
          useAuth: () => ({
            provider: 'supabase',
            status: 'signed-in',
            session: { identity: { id: 'reader-1', displayName: 'Grandma', role: 'reader' } },
            refresh: async () => {},
            signOut: async () => { attempts++; throw new Error(); },
          }),
        },
        '@/data': {
          familyRepository: { saveProfile: async () => {} },
          resolveBookshelfCapabilities: () => ({ canManage: false, canManageReaders: false, canViewAllStories: false, canRecordStory: true }),
          useAppStories: () => ({ repository: { listBookshelves: () => [] }, hydrated: true }),
        },
        '@/components/player/player-buttons': { PlayerButton: 'Button', PlayerLinkButton: 'LinkButton' },
        '@/components/parent-setup/family-avatar-choice': { FamilyAvatarChoice: 'Choice', FamilyAvatarMark: 'Avatar' },
        '@/components/avatar/child-avatar': { ChildAvatar: 'ChildAvatar' },
        '@/components/garden/garden-artwork': { GardenArtwork: 'Art' },
        '@/components/readers/readers-screen': { readerRowTestIdPart: (id) => id },
        '@/components/ui/paper-wash': { PaperWash: 'PaperWash' },
      },
    });
    const walkAccount = (node, nodes = []) => { if (Array.isArray(node)) node.forEach((n) => walkAccount(n, nodes)); else if (node && typeof node === 'object') { nodes.push(node); walkAccount(node.props?.children, nodes); } return nodes; };
    const renderAccount = () => { cursor = 0; return walkAccount(ParentSettingsScreen()); };
    renderAccount().find((node) => node.props?.testID === 'account-sign-out').props.onPress();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(attempts, 1);
    assert.ok(renderAccount().some((node) => node.props?.children === 'We couldn’t sign you out. Try again.'));
  }

  // Exercise Create Account / Log In validation, classified auth errors, and resend state.
  {
    slots = []; cursor = 0;
    let nextResult = 'ok';
    const calls = [];
    const { PreviewAccountAccess } = loadTsModule('@/components/auth/preview-account-access', {
      stubs: {
        react: reactStub,
        '@/auth/auth-provider': {
          useAuth: () => ({
            provider: 'supabase',
            status: 'signed-out',
            session: null,
            requestMagicLink: async (email, create) => {
              calls.push({ email, create });
              if (nextResult === 'no-account') {
                const err = new Error('The sign-in link could not be sent');
                err.authCode = 'no-account';
                throw err;
              }
              if (nextResult === 'rate-limit') {
                const err = new Error('The sign-in link could not be sent');
                err.authCode = 'rate-limit';
                throw err;
              }
            },
            signOut: async () => {},
          }),
        },
        '@/components/player/player-buttons': { PlayerButton: 'Button' },
        '@/components/parent-setup/family-avatar-choice': { FamilyAvatarMark: 'Avatar' },
        '@/components/garden/garden-artwork': { GardenArtwork: 'GardenArtwork' },
      },
    });
    const walkAccount = (node, nodes = []) => { if (Array.isArray(node)) node.forEach((n) => walkAccount(n, nodes)); else if (node && typeof node === 'object') { nodes.push(node); walkAccount(node.props?.children, nodes); } return nodes; };
    const renderAccount = () => { cursor = 0; return walkAccount(PreviewAccountAccess()); };

    // Enter Log In mode and submit a malformed email: blocked client-side before OTP invoke.
    renderAccount().find((node) => node.props?.label === 'Log In').props.onPress();
    renderAccount().find((node) => node.props?.testID === 'preview-sign-in-email').props.onChangeText('not-an-email');
    renderAccount().find((node) => node.props?.label === 'Send sign-in link').props.onPress();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls.length, 0);
    assert.ok(renderAccount().some((node) => node.props?.children === 'Please enter a valid email address.'));

    // Log In with an unknown email shows the same confirmation as a sent link.
    nextResult = 'no-account';
    renderAccount().find((node) => node.props?.testID === 'preview-sign-in-email').props.onChangeText('new.parent@example.com');
    renderAccount().find((node) => node.props?.label === 'Send sign-in link').props.onPress();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(calls[0], { email: 'new.parent@example.com', create: false });
    assert.ok(renderAccount().some((node) => node.props?.children === 'If we have an account for that email, we sent a sign-in link.'));
    assert.equal(renderAccount().some((node) => node.props?.children === 'We didn’t find an account for that email. Tap Create an Account below to get started.'), false);

    // Rate-limited request shows calm wait guidance.
    nextResult = 'rate-limit';
    renderAccount().find((node) => node.props?.label === 'Create an Account instead').props.onPress();
    renderAccount().find((node) => node.props?.label === 'Send sign-in link').props.onPress();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(calls[1], { email: 'new.parent@example.com', create: true });
    assert.ok(renderAccount().some((node) => node.props?.children === 'Please wait a moment before requesting another sign-in link.'));

    // Successful send displays recipient email and switches CTA to Send another link.
    nextResult = 'ok';
    renderAccount().find((node) => node.props?.label === 'Send sign-in link').props.onPress();
    await new Promise((resolve) => setImmediate(resolve));
    const afterSend = renderAccount();
    assert.ok(afterSend.some((node) => node.props?.children === 'Check new.parent@example.com for a sign-in link. Open it on this device to continue.'));
    assert.ok(afterSend.some((node) => node.props?.label === 'Send another link'));
    assert.equal(afterSend.some((node) => typeof node.props?.children === 'string' && /already registered/i.test(node.props.children)), false);

    const accountCopy = (nodes) => nodes.flatMap((node) => [
      node.props?.children,
      node.props?.label,
    ].filter((value) => typeof value === 'string'));

    async function loginCopy(result, address) {
      slots = [];
      cursor = 0;
      nextResult = result;
      renderAccount().find((node) => node.props?.label === 'Log In').props.onPress();
      renderAccount().find((node) => node.props?.testID === 'preview-sign-in-email').props.onChangeText(address);
      renderAccount().find((node) => node.props?.label === 'Send sign-in link').props.onPress();
      await new Promise((resolve) => setImmediate(resolve));
      return accountCopy(renderAccount());
    }

    const registeredCopy = await loginCopy('ok', 'reader@example.com');
    const unregisteredCopy = await loginCopy('no-account', 'new.parent@example.com');
    assert.deepEqual(unregisteredCopy, registeredCopy, 'registered and unregistered Log In paths render identical copy');
    assert.ok(registeredCopy.includes('If we have an account for that email, we sent a sign-in link.'));
    assert.equal(registeredCopy.includes('We didn’t find an account for that email. Tap Create an Account below to get started.'), false);
  }

  // Missing-account Log In resolves like a sent link. Invalid email and rate limits still fail.
  // Create an Account does not gain an "already registered" code.
  {
    slots = [];
    cursor = 0;
    const hadDev = Object.hasOwn(globalThis, '__DEV__');
    const previousDev = globalThis.__DEV__;
    globalThis.__DEV__ = false;
    const otpCalls = [];
    let otpError = null;
    let authValue;
    const { SupabaseAuthProvider } = loadTsModule('@/auth/supabase-auth-provider', {
      stubs: {
        react: {
          useEffect() {},
          useRef: (value) => ({ current: value }),
          useState(initial) {
            const i = cursor++;
            if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
            return [slots[i], (value) => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
          },
        },
        'expo-linking': {
          createURL: (path) => `com.alipeace.familystory://${path}`,
        },
        '@/auth/auth-context': { AuthContext: { Provider: 'Provider' } },
        '@/data/invite-prefill': { clearInvitePrefills() {} },
        '@/auth/pending-invitation': { clearPendingInvitationOnSignOut: async () => {} },
        '@/auth/pending-invitation-storage': { getPendingInvitationStorage: () => ({}) },
        '@/auth/auth-redirect': {
          resolveAuthRedirectUrl: (_configured, createUrl, isDevelopment) => {
            assert.equal(typeof createUrl, 'function');
            assert.equal(typeof isDevelopment, 'boolean');
            return 'https://links.example.test/auth/callback';
          },
        },
        '@/data/supabase-client': {
          getSupabaseClient: async () => ({
            auth: {
              async signInWithOtp(args) {
                otpCalls.push(args);
                return { error: otpError };
              },
            },
          }),
        },
      },
    });
    authValue = SupabaseAuthProvider({ children: null }).props.value;

    await authValue.requestMagicLink('reader@example.com', false);
    assert.equal(otpCalls[0].email, 'reader@example.com');
    assert.equal(otpCalls[0].options.shouldCreateUser, false);
    assert.equal(otpCalls[0].options.emailRedirectTo, 'https://links.example.test/auth/callback');

    otpError = { code: 'otp_disabled', message: 'Signups not allowed for otp', status: 422 };
    await authValue.requestMagicLink('new.parent@example.com', false);
    otpError = { message: 'Signup not allowed', status: 422 };
    await authValue.requestMagicLink('other.parent@example.com', false);
    assert.equal(otpCalls.length, 3, 'missing-account Log In still calls signInWithOtp and then resolves');
    assert.equal(otpCalls[1].options.shouldCreateUser, false);
    assert.equal(otpCalls[2].options.shouldCreateUser, false);

    otpError = { code: 'over_email_send_rate_limit', message: 'email rate limit exceeded', status: 429 };
    await assert.rejects(
      authValue.requestMagicLink('reader@example.com', false),
      (err) => err.authCode === 'rate-limit' && err.message === 'The sign-in link could not be sent' && !String(err.message).includes('@'),
    );
    otpError = { code: 'email_address_invalid', message: 'Unable to validate email address', status: 400 };
    await assert.rejects(
      authValue.requestMagicLink('not-an-email', false),
      (err) => err.authCode === 'invalid-email' && err.message === 'The sign-in link could not be sent',
    );
    otpError = { code: 'otp_disabled', message: 'Signups not allowed for otp', status: 422 };
    await assert.rejects(
      authValue.requestMagicLink('reader@example.com', true),
      (err) => err.authCode !== 'no-account' && err.authCode !== 'already-registered' && !/already registered/i.test(err.message),
    );
    assert.equal(otpCalls.at(-1).options.shouldCreateUser, true);
    if (hadDev) globalThis.__DEV__ = previousDev;
    else delete globalThis.__DEV__;
  }

  console.log('Readers UI rendered assertions passed.');
