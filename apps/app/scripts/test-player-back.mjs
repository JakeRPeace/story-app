import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/components/player/player-back.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { resolvePlayerBack, playerBackLabel } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const library = { name: 'index', params: { id: 'story-peter-rabbit' } };
const shelf = (id) => ({ name: 'bookshelf/[id]', params: { id } });
const noLookup = () => assert.fail('lookup must not run when bookshelfId is given');

// Normal in-app path: Bookshelf -> Player goes back.
assert.deepEqual(resolvePlayerBack(shelf('shelf-a'), 'shelf-a', noLookup), { kind: 'back' });
// Cold deep link with bookshelfId: anchor Library is underneath, so replace to the origin Bookshelf.
assert.deepEqual(resolvePlayerBack(library, 'shelf-a', noLookup), { kind: 'replace', bookshelfId: 'shelf-a' });
assert.deepEqual(resolvePlayerBack(undefined, 'shelf-a', noLookup), { kind: 'replace', bookshelfId: 'shelf-a' });
// Array param is guarded.
assert.deepEqual(resolvePlayerBack(library, ['shelf-a', 'shelf-b'], noLookup), { kind: 'replace', bookshelfId: 'shelf-a' });
// A different Bookshelf underneath is not the origin.
assert.deepEqual(resolvePlayerBack(shelf('shelf-b'), 'shelf-a', noLookup), { kind: 'replace', bookshelfId: 'shelf-a' });
// Cold deep link without bookshelfId: origin from the repository lookup.
assert.deepEqual(resolvePlayerBack(library, undefined, () => 'shelf-c'), { kind: 'replace', bookshelfId: 'shelf-c' });
assert.equal(playerBackLabel(resolvePlayerBack(library, undefined, () => 'shelf-c')), 'Bookshelf', 'the anchor Library does not override a linked Bookshelf destination');
assert.deepEqual(resolvePlayerBack(shelf('shelf-c'), '', () => 'shelf-c'), { kind: 'back' });
// No origin anywhere: home.
assert.deepEqual(resolvePlayerBack(library, undefined, () => undefined), { kind: 'replace-home' });
assert.equal(playerBackLabel(resolvePlayerBack(library, undefined, () => undefined)), 'Your Library');
assert.deepEqual(resolvePlayerBack(library, ['', 'shelf-array'], noLookup), { kind: 'replace', bookshelfId: 'shelf-array' });
assert.equal(playerBackLabel({ kind: 'back' }), 'Bookshelf');

const layout = await readFile(new URL('../src/app/_layout.tsx', import.meta.url), 'utf8');
assert.match(layout, /anchor:\s*'index'/, 'the Player keeps the Library as the cold-link anchor');
assert.match(layout, /BackHandler\.addEventListener\('hardwareBackPress'/, 'Android hardware back is handled by the Player header');
assert.match(layout, /releasePlayerBackPrevention/, 'header replace clears SDK 58 screen removal prevention');
assert.match(layout, /resolveBackAction\(\)/, 'system back resolves the same destination as the header');
assert.match(layout, /HeaderBackButton label=\{playerBackLabel\(resolveBackAction\(\)\)\}/, 'the header label names its resolved destination');
const storyRoute = await readFile(new URL('../src/app/story/[id].tsx', import.meta.url), 'utf8');
assert.match(storyRoute, /usePreventRemove/, 'gesture and system back use SDK 58 usePreventRemove on the Story screen');
assert.match(storyRoute, /StoryPlayerBackGuard/, 'the Story screen mounts the Player back guard');
assert.doesNotMatch(source, /console\.log\(/, 'the pure Player back module has no module-level console output');

console.log('Player back and header wiring tests passed');
