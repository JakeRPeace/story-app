import assert from 'node:assert/strict';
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
const missing = canCleanUp({ manifest: 'missing', clipPaths, corruptBackupExists: false });
assert.equal(missing, false);
assert.deepEqual(orphanClips(clipPaths, referenced, missing), []);
assert.equal(canCleanUp({ manifest: 'quarantined', clipPaths, corruptBackupExists: false }), false);
assert.equal(canCleanUp({ manifest: 'ok', clipPaths, corruptBackupExists: true }), false);
const allowed = canCleanUp({ manifest: 'ok', clipPaths, corruptBackupExists: false });
assert.equal(allowed, true);
assert.deepEqual(orphanClips(clipPaths, referenced, allowed), [clipPaths[1]]);
console.info('Sweep policy tests passed');
