import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ReactNativeWeb = require('react-native-web');
const { Text } = ReactNativeWeb;

const theme = {
  FontFamily: { bodySemiBold: 'synthetic-body-semibold' },
  Palette: {
    card: '#fffdf7', cardBorder: '#e4dac6', green: '#e2e9d9', leafLine: '#738765',
    muted: '#6c6757', paper: '#faf6eb', sageButton: '#566b4a',
  },
  Radii: { lg: 14, md: 12 },
  SpacingScale: { md: 12, sm: 8, lg: 16, touchTarget: 44 },
};

function ThemedText({ type: _type, themeColor: _themeColor, ...props }) {
  return React.createElement(Text, props, props.children);
}

const source = await readFile(new URL('../src/components/record/bookshelf-picker.tsx', import.meta.url), 'utf8');
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const module = { exports: {} };
const localRequire = (name) => {
  if (name === 'react-native') return ReactNativeWeb;
  if (name === '@/constants/theme') return theme;
  if (name === '@/components/themed-text') return { ThemedText };
  return require(name);
};
new Function('require', 'exports', 'module', output)(localRequire, module.exports, module);
const { BookshelfPicker } = module.exports;

const shelves = [
  { id: 'shelf-a', name: "Test Child A's Bookshelf" },
  { id: 'shelf-b', name: "Test Child B's Bookshelf" },
];
const markup = renderToStaticMarkup(React.createElement(BookshelfPicker, {
  bookshelves: shelves,
  selectedBookshelfIds: ['shelf-a'],
  onToggle() {},
}));

function openingTagFor(testId) {
  const escaped = testId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = markup.match(new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*data-testid="${escaped}"[^>]*>`));
  assert.ok(match, `rendered element ${testId} is present`);
  return { tag: match[1], html: match[0] };
}

function textForId(id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = markup.match(new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*\\bid="${escaped}"[^>]*>([\\s\\S]*?)</\\1>`));
  assert.ok(match, `an element with id ${id} is present`);
  return match[2];
}

const locked = openingTagFor('bookshelf-checkbox-shelf-a');
const unchecked = openingTagFor('bookshelf-checkbox-shelf-b');
assert.equal(locked.tag, 'div');
assert.match(locked.html, /role="checkbox"/);
assert.match(locked.html, /aria-checked="true"/);
assert.match(locked.html, /aria-disabled="true"/);
assert.doesNotMatch(locked.html, /tabindex="-1"/, 'the locked checkbox remains keyboard-focusable');
assert.match(unchecked.html, /role="checkbox"/);
assert.match(unchecked.html, /aria-checked="false"/);

for (const checkbox of [locked, unchecked]) {
  const describedBy = checkbox.html.match(/aria-describedby="([^"]+)"/)?.[1];
  assert.ok(describedBy, 'each checkbox references its description');
  const ids = describedBy.split(/\s+/);
  assert.ok(ids.includes('bookshelf-picker-hint'));
  assert.ok(textForId('bookshelf-picker-hint').includes('Choose at least one Bookshelf.'));
  for (const id of ids) textForId(id);
  if (checkbox === locked) {
    assert.ok(ids.includes('bookshelf-picker-locked-hint'));
    assert.ok(textForId('bookshelf-picker-locked-hint').includes('At least one Bookshelf must stay selected.'));
  }
}

assert.match(markup, /<h2\b[^>]*aria-level="2"[^>]*>/, 'the picker heading renders at level two');
assert.doesNotMatch(markup, /<h1\b/, 'the picker does not add a level one heading');

const reservedMarkup = renderToStaticMarkup(React.createElement(BookshelfPicker, {
  bookshelves: shelves,
  selectedBookshelfIds: ['shelf-a', 'shelf-b'],
  reservedBookshelfId: 'shelf-b',
  onToggle() {},
}));
const reservedTag = reservedMarkup.match(/<([a-z][a-z0-9]*)\b[^>]*data-testid="bookshelf-checkbox-shelf-b"[^>]*>/);
assert.ok(reservedTag, 'the reserved Bookshelf checkbox renders');
assert.match(reservedTag[0], /role="checkbox"/);
assert.match(reservedTag[0], /aria-checked="true"/);
assert.match(reservedTag[0], /aria-disabled="true"/);
assert.match(reservedTag[0], /aria-describedby="[^"]*bookshelf-picker-locked-hint[^"]*"/);
assert.match(reservedMarkup, /id="bookshelf-picker-locked-hint"[^>]*>This Bookshelf stays selected for this Story\.<\/[^>]+>/);

console.log('Bookshelf picker rendered web accessibility tests passed.');
