import assert from 'node:assert/strict';
import { loadTsModule } from './ts-test-loader.mjs';

const { safePlaybackErrorMessage } = loadTsModule('@/components/player/safe-playback-error-message');

assert.equal(safePlaybackErrorMessage(undefined), 'unknown');
assert.equal(safePlaybackErrorMessage('Could not load https://cdn.example.test/story.mp4'), 'Could not load [redacted]');
assert.equal(safePlaybackErrorMessage('/data/user/0/app/cache/story.mp4: permission denied'), '[redacted] permission denied');
assert.equal(safePlaybackErrorMessage('failed at /var/mobile/Containers/Data/story.mp4'), 'failed at [redacted]');
assert.equal(safePlaybackErrorMessage('Path: /tmp/my-story.mp4 failed'), 'Path: [redacted] failed');

console.info('Safe playback error message tests passed');
