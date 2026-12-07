import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTsModule } from './ts-test-loader.mjs';

const { storiesForChild } = loadTsModule('@/data/story-summary');
assert.equal(storiesForChild('Bitsy'), 'Stories for Bitsy');
assert.equal(storiesForChild('  Jack  '), 'Stories for Jack');
assert.equal(storiesForChild(''), 'Stories for this child');
assert.equal(storiesForChild(undefined), 'Stories for this child');

const StoryDate = ({ isoDate }) => ({ type: 'StoryDate', props: { isoDate } });
const useStoryDate = () => 'September 25, 2026';

function nodes(tree, found = []) {
  if (!tree || typeof tree !== 'object') return found;
  found.push(tree);
  const children = tree.props?.children;
  if (Array.isArray(children)) children.forEach((child) => nodes(child, found));
  else if (children) nodes(children, found);
  return found;
}

const { StoryCard } = loadTsModule('@/components/bookshelf/story-card', {
  stubs: {
    'expo-image': { Image: 'Image' },
    '@/components/bookshelf/story-date': { StoryDate },
    '@/components/garden/garden-artwork': { GardenArtwork: 'GardenArtwork' },
    '@/components/parent-setup/family-avatar-choice': { FamilyAvatarMark: 'FamilyAvatarMark' },
    '@/hooks/use-story-date': { useStoryDate },
  },
});
const story = {
  id: 'story-when-grandma-was-little',
  readerId: 'person-grandma',
  type: 'personal',
  title: 'A story about when you were little',
  readerName: 'Grandma',
  readerNameMissing: false,
  createdAt: '2026-09-25T16:00:00Z',
};

const parentCard = StoryCard({ story, bookshelfId: 'bookshelf-bitsy' });
const parentNodes = nodes(parentCard);
const parentText = parentNodes.flatMap((node) => {
  const value = node.props?.children;
  return typeof value === 'string' ? [value] : [];
});
const parentLabel = parentNodes.find((node) => typeof node.props?.accessibilityLabel === 'string')?.props.accessibilityLabel;
assert.ok(parentText.includes('Read by Grandma'), 'Parent cards keep Read by attribution');
assert.match(parentLabel, /read by Grandma/i);

const readerCard = StoryCard({ story, bookshelfId: 'bookshelf-bitsy', showReaderAttribution: false });
const readerNodes = nodes(readerCard);
const readerText = readerNodes.flatMap((node) => {
  const value = node.props?.children;
  return typeof value === 'string' ? [value] : [];
});
const readerLabel = readerNodes.find((node) => typeof node.props?.accessibilityLabel === 'string')?.props.accessibilityLabel;
assert.equal(readerText.includes('Read by Grandma'), false, 'Reader cards omit Read by attribution');
assert.doesNotMatch(readerLabel, /read by/i);
assert.ok(readerText.includes(story.title), 'Reader cards keep the title');
assert.ok(
  readerNodes.some((node) => node.type === StoryDate || node.props?.isoDate === story.createdAt),
  'Reader cards keep the date',
);

const { resolveBookshelfCapabilities } = loadTsModule('@/data/bookshelf-capabilities');
assert.deepEqual(
  resolveBookshelfCapabilities({ viewerRole: 'parent', ownerId: 'parent-1' }, { id: 'parent-1', role: 'parent' }),
  { canManage: true, canManageReaders: true, canViewAllStories: true, canRecordStory: true },
  'owning Parent gets full Bookshelf management and recording capabilities',
);
assert.deepEqual(
  resolveBookshelfCapabilities({ viewerRole: 'reader', ownerId: 'parent-1' }, { id: 'reader-1', role: 'parent' }),
  { canManage: false, canManageReaders: false, canViewAllStories: false, canRecordStory: true },
  'mixed account on an invited Bookshelf gets contributor capabilities only',
);
assert.deepEqual(
  resolveBookshelfCapabilities({ viewerRole: 'parent', ownerId: 'parent-1', recordable: false }, { id: 'other-parent', role: 'parent' }),
  { canManage: false, canManageReaders: false, canViewAllStories: true, canRecordStory: false },
  'non-owning Parent cannot manage or record',
);
assert.deepEqual(
  resolveBookshelfCapabilities(undefined, null),
  { canManage: false, canManageReaders: false, canViewAllStories: false, canRecordStory: false },
  'signed-out viewer has no capabilities',
);

const librarySource = await readFile(new URL('../src/components/bookshelf/library-screen.tsx', import.meta.url), 'utf8');
assert.match(librarySource, /resolveBookshelfCapabilities/);
assert.match(librarySource, /library-bookshelves/);
assert.match(librarySource, /library-owned-bookshelves/);
assert.match(librarySource, /library-invited-bookshelves/);
assert.match(librarySource, /library-account-button/);
assert.doesNotMatch(librarySource, /viewer\.role === 'reader'/);

const bookshelfSource = await readFile(new URL('../src/components/bookshelf/bookshelf-screen.tsx', import.meta.url), 'utf8');
assert.match(bookshelfSource, /resolveBookshelfCapabilities/);
assert.match(bookshelfSource, /showReaderAttribution=\{capabilities\.canViewAllStories\}/);
assert.match(bookshelfSource, /Your Stories for \$\{bookshelf\.childName\}/);
assert.match(bookshelfSource, /label="Record a Story"/);
assert.doesNotMatch(bookshelfSource, /viewer\.role === 'reader'/);
assert.doesNotMatch(bookshelfSource, />\s*Your Stories\s*</);

console.log('Reader bookshelf UI tests passed.');
