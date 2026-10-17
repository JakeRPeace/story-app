import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Script, createContext } from 'node:vm';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'bookshelf-picker-'));
try {
  const stateSource = await readFile(new URL('../src/components/record/bookshelf-picker-state.ts', import.meta.url), 'utf8');
  const stateOutput = ts.transpileModule(stateSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  await writeFile(join(directory, 'bookshelf-picker-state.mjs'), stateOutput);
  const state = await import(pathToFileURL(join(directory, 'bookshelf-picker-state.mjs')));

  const shelves = [
    { id: 'shelf-a', name: "Bitsy's Bookshelf", viewerRole: 'reader' },
    { id: 'shelf-b', name: "Wren's Bookshelf", viewerRole: 'reader' },
    { id: 'shelf-parent', name: "Sample Parent's Bookshelf", viewerRole: 'parent' },
    { id: 'shelf-unassigned', name: 'Unassigned Bookshelf' },
  ];
  assert.deepEqual(state.initialBookshelfSelection(shelves, 'shelf-b'), ['shelf-b'],
    'the Bookshelf the Reader started from is selected by default');
  assert.deepEqual(state.initialBookshelfSelection(shelves, 'missing'), ['shelf-a'],
    'an unavailable starting id falls back to the first available Bookshelf');
  assert.deepEqual(state.filterActiveReaderBookshelves(shelves).map(shelf => shelf.id), ['shelf-a', 'shelf-b'],
    'only Bookshelves marked as active Reader memberships are shown');
  const eligibleBookshelves = state.filterActiveReaderBookshelves(shelves);

  const memberships = [
    { personId: 'reader-a', bookshelfId: 'shelf-a', status: 'active', role: 'reader' },
    { personId: 'reader-a', bookshelfId: 'shelf-b', status: 'pending', role: 'reader' },
    { personId: 'reader-a', bookshelfId: 'shelf-c', status: 'removed', role: 'reader' },
    { personId: 'reader-a', bookshelfId: 'shelf-d', status: 'active', role: 'parent' },
    { personId: 'reader-b', bookshelfId: 'shelf-a', status: 'active', role: 'reader' },
  ];
  assert.equal(state.isActiveReaderMember('reader-a', 'shelf-a', memberships), true);
  assert.equal(state.isActiveReaderMember('reader-a', 'shelf-b', memberships), false, 'pending membership is excluded');
  assert.equal(state.isActiveReaderMember('reader-a', 'shelf-c', memberships), false, 'removed membership is excluded');
  assert.equal(state.isActiveReaderMember('reader-a', 'shelf-d', memberships), false, 'Parent-only membership is excluded');
  assert.equal(state.isActiveReaderMember('reader-a', 'shelf-a', memberships.filter(item => item.personId !== 'reader-a')), false,
    'another Reader membership cannot grant access');

  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a'], 'shelf-a', eligibleBookshelves), ['shelf-a'],
    'the final selected Bookshelf cannot be unchecked');
  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a'], 'shelf-b', eligibleBookshelves), ['shelf-a', 'shelf-b']);
  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a', 'shelf-b'], 'shelf-b', eligibleBookshelves), ['shelf-a']);
  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a', 'shelf-b'], 'shelf-a', eligibleBookshelves, 'shelf-a'), ['shelf-a', 'shelf-b'],
    'the starting Bookshelf remains selected for its reservation');
  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a'], 'shelf-parent', eligibleBookshelves), ['shelf-a'],
    'a Bookshelf outside the Reader membership list cannot be selected');
  assert.equal(state.canPublishToBookshelves(['shelf-a', 'shelf-b'], 'shelf-a', eligibleBookshelves), true);
  assert.equal(state.canPublishToBookshelves(['shelf-b'], 'shelf-a', eligibleBookshelves), false,
    'publication requires the Bookshelf holding the upload reservation');
  assert.equal(state.shouldShowBookshelfPicker([shelves[0]]), false, 'one Bookshelf skips the picker');
  assert.equal(state.shouldShowBookshelfPicker(shelves.slice(0, 2)), true);

  const componentSource = await readFile(new URL('../src/components/record/bookshelf-picker.tsx', import.meta.url), 'utf8');
  const componentOutput = ts.transpileModule(componentSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const componentScript = new Script(`(function(require, exports) { ${componentOutput}\n})`, { filename: 'bookshelf-picker.tsx' });
  const theme = {
    FontFamily: { bodySemiBold: 'synthetic-body-semibold' },
    Palette: { card: '#fffdf7', cardBorder: '#e4dac6', green: '#e2e9d9', leafLine: '#738765', muted: '#6c6757', paper: '#faf6eb', sageButton: '#566b4a' },
    Radii: { lg: 14, md: 12 },
    SpacingScale: { md: 12, sm: 8, lg: 16, touchTarget: 44 },
  };
  const runtime = createContext({});
  const exports = {};
  componentScript.runInContext(runtime)((name) => {
    if (name === 'react-native') return { Pressable: 'Pressable', StyleSheet: { create: styles => styles }, View: 'View' };
    if (name === '@/constants/theme') return theme;
    if (name === '@/components/themed-text') return { ThemedText: 'ThemedText' };
    if (name === 'react/jsx-runtime') return {
      jsx: (type, props, key) => ({ type, props, key }),
      jsxs: (type, props, key) => ({ type, props, key }),
      Fragment: 'Fragment',
    };
    throw new Error(`Unexpected import ${name}`);
  }, exports);
  const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object'
    ? [value, ...nodes(value.props?.children)] : [];
  const toggled = [];
  const tree = exports.BookshelfPicker({
    bookshelves: shelves.slice(0, 2),
    selectedBookshelfIds: ['shelf-a', 'shelf-b'],
    startedBookshelfId: 'shelf-a',
    onToggle: id => toggled.push(id),
  });
  const renderedNodes = nodes(tree);
  assert.ok(renderedNodes.some(node => node.type === 'ThemedText' && node.props.children === 'Which Bookshelves should this Story go to?'));
  assert.ok(renderedNodes.some(node => node.type === 'ThemedText' && node.props.children === 'The starting Bookshelf stays selected. Choose at least one Bookshelf.'));
  const started = renderedNodes.find(node => node.props?.testID === 'bookshelf-checkbox-shelf-a');
  const sibling = renderedNodes.find(node => node.props?.testID === 'bookshelf-checkbox-shelf-b');
  assert.equal(started.props.accessibilityState.checked, true);
  assert.equal(started.props.accessibilityState.disabled, true);
  assert.equal(started.props.accessibilityRole, 'checkbox');
  assert.equal(sibling.props.accessibilityRole, 'checkbox');
  assert.equal(sibling.props.accessibilityState.checked, true);
  assert.equal(sibling.props.accessibilityState.disabled, false);
  const rowStyles = sibling.props.style({ pressed: false });
  assert.ok(rowStyles.some(style => style?.minHeight === 44), 'every checkbox row has at least a 44pt target');
  sibling.props.onPress();
  assert.deepEqual(toggled, ['shelf-b'], 'pressing a checkbox reports its Bookshelf id');

  console.log('Bookshelf picker state and accessible component tests passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
