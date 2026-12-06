import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';
import ts from 'typescript';

const summarySource = await readFile(new URL('../src/data/story-summary.ts', import.meta.url), 'utf8');
const summaryExports = {};
new Script(`(function(exports) { ${ts.transpileModule(summarySource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText}\n})`).runInContext(createContext({}))(summaryExports);

const { storiesForChild } = summaryExports;
assert.equal(storiesForChild('Bitsy'), 'Stories for Bitsy');
assert.equal(storiesForChild('  Jack  '), 'Stories for Jack');
assert.equal(storiesForChild(''), 'Stories for this child');
assert.equal(storiesForChild(undefined), 'Stories for this child');

const jsx = (type, props) => ({ type, props });
const uiHost = {
  jsx,
  jsxs: jsx,
  StyleSheet: { create: (styles) => styles, absoluteFill: {} },
  Palette: {},
  SpacingScale: {},
  FontFamily: {},
  Radii: {},
  Shadows: {},
  View: 'View',
  ThemedView: 'ThemedView',
  ThemedText: 'ThemedText',
  Link: 'Link',
  Image: 'Image',
  Pressable: 'Pressable',
  GardenArtwork: 'GardenArtwork',
  FamilyAvatarMark: 'FamilyAvatarMark',
  StoryDate: ({ isoDate }) => ({ type: 'StoryDate', props: { isoDate } }),
  useStoryDate: () => 'September 25, 2026',
};

function nodes(tree, found = []) {
  if (!tree || typeof tree !== 'object') return found;
  found.push(tree);
  const children = tree.props?.children;
  if (Array.isArray(children)) children.forEach((child) => nodes(child, found));
  else if (children) nodes(children, found);
  return found;
}

const storyCardSource = await readFile(new URL('../src/components/bookshelf/story-card.tsx', import.meta.url), 'utf8');
const storyCardExports = {};
new Script(`(function(require, exports) { ${ts.transpileModule(storyCardSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText}\n})`).runInContext(createContext({}))((request) => {
  if (request === 'react' || request === 'react/jsx-runtime') return uiHost;
  if (request === 'react-native') return uiHost;
  if (request === 'expo-image') return uiHost;
  if (request === 'expo-router') return uiHost;
  if (request === '@/components/bookshelf/story-date') return { StoryDate: uiHost.StoryDate };
  if (request === '@/components/garden/garden-artwork') return { GardenArtwork: uiHost.GardenArtwork };
  if (request === '@/components/parent-setup/family-avatar-choice') return { FamilyAvatarMark: uiHost.FamilyAvatarMark };
  if (request === '@/components/themed-text') return { ThemedText: uiHost.ThemedText };
  if (request === '@/components/themed-view') return { ThemedView: uiHost.ThemedView };
  if (request === '@/constants/theme') return uiHost;
  if (request === '@/hooks/use-story-date') return { useStoryDate: uiHost.useStoryDate };
  throw new Error(`Unexpected require: ${request}`);
}, storyCardExports);

const { StoryCard } = storyCardExports;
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
  readerNodes.some((node) => node.type === uiHost.StoryDate || node.props?.isoDate === story.createdAt),
  'Reader cards keep the date',
);

const librarySource = await readFile(new URL('../src/components/bookshelf/library-screen.tsx', import.meta.url), 'utf8');
assert.match(librarySource, /reader-library-by-child/);
assert.match(librarySource, /storiesForChild/);
assert.match(librarySource, /showReaderAttribution=\{false\}/);
assert.match(librarySource, /viewer\.role === 'reader'/);

const bookshelfSource = await readFile(new URL('../src/components/bookshelf/bookshelf-screen.tsx', import.meta.url), 'utf8');
assert.match(bookshelfSource, /storiesForChild\(bookshelf\.childName\)/);
assert.match(bookshelfSource, /showReaderAttribution=\{viewer\.role === 'parent'\}/);
assert.doesNotMatch(bookshelfSource, />\s*Your Stories\s*</);

console.log('Reader bookshelf UI tests passed.');
