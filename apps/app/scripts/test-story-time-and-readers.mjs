import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createTsTestLoader, DEFAULT_STUBS, loadTsModule } from './ts-test-loader.mjs';

const walk = (node, acc = []) => {
  if (Array.isArray(node)) node.forEach((child) => walk(child, acc));
  else if (node && typeof node === 'object') {
    acc.push(node);
    walk(node.props?.children, acc);
  }
  return acc;
};

const resolve = (node) => {
  if (Array.isArray(node)) return node.map(resolve);
  if (!node || typeof node !== 'object') return node;
  if (typeof node.type === 'function') return resolve(node.type(node.props));
  if (node.props?.children !== undefined) {
    return { ...node, props: { ...node.props, children: resolve(node.props.children) } };
  }
  return node;
};

// 1. Seen-story state: own recordings are never New; other Readers' Stories clear on markStorySeen.
{
  const store = new Map();
  const asyncStorage = {
    async getItem(key) { return store.has(key) ? store.get(key) : null; },
    async setItem(key, value) { store.set(key, value); },
  };
  const seen = loadTsModule('@/data/story-seen-state', {
    stubs: { '@react-native-async-storage/async-storage': { __esModule: true, default: asyncStorage } },
  });
  const viewerId = 'viewer-parent-a';
  const ownStory = { id: 'story-own', readerId: viewerId };
  const otherStory = { id: 'story-other', readerId: 'reader-grandma' };
  const thirdStory = { id: 'story-third', readerId: 'reader-aunt' };

  assert.equal(seen.isStoryNewForViewer(ownStory, viewerId, seen.EMPTY_SEEN_STORIES), false);
  assert.equal(seen.isStoryNewForViewer(otherStory, viewerId, seen.EMPTY_SEEN_STORIES), true);
  assert.equal(seen.countNewStoriesForViewer([ownStory, otherStory, thirdStory], viewerId, seen.EMPTY_SEEN_STORIES), 2);
  assert.equal(seen.countNewStoriesForViewer([otherStory], undefined, seen.EMPTY_SEEN_STORIES), 0);

  await seen.markStorySeen(viewerId, otherStory.id, asyncStorage);
  assert.equal(seen.getCachedSeenStoryIds(viewerId)[otherStory.id], true, 'in-memory cache updates immediately');
  assert.equal(seen.countNewStoriesForViewer([ownStory, otherStory, thirdStory], viewerId, seen.getCachedSeenStoryIds(viewerId)), 1);

  const loaded = await seen.loadSeenStoryIds(viewerId, asyncStorage);
  assert.equal(loaded[otherStory.id], true, 'seen IDs persist across reloads');
  assert.equal(loaded[thirdStory.id], undefined);

  // Corrupt storage and missing methods fail closed without throwing.
  store.set(`storytime.seenStories.v1.${viewerId}`, '{not-json');
  const fromCorrupt = await seen.loadSeenStoryIds(viewerId, asyncStorage);
  assert.equal(fromCorrupt[otherStory.id], true, 'cached seen state survives corrupt storage reads');
  assert.deepEqual(await seen.loadSeenStoryIds('viewer-missing-storage', {}), {});

  // Only IDs are persisted, capped at 500 entries.
  const manyViewer = 'viewer-cap-check';
  store.set(`storytime.seenStories.v1.${manyViewer}`, JSON.stringify(Array.from({ length: 505 }, (_, i) => `s-${i}`)));
  const capped = await seen.loadSeenStoryIds(manyViewer, asyncStorage);
  assert.equal(Object.keys(capped).length, 500);
  assert.equal(capped['s-0'], undefined);
  assert.equal(capped['s-504'], true);
}

// 2. Supabase listBookshelves counts active invited Readers plus an owning Parent who has recorded a Story.
{
  const parentId = 'parent-owner-1';
  const invitedId = 'reader-invited-1';
  const shelfId = 'shelf-clover';
  let mockLinks = [];
  let mockMembers = [];
  const client = {
    from(table) {
      return {
        select() { return this; },
        order() { return this; },
        async is() { return { data: mockLinks, error: null }; },
        then(onFulfilled) {
          if (table === 'bookshelves') {
            return Promise.resolve({
              data: [{ id: shelfId, owner_id: parentId, child_name: 'Clover', child: { id: 'child-1', name: 'Clover' } }],
              error: null,
            }).then(onFulfilled);
          }
          if (table === 'bookshelf_members') {
            return Promise.resolve({ data: mockMembers, error: null }).then(onFulfilled);
          }
          return Promise.resolve({ data: [], error: null }).then(onFulfilled);
        },
      };
    },
  };
  const { supabaseStoryRepository } = createTsTestLoader({
    stubs: {
      '@/data/supabase-client': { async getSupabaseClient() { return client; } },
      '@/data/hosted-preview': { assertHostedMediaSource() {} },
      '@/data/mux-upload': { muxUploader: { async createUpload() { throw new Error('unused'); } } },
    },
  }).load('@/data/supabase-story-repository');

  // 0 Stories, 0 invited Readers -> 0
  mockLinks = [];
  mockMembers = [{ bookshelf_id: shelfId, user_id: parentId, role: 'parent', status: 'active' }];
  let [shelf] = await supabaseStoryRepository.listBookshelves({ id: parentId, role: 'parent' });
  assert.equal(shelf.readerCount, 0);

  // 1 own Story, 0 invited Readers -> 1
  mockLinks = [{ bookshelf_id: shelfId, stories: { id: 'st-1', created_by: parentId } }];
  [shelf] = await supabaseStoryRepository.listBookshelves({ id: parentId, role: 'parent' });
  assert.equal(shelf.readerCount, 1);

  // 1 own Story + 1 invited active Reader -> 2
  mockMembers = [
    { bookshelf_id: shelfId, user_id: parentId, role: 'parent', status: 'active' },
    { bookshelf_id: shelfId, user_id: invitedId, role: 'reader', status: 'active' },
  ];
  [shelf] = await supabaseStoryRepository.listBookshelves({ id: parentId, role: 'parent' });
  assert.equal(shelf.readerCount, 2);

  // 0 own Stories + 1 invited active Reader (with a Story) -> 1 (no double-count)
  mockLinks = [{ bookshelf_id: shelfId, stories: { id: 'st-2', created_by: invitedId } }];
  [shelf] = await supabaseStoryRepository.listBookshelves({ id: parentId, role: 'parent' });
  assert.equal(shelf.readerCount, 1);
}

// 3. ReadersScreen shows the owning Parent ("You") at the top of Active Readers without Remove Reader.
{
  const text = ({ children, ...props }) => ({ type: 'Text', props: { ...props, children } });
  const ui = {
    ReaderAccessMessage: ({ children }) => children,
    ReaderCard: ({ children }) => ({ type: 'View', props: { children } }),
    ReaderNotice: ({ children }) => ({ type: 'View', props: { children } }),
    ReaderPageHeading: () => null,
    ReaderSectionHeading: ({ children }) => text({ children }),
    ReadersPage: ({ children }) => ({ type: 'View', props: { children } }),
    ReaderActionButton: ({ label, testID, onPress }) => ({ type: 'Button', props: { label, testID, onPress, accessibilityRole: 'button' } }),
    readersUiStyles: { section: {}, statusRow: {}, readerName: {}, statusPill: {}, statusPillText: {}, actionRow: {} },
  };
  const { ReadersScreen } = loadTsModule('@/components/readers/readers-screen', {
    stubs: {
      react: DEFAULT_STUBS.react,
      '@/components/themed-text': { ThemedText: text },
      '@/data/reader-invitation-repository': {},
      '@/components/readers/readers-helpers': { isReaderActionErrorForCard: () => false, shouldShowReaderEmptyState: () => true },
      '@/components/readers/readers-ui': ui,
    },
  });
  let ownerStoriesClicked = 0;
  const rendered = walk(resolve(ReadersScreen({
    access: 'parent',
    childName: 'Clover',
    available: true,
    readers: [],
    ownerReader: { id: 'parent-1', displayName: 'Sample Parent', storyCount: 1 },
    loading: false,
    canRetryListLoad: false,
    onBack() {},
    onInvite() {},
    onRetry() {},
    onCancel() {},
    onResend() {},
    onInviteAgain() {},
    onRemove() {},
    onViewStories() {},
    onViewOwnerStories() { ownerStoriesClicked += 1; },
  })));
  assert.ok(rendered.some((n) => n.props?.children === 'Sample Parent (You)'));
  assert.ok(rendered.some((n) => n.props?.children === 'Parent'));
  assert.ok(rendered.some((n) => Array.isArray(n.props?.children) && n.props.children.join('') === '1 Story'));
  const viewOwn = rendered.find((n) => n.props?.testID === 'view-owner-stories');
  assert.ok(viewOwn);
  viewOwn.props.onPress();
  assert.equal(ownerStoriesClicked, 1);
  assert.equal(rendered.some((n) => n.props?.label === 'Remove Reader'), false, 'owner card cannot be removed');
  assert.ok(rendered.some((n) => n.props?.children === 'Who’s reading to Clover?'), 'invite prompt stays visible');

  const errorRendered = walk(resolve(ReadersScreen({
    access: 'parent',
    childName: 'Clover',
    available: true,
    readers: [],
    ownerReader: { id: 'parent-1', displayName: 'Sample Parent', storyCount: 1 },
    loading: false,
    error: 'List failed',
    canRetryListLoad: true,
    onBack() {},
    onInvite() {},
    onRetry() {},
    onCancel() {},
    onResend() {},
    onInviteAgain() {},
    onRemove() {},
    onViewStories() {},
    onViewOwnerStories() {},
  })));
  assert.equal(errorRendered.some((n) => n.props?.testID === 'view-owner-stories'), false, 'list errors hide owner card');
}

// 4. StoryTimeView links with storyTime: '1' and exposes hold-to-exit lock control.
{
  const { StoryTimeView } = loadTsModule('@/components/bookshelf/story-time-view', {
    stubs: {
      '@/components/bookshelf/story-card': { StoryCover: 'StoryCover', ReaderAvatar: 'ReaderAvatar' },
      '@/components/ui/motion': { MotionView: 'MotionView', StoryReveal: 'StoryReveal', usePressSpring: () => ({ onPressIn() {}, onPressOut() {}, animatedStyle: undefined }) },
    },
  });
  const nodes = walk(resolve(StoryTimeView({
    bookshelfId: 'shelf-clover',
    childName: 'Clover',
    stories: [{ id: 'story-1', readerId: 'reader-1', type: 'book-reading', title: 'Peter Rabbit', readerName: 'Grandma Mae', readerNameMissing: false, createdAt: '2026-12-20T12:00:00Z' }],
    newStoryIds: { 'story-1': true },
    onExit() {},
  })));
  assert.ok(nodes.some((n) => n.props?.children === 'Clover’s Story Time'));
  assert.ok(nodes.some((n) => n.props?.children === 'Tap a Story to watch & listen'));
  const storyLink = nodes.find((n) => n.type === 'Link');
  assert.deepEqual(storyLink.props.href, {
    pathname: '/story/[id]',
    params: { id: 'story-1', bookshelfId: 'shelf-clover', storyTime: '1' },
  });
  assert.ok(nodes.some((n) => n.props?.testID === 'story-time-exit-hold' && n.props?.accessibilityRole === 'button'));
}

// 5. Route/screen wiring checks for Story Time guards.
{
  const bookshelfScreen = await readFile(new URL('../src/components/bookshelf/bookshelf-screen.tsx', import.meta.url), 'utf8');
  const bookshelfRoute = await readFile(new URL('../src/app/bookshelf/[id].tsx', import.meta.url), 'utf8');
  const storyRoute = await readFile(new URL('../src/app/story/[id].tsx', import.meta.url), 'utf8');
  assert.match(bookshelfScreen, /testID="bookshelf-mode-adult"/);
  assert.match(bookshelfScreen, /testID="bookshelf-mode-story-time"/);
  assert.match(bookshelfRoute, /usePreventRemove\(storyTime/);
  assert.match(storyRoute, /const isStoryTime = storyTime === '1'/);
  assert.match(storyRoute, /!isStoryTime && Boolean\(viewer && story\?\.titleEditable/);
  assert.match(storyRoute, /!isStoryTime && Boolean\(viewer && bookshelf && story/);
}

console.log('Story Time, seen-story badges, and Parent-as-Reader tests passed.');
