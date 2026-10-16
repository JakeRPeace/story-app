import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/components/player/player-back.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { resolvePlayerBack } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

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
assert.deepEqual(resolvePlayerBack(shelf('shelf-c'), '', () => 'shelf-c'), { kind: 'back' });
// No origin anywhere: home.
assert.deepEqual(resolvePlayerBack(library, undefined, () => undefined), { kind: 'replace-home' });
console.log('Player back tests passed');
