import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/components/player/resolve-playable-sources.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
});
const { resolvePlayableSources } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

const webSources = [17, 'https://example.test/story.mp4'];
let webLoaderCalls = 0;
assert.deepEqual(await resolvePlayableSources(webSources, 'web', async () => {
  webLoaderCalls += 1;
  throw new Error('web must not load asset modules');
}), webSources);
assert.equal(webLoaderCalls, 0);

const localAsset = await resolvePlayableSources([17], 'android', async (moduleId) => {
  assert.equal(moduleId, 17);
  return { localUri: 'file:///cache/story.mp4', uri: 'https://metro.test/story.mp4' };
});
assert.deepEqual(localAsset, ['file:///cache/story.mp4']);

const remoteFallback = await resolvePlayableSources([23], 'ios', async (moduleId) => {
  assert.equal(moduleId, 23);
  return { localUri: null, uri: 'https://metro.test/story.mp4' };
});
assert.deepEqual(remoteFallback, ['https://metro.test/story.mp4']);

const stringSources = ['file:///draft/story.mp4', 'https://cdn.test/story.mp4'];
let stringLoaderCalls = 0;
assert.deepEqual(await resolvePlayableSources(stringSources, 'android', async () => {
  stringLoaderCalls += 1;
  throw new Error('string sources must pass through');
}), stringSources);
assert.equal(stringLoaderCalls, 0);

await assert.rejects(
  resolvePlayableSources([29], 'android', async () => {
    throw new Error('asset unavailable');
  }),
  /asset unavailable/,
);

console.info('Playable source tests passed');
