import assert from 'node:assert/strict';
import { loadTsModule } from './ts-test-loader.mjs';

const { canCleanUp, orphanClips } = loadTsModule('@/data/sweep-policy');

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
