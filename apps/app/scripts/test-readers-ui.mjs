import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Module from 'node:module';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'readers-ui-'));
try {
  const source = await readFile(new URL('../src/components/readers/readers-helpers.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'readers-helpers.mjs');
  await writeFile(modulePath, outputText);
  const {
    getInitialSelectedBookshelfIds,
    invitationFlowMode,
    isReaderActionErrorForCard,
    isReadersFeatureEnabled,
    isReaderListLoading,
    shouldShowReaderEmptyState,
  } = await import(pathToFileURL(modulePath));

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

  const prefillSource = await readFile(new URL('../src/data/invite-prefill.ts', import.meta.url), 'utf8');
  const prefillPath = join(directory, 'prefill.mjs');
  await writeFile(prefillPath, ts.transpileModule(prefillSource, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText);
  const { setInvitePrefill, peekInvitePrefill, consumeInvitePrefill, clearInvitePrefills } = await import(pathToFileURL(prefillPath));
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
  const screenPath = new URL('../src/components/readers/readers-screen.tsx', import.meta.url);
  const screenJs = ts.transpileModule(screen, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  let slots = [];
  let cursor = 0;
  const reactStub = { useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], (value) => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; } };
  const jsxRuntime = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
  const runtimeRequire = Module.createRequire(import.meta.url);
  const native = { View: 'View', StyleSheet: { create: (value) => value }, Pressable: 'Pressable', ScrollView: 'ScrollView' };
  const text = ({ children, ...props }) => ({ type: 'Text', props: { ...props, children } });
  const ui = {
    ReaderAccessMessage: ({ children }) => children,
    ReaderCard: ({ children }) => ({ type: 'View', props: { children } }), ReaderNotice: ({ children }) => ({ type: 'View', props: { children } }),
    ReaderPageHeading: () => null, ReaderSectionHeading: ({ children }) => text({ children }), ReadersPage: ({ children }) => ({ type: 'View', props: { children } }),
    readersUiStyles: { section: {}, actionRow: {} },
  };
  const realLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'react') return reactStub;
    if (request === 'react/jsx-runtime') return jsxRuntime;
    if (request === 'react-native') return native;
    if (request === '@/components/navigation/header-back-button') return { HeaderBackButton: 'HeaderBackButton' };
    if (request === '@/components/themed-text') return { ThemedText: text };
    if (request === '@/data/reader-invitation-repository') return {};
    if (request === '@/constants/theme') return { Palette: {}, FontFamily: {}, Radii: {}, Shadows: {}, SpacingScale: {} };
    if (request === './readers-helpers') return { isReaderActionErrorForCard: () => false, shouldShowReaderEmptyState: () => false };
    if (request === './readers-ui') return ui;
    return realLoad.call(this, request, parent, isMain);
  };
  let rendered;
  try {
    const uiSource = await readFile(new URL('../src/components/readers/readers-ui.tsx', import.meta.url), 'utf8');
    const uiCompiled = new Module('readers-ui-test');
    uiCompiled.filename = screenPath.pathname;
    uiCompiled.paths = Module._nodeModulePaths(new URL('../', import.meta.url).pathname);
    uiCompiled._compile(ts.transpileModule(uiSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, uiCompiled.filename);
    ui.ReaderActionButton = uiCompiled.exports.ReaderActionButton;
    const compiled = new Module(screenPath.pathname);
    compiled.filename = screenPath.pathname;
    compiled.paths = Module._nodeModulePaths(new URL('../', import.meta.url).pathname);
    compiled._compile(screenJs, screenPath.pathname);
    const ReadersScreen = compiled.exports.ReadersScreen;
    const row = (id, status) => ({ id, status, email: `${id}@example.com`, displayName: id, storyCount: 0 });
    const data = [row('reader:r4', 'active'), row('reader-b', 'active'), row('inv-p1', 'pending'), row('invite-b', 'pending'), row('invite-old', 'expired'), row('invite-declined', 'declined'), row('invite-removed', 'removed'), row('reader:a', 'active'), row('reader?a', 'active')];
    const calls = [];
    const props = { access: 'parent', available: true, readers: data, loading: false, canRetryListLoad: false, onBack() {}, onInvite() {}, onRetry() {}, onCancel(row) { calls.push(['cancel', row]); }, onResend(row) { calls.push(['resend', row]); }, onInviteAgain(row) { calls.push(['again', row]); }, onRemove(row) { calls.push(['remove', row]); }, onViewStories() {} };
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
    const expected = ['readers-row-active-action-reader-r4', 'readers-row-active-action-reader-b', 'readers-row-pending-action-inv-p1', 'readers-row-pending-action-invite-b', 'readers-row-expired-action-invite-old'];
    let nodes = all();
    for (const id of expected) assert.ok(nodes.some((n) => n.props?.testID === id && n.props?.accessibilityRole === 'button' && typeof n.props?.onPress === 'function'), `${id} is on a pressable button`);
    const ids = nodes.map((n) => n.props?.testID).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, 'all rendered testIDs are unique');
    assert.ok(!ids.some((id) => /^readers-row-(active|pending|expired)-action$/.test(id)), 'action row container has no status action testID');
    const invoke = (id) => { const target = all().find((n) => n.props?.testID === id); assert.ok(target && typeof target.props.onPress === 'function', `${id} is pressable`); target.props.onPress(); render(); };
    invoke(expected[0]);
    for (const id of ['readers-row-active-keep', 'readers-row-active-confirm-remove']) assert.ok(all().some((n) => n.props?.testID === id && n.props?.accessibilityRole === 'button' && typeof n.props?.onPress === 'function'), `${id} renders on a pressable`);
    invoke('readers-row-active-confirm-remove');
    invoke(expected[2]);
    for (const id of ['readers-row-pending-keep', 'readers-row-pending-confirm-cancel']) assert.ok(all().some((n) => n.props?.testID === id && n.props?.accessibilityRole === 'button' && typeof n.props?.onPress === 'function'), `${id} renders on a pressable`);
    invoke('readers-row-pending-confirm-cancel');
    invoke('readers-row-pending-resend-invite-b');
    invoke(expected[4]);
    invoke('readers-row-declined-action-invite-declined');
    invoke('readers-row-removed-action-invite-removed');
    assert.deepEqual(calls, [['remove', data[0]], ['cancel', data[2]], ['resend', data[3]], ['again', data[4]], ['again', data[5]], ['again', data[6]]]);
    assert.equal(ids.filter((id) => /^readers-row-active-action-reader-a-/.test(id)).length, 2);
    assert.ok(ids.includes('view-reader-stories-reader-r4'));
    assert.ok(ids.includes('readers-row-pending-resend-inv-p1'));
    props.readers = [...data].reverse(); render();
    assert.deepEqual(all().map((n) => n.props?.testID).filter((id) => id && /^readers-row-active-action-reader-a-/.test(id)).sort(), ids.filter((id) => /^readers-row-active-action-reader-a-/.test(id)).sort());
  } finally { Module._load = realLoad; }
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
    const previousLoad = Module._load;
    const previousFlag = process.env.EXPO_PUBLIC_READERS;
    let effectQueue = [], shelfCalls = 0, listCalls = 0, failNextListCall = false;
    const routeReact = { ...reactStub, useRef: (value) => ({ current: value }), useCallback: (fn) => fn, useEffect: (fn) => effectQueue.push(fn) };
    const asyncLoadSource = await readFile(new URL('../src/hooks/use-async-load.ts', import.meta.url), 'utf8');
    let asyncLoadExports;
    Module._load = function (request, parent, isMain) {
      if (request === 'react') return routeReact;
      if (request === 'react/jsx-runtime') return jsxRuntime;
      if (request === 'expo-router') return { Stack: { Screen: 'Screen' }, router: {}, useLocalSearchParams: () => ({ id: 'shelf-a' }) };
      if (request === '@/auth/auth-provider') return { useAuth: () => ({ provider: 'supabase', status: 'signed-in', session: {} }) };
      if (request === '@/auth/story-viewer') return { resolveStoryViewer: () => ({ id: 'parent-a', role: 'parent' }) };
      if (request === '@/components/navigation/header-back-button') return { HeaderBackButton: 'HeaderBackButton' };
      if (request === '@/components/readers/readers-helpers') return { isReadersFeatureEnabled, isReaderListLoading };
      if (request === '@/components/readers/readers-screen') return { ReadersScreen: 'ReadersScreen' };
      if (request === '@/components/readers/readers-ui') return { ReadersUnavailableScreen: 'ReadersUnavailableScreen' };
      if (request === '@/data/invite-prefill') return { setInvitePrefill() {} };
      if (request === '@/data') return { storyRepository: { getBookshelf() { shelfCalls++; return Promise.resolve({}); } } };
      if (request === '@/hooks/use-async-load') {
        if (!asyncLoadExports) {
          const hookModule = new Module('use-async-load-test');
          hookModule._compile(ts.transpileModule(asyncLoadSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, 'use-async-load-test');
          asyncLoadExports = hookModule.exports;
        }
        return asyncLoadExports;
      }
      if (request === '@/data/reader-invitation-repository') return { readerInvitationRepository: { available: true, async listForBookshelf() {
        listCalls++;
        if (failNextListCall) { failNextListCall = false; throw new Error('synthetic list failure'); }
        return [{ id: 'reader-a', email: 'reader@example.com', status: 'active' }];
      } } };
      return previousLoad.call(this, request, parent, isMain);
    };
    try {
      const routeModule = new Module('readers-route-test');
      routeModule._compile(ts.transpileModule(route, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, 'readers-route-test');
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
        routeModule.exports.default();
        effectQueue.forEach((effect) => effect());
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(shelfCalls, flag === 'on' ? 1 : 0);
        assert.equal(listCalls, flag === 'on' ? 1 : 0);
        if (flag === 'on') {
          cursor = 0; effectQueue = [];
          const failedScreen = findNode(routeModule.exports.default(), 'ReadersScreen');
          assert.equal(failedScreen.props.loading, false, 'failed current Bookshelf load no longer appears to be pending');
          assert.equal(failedScreen.props.canRetryListLoad, true, 'failed current Bookshelf load enables retry');
          assert.equal(failedScreen.props.error, 'Check your connection, then try again. No access was changed.');

          failedScreen.props.onRetry();
          await new Promise((resolve) => setImmediate(resolve));
          cursor = 0; effectQueue = [];
          const retriedScreen = findNode(routeModule.exports.default(), 'ReadersScreen');
          assert.equal(listCalls, 2, 'retry makes exactly one additional Bookshelf list request');
          assert.equal(retriedScreen.props.loading, false);
          assert.equal(retriedScreen.props.canRetryListLoad, false);
          assert.equal(retriedScreen.props.readers.length, 1, 'successful retry renders the returned Reader row');
        }
      }
    } finally {
      if (previousFlag === undefined) delete process.env.EXPO_PUBLIC_READERS; else process.env.EXPO_PUBLIC_READERS = previousFlag;
      Module._load = previousLoad;
    }
  }

  // Exercise the rendered account control after a rejected sign-out.
  {
    slots = []; cursor = 0;
    const accountSource = await readFile(new URL('../src/components/auth/preview-account-access.tsx', import.meta.url), 'utf8');
    const previousLoad = Module._load;
    let attempts = 0;
    Module._load = function (request, parent, isMain) {
      if (request === 'react') return reactStub;
      if (request === 'react/jsx-runtime') return jsxRuntime;
      if (request === 'react-native') return native;
      if (request === '@/auth/auth-provider') return { useAuth: () => ({ provider: 'supabase', status: 'signed-in', session: { identity: {} }, signOut: async () => { attempts++; throw new Error(); } }) };
      if (request === '@/components/navigation/header-back-button') return { HeaderBackButton: 'HeaderBackButton' };
      if (request === '@/components/player/player-buttons') return { PlayerButton: 'Button' };
      if (request === '@/components/themed-text') return { ThemedText: 'Text' };
      if (request === '@/components/parent-setup/family-avatar-choice') return { FamilyAvatarMark: 'Avatar' };
      if (request === '@/constants/theme') return { FontFamily: {}, Palette: {}, Radii: {}, SpacingScale: {} };
      return previousLoad.call(this, request, parent, isMain);
    };
    try {
      const accountModule = new Module('account-test');
      accountModule._compile(ts.transpileModule(accountSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, 'account-test');
      const walkAccount = (node, nodes = []) => { if (Array.isArray(node)) node.forEach((n) => walkAccount(n, nodes)); else if (node && typeof node === 'object') { nodes.push(node); walkAccount(node.props?.children, nodes); } return nodes; };
      const renderAccount = () => { cursor = 0; return walkAccount(accountModule.exports.PreviewAccountAccess()); };
      renderAccount().find((node) => node.props?.label === 'Sign out').props.onPress();
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(attempts, 1);
      assert.ok(renderAccount().some((node) => node.props?.children === 'We couldn’t sign you out. Try again.'));
    } finally { Module._load = previousLoad; }
  }

  console.log('Readers UI rendered assertions passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
