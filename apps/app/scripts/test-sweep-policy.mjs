import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/data/sweep-policy.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
});
const { canCleanUp, orphanClips } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

const clipPaths = ['stories/kept.mp4', 'stories/orphan.mp4'];
const referenced = new Set([clipPaths[0]]);
const missing = canCleanUp({ manifest: 'missing', clipPaths, sweepDisabled: false, corruptBackupExists: false });
assert.equal(missing, false);
assert.deepEqual(orphanClips(clipPaths, referenced, missing), []);
assert.equal(canCleanUp({ manifest: 'quarantined', clipPaths, sweepDisabled: false, corruptBackupExists: false }), false);
assert.equal(canCleanUp({ manifest: 'ok', clipPaths, sweepDisabled: false, corruptBackupExists: true }), false);
const allowed = canCleanUp({ manifest: 'ok', clipPaths, sweepDisabled: false, corruptBackupExists: false });
assert.equal(allowed, true);
assert.deepEqual(orphanClips(clipPaths, referenced, allowed), [clipPaths[1]]);
assert.deepEqual(orphanClips(clipPaths, referenced, allowed, new Set([clipPaths[1]])), []);
console.info('Sweep policy tests passed');

assert.equal(canCleanUp({ manifest: 'ok', clipPaths, corruptBackupExists: false, sweepDisabled: true }), false);
