import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';
import ts from 'typescript';
import { Disk, boot, realParse } from './storage-test-harness.mjs';

const stateSource = await readFile(new URL('../src/components/record/bookshelf-picker-state.ts', import.meta.url), 'utf8');
const stateOutput = ts.transpileModule(stateSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const stateExports = {};
new Script(`(function(exports) { ${stateOutput}\n})`)
  .runInContext(createContext({}))(stateExports);

const disk = new Disk('web', []);
const readerId = 'reader-picker-test';
const availableBookshelves = [
  { id: 'shelf-a', name: "Test Child A's Bookshelf", viewerRole: 'reader' },
  { id: 'shelf-b', name: "Test Child B's Bookshelf", viewerRole: 'reader' },
];
const firstLaunch = boot(disk);
await firstLaunch.repo.hydrateLocalStories();
const draft = await firstLaunch.repo.createDraft(readerId, 'shelf-a');
const startingSelection = stateExports.restoreBookshelfSelection(undefined, availableBookshelves, 'shelf-a');
const toggledSelection = stateExports.toggleBookshelfSelection(startingSelection, 'shelf-b', availableBookshelves);
assert.deepEqual(Array.from(toggledSelection), ['shelf-a', 'shelf-b'], 'toggling adds the second Bookshelf');

// A removed membership can remain in an older manifest. Keep it in this write
// to verify that the next launch filters it against the Reader's current shelves.
await firstLaunch.repo.saveDraftBookshelfSelection(draft.id, readerId, [...toggledSelection, 'shelf-no-longer-shared']);
await firstLaunch.repo.saveDraftReservedBookshelf(draft.id, readerId, 'shelf-a');
const saved = realParse(await firstLaunch.store.readManifest()).stories.find((record) => record.id === draft.id);
assert.deepEqual(saved.selectedBookshelfIds, ['shelf-a', 'shelf-b', 'shelf-no-longer-shared']);
assert.equal(saved.reservedBookshelfId, 'shelf-a');

// A new boot has a fresh module cache and state; only the same Disk survives.
const relaunched = boot(disk);
await relaunched.repo.hydrateLocalStories();
const recoveredDraft = relaunched.repo.getActiveDraft(readerId, 'shelf-a');
assert.ok(recoveredDraft, 'the draft is restored from the same disk');
const restoredSelection = stateExports.restoreBookshelfSelection(
  recoveredDraft.selectedBookshelfIds,
  availableBookshelves,
  recoveredDraft.bookshelfId,
  recoveredDraft.reservedBookshelfId,
);
assert.deepEqual(Array.from(restoredSelection), ['shelf-a', 'shelf-b'], 'the Reader selection is restored and stale ids are dropped');
assert.equal(recoveredDraft.reservedBookshelfId, 'shelf-a', 'the primary reservation also survives relaunch');

console.log('Bookshelf picker selection persistence and membership filtering passed.');
