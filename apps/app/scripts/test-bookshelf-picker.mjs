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
    { id: 'shelf-other-parent', name: 'Other Parent Bookshelf', viewerRole: 'parent', recordable: false },
  ];
  assert.deepEqual(state.initialBookshelfSelection(shelves, 'shelf-b'), ['shelf-b'],
    'the Bookshelf the Reader started from is selected by default');
  assert.deepEqual(state.initialBookshelfSelection(shelves, 'missing'), [],
    'an unavailable starting id does not choose a recipient');
  assert.deepEqual(state.filterActiveReaderBookshelves(shelves).map(shelf => shelf.id), ['shelf-a', 'shelf-b', 'shelf-parent'],
    'active Readers and owned Parent Bookshelves are shown');
  const eligibleBookshelves = state.filterActiveReaderBookshelves(shelves);
  assert.deepEqual(state.restoreBookshelfSelection(['shelf-b', 'shelf-old'], eligibleBookshelves, 'shelf-a'), ['shelf-b'],
    'restored selection drops Bookshelves that are no longer active Reader memberships');
  assert.deepEqual(state.restoreBookshelfSelection(['shelf-old'], eligibleBookshelves, 'shelf-a'), [],
    'restored selection does not fall back to the starting Bookshelf when no saved id remains eligible');

  assert.deepEqual(state.initialBookshelfSelection(eligibleBookshelves), [], 'general entry has no multiple-shelf preselection');
  assert.deepEqual(state.initialBookshelfSelection([shelves[0]]), ['shelf-a'], 'one eligible shelf is preselected');
  assert.deepEqual(state.restoreBookshelfSelection([], eligibleBookshelves, 'shelf-a'), [], 'an explicit empty pick is preserved');
  assert.equal(state.canPublishToBookshelves(['shelf-b'], eligibleBookshelves, 'shelf-old'), false, 'a lost reserved shelf blocks publishing');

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
  assert.equal(state.isActiveReaderMember('reader-a', 'shelf-a', memberships.map(item => ({ ...item, role: undefined }))), false,
    'a missing membership role fails closed');
  assert.equal(state.isActiveReaderMember('reader-a', 'shelf-a', memberships.filter(item => item.personId !== 'reader-a')), false,
    'another Reader membership cannot grant access');

  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a'], 'shelf-a', eligibleBookshelves), [],
    'the final selection can be cleared before publishing');
  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a'], 'shelf-b', eligibleBookshelves), ['shelf-a', 'shelf-b']);
  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a', 'shelf-b'], 'shelf-b', eligibleBookshelves), ['shelf-a']);
  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a', 'shelf-b'], 'shelf-a', eligibleBookshelves), ['shelf-b'],
    'the starting Bookshelf can be unchecked when another remains selected');
  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a'], 'shelf-unassigned', eligibleBookshelves), ['shelf-a'],
    'a Bookshelf outside the Reader membership list cannot be selected');
  assert.deepEqual(state.toggleBookshelfSelection(['shelf-a', 'shelf-b'], 'shelf-a', eligibleBookshelves, 'shelf-a'), ['shelf-a', 'shelf-b'],
    'the reserved primary Bookshelf cannot be unchecked');
  assert.deepEqual(state.toggleBookshelfSelection(['shelf-b'], 'shelf-a', eligibleBookshelves, 'shelf-a'), ['shelf-a', 'shelf-b'],
    'a reserved primary is restored into the selection before processing toggles');
  assert.equal(state.canPublishToBookshelves(['shelf-a', 'shelf-b'], eligibleBookshelves), true);
  assert.equal(state.canPublishToBookshelves(['shelf-b'], eligibleBookshelves), true,
    'publication can omit the starting Bookshelf');
  assert.equal(state.canPublishToBookshelves([], eligibleBookshelves), false,
    'publication is disabled when no Bookshelf is selected');
  const displayOrderedShelves = [{ id: 'shelf-a' }, { id: 'shelf-b' }, { id: 'shelf-c' }];
  assert.equal(state.primaryBookshelfId(['shelf-c', 'shelf-a'], 'shelf-a', displayOrderedShelves), 'shelf-a',
    'the starting Bookshelf is primary when it is selected');
  assert.equal(state.primaryBookshelfId(['shelf-c', 'shelf-a'], 'shelf-a', displayOrderedShelves, 'shelf-c'), 'shelf-c',
    'the reserved Bookshelf remains primary after selection order changes');
  assert.equal(state.primaryBookshelfId(['shelf-c', 'shelf-b'], 'shelf-a', displayOrderedShelves), 'shelf-b',
    'otherwise the first selected Bookshelf in display order is primary');
  assert.equal(state.primaryBookshelfId([], 'shelf-a', displayOrderedShelves), undefined);
  assert.equal(state.shouldShowBookshelfPicker([shelves[0]]), true, 'one Bookshelf still shows the picker');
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
    if (name === 'react-native') return { TouchableOpacity: 'TouchableOpacity', StyleSheet: { create: styles => styles }, View: 'View' };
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
    onToggle: id => toggled.push(id),
  });
  const renderedNodes = nodes(tree);
  assert.ok(renderedNodes.some(node => node.type === 'ThemedText' && node.props.children === 'Which Bookshelves should this Story go to?'));
  assert.ok(renderedNodes.some(node => node.type === 'ThemedText' && node.props.children === 'Choose at least one Bookshelf.'));
  const started = renderedNodes.find(node => node.props?.testID === 'bookshelf-checkbox-shelf-a');
  const sibling = renderedNodes.find(node => node.props?.testID === 'bookshelf-checkbox-shelf-b');
  assert.equal(started.props.accessibilityState.checked, true);
  assert.equal(started.props.accessibilityState.disabled, false,
    'the checked starting Bookshelf remains toggleable while another is selected');
  assert.equal(started.props.accessibilityHint, undefined);
  assert.equal(started.props.accessibilityRole, 'checkbox');
  assert.equal(sibling.props.accessibilityRole, 'checkbox');
  assert.equal(sibling.props.accessibilityState.checked, true);
  assert.equal(sibling.props.accessibilityState.disabled, false);
  const rowStyles = sibling.props.style;
  assert.ok(rowStyles.some(style => style?.minHeight === 44), 'every checkbox row has at least a 44pt target');
  sibling.props.onPress();
  assert.deepEqual(toggled, ['shelf-b'], 'pressing a checkbox reports its Bookshelf id');

  const lastTree = exports.BookshelfPicker({
    bookshelves: shelves.slice(0, 2),
    selectedBookshelfIds: ['shelf-a'],
    onToggle: id => toggled.push(id),
  });
  const lastChecked = nodes(lastTree).find(node => node.props?.testID === 'bookshelf-checkbox-shelf-a');
  assert.equal(lastChecked.props.accessibilityState.disabled, false);
  assert.equal(lastChecked.props['aria-disabled'], undefined);
  assert.equal(lastChecked.props.accessibilityHint, undefined);
  assert.equal(lastChecked.props.disabled, undefined, 'the last checked box stays focusable');
  const lockedBeforePress = [...toggled];
  lastChecked.props.onPress();
  assert.deepEqual(toggled, [...lockedBeforePress, 'shelf-a'], 'the last choice can be cleared');

  const reservedTree = exports.BookshelfPicker({
    bookshelves: shelves.slice(0, 2),
    selectedBookshelfIds: ['shelf-a', 'shelf-b'],
    reservedBookshelfId: 'shelf-b',
    onToggle: id => toggled.push(id),
  });
  const reservedNodes = nodes(reservedTree);
  const reserved = reservedNodes.find(node => node.props?.testID === 'bookshelf-checkbox-shelf-b');
  assert.equal(reserved.props.accessibilityState.checked, true);
  assert.equal(reserved.props.accessibilityState.disabled, true);
  assert.equal(reserved.props['aria-disabled'], true);
  assert.equal(reserved.props.accessibilityHint, 'This Bookshelf stays selected for this Story.');
  const beforeReservedPress = [...toggled];
  reserved.props.onPress();
  assert.deepEqual(toggled, beforeReservedPress, 'pressing the reserved Bookshelf does not toggle it');
  assert.ok(reservedNodes.some(node => node.type === 'ThemedText' && node.props.children === 'This Bookshelf stays selected for this Story.'));

  console.log('Bookshelf picker state and accessible component tests passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
