import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/components/player/safe-playback-error-message.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
});
const { safePlaybackErrorMessage } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

assert.equal(safePlaybackErrorMessage(undefined), 'unknown');
assert.equal(safePlaybackErrorMessage('Could not load https://cdn.example.test/story.mp4'), 'Could not load [redacted]');
assert.equal(safePlaybackErrorMessage('/data/user/0/app/cache/story.mp4: permission denied'), '[redacted] permission denied');
assert.equal(safePlaybackErrorMessage('failed at /var/mobile/Containers/Data/story.mp4'), 'failed at [redacted]');
assert.equal(safePlaybackErrorMessage('Path: /tmp/my-story.mp4 failed'), 'Path: [redacted] failed');

console.info('Safe playback error message tests passed');
