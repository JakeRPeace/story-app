import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'hosted-stories-'));
try {
  for (const name of ['submit-story', 'remote-story-snapshot', 'hosted-preview']) {
    const source = await readFile(new URL(`../src/data/${name}.ts`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    await writeFile(join(directory, `${name}.mjs`), outputText
      .replaceAll("'expo-constants'", "'./constants.mjs'")
      .replaceAll('__DEV__', 'globalThis.testDevelopment')
      .replaceAll('process.env.EXPO_PUBLIC_STORY_REPOSITORY', 'globalThis.testStoryProvider')
      .replaceAll('process.env.EXPO_PUBLIC_AUTH_PROVIDER', 'globalThis.testAuthProvider'));
  }
  await writeFile(join(directory, 'constants.mjs'), 'export default { expoConfig: { extra: {} } };');
  const { default: constants } = await import(pathToFileURL(join(directory, 'constants.mjs')));
  let iteration = 0;
  for (const [dev, preview, auth, stories, expected] of [
    [false, false, 'supabase', 'supabase', false],
    [true, false, 'supabase', 'supabase', true],
    [false, true, 'supabase', 'supabase', true],
    [false, 'true', 'supabase', 'supabase', false],
    [true, false, 'local', 'supabase', false],
    [true, false, 'supabase', 'local', false],
  ]) {
    globalThis.testDevelopment = dev;
    globalThis.testStoryProvider = stories;
    globalThis.testAuthProvider = auth;
    constants.expoConfig.extra.familyStoryDevPreview = preview;
    const module = await import(`${pathToFileURL(join(directory, 'hosted-preview.mjs'))}?case=${iteration++}`);
    assert.equal(module.supabaseStoriesSelected, expected, 'hosted access requires a dev/preview build and both providers');
  }

  const { submitStory } = await import(pathToFileURL(join(directory, 'submit-story.mjs')));
  const draft = {
    id: 'local-test-submission', readerId: 'test-reader', bookshelfId: 'test-shelf',
    state: 'draft', title: 'Synthetic title', note: 'Synthetic note',
    media: { kind: 'segments', relativePaths: ['test-a.mp4', 'test-b.mp4'] },
  };
  const original = structuredClone(draft);
  const events = [];
  let received;
  const dependencies = {
    files: [async () => new Uint8Array([1]).buffer, async () => new Uint8Array([2]).buffer],
    async publish(upload) {
      received = upload;
      assert.equal(events.length, 0, 'local bytes must remain until finalization');
      assert.equal(upload.fileCount, 2);
      assert.deepEqual([...new Uint8Array(await upload.readFile(1))], [2], 'segment order is preserved');
      events.push('finalized');
      return 'hosted-test-story';
    },
    async discard(id) { events.push(['discard', id]); },
  };
  assert.equal(await submitStory(draft, undefined, dependencies), 'hosted-test-story');
  assert.deepEqual(events, ['finalized', ['discard', draft.id]]);
  assert.equal(received.submissionId, draft.id);
  assert.equal(received.bookshelfId, draft.bookshelfId);
  assert.equal(received.readerId, draft.readerId);
  assert.equal(received.title, draft.title);
  assert.equal(received.note, draft.note);
  assert.deepEqual(draft, original, 'submission must not edit the recovery manifest');

  events.length = 0;
  await submitStory(draft, { title: undefined, note: undefined }, dependencies);
  assert.equal(received.title, undefined, 'clearing optional text remains explicit');
  assert.equal(received.note, undefined);

  let discarded = false;
  const offline = { ...dependencies, async publish() { throw new Error('Synthetic failure'); }, async discard() { discarded = true; } };
  await assert.rejects(submitStory(draft, undefined, offline), /Synthetic failure/);
  assert.equal(discarded, false, 'failed publication retains every local take');
  assert.deepEqual(draft, original);

  const { remoteStorySnapshot } = await import(pathToFileURL(join(directory, 'remote-story-snapshot.mjs')));
  const writes = { async updateStoryTitle() {}, async deleteStory() {} };
  const rows = [{ id: 'test-a' }, { id: 'test-b' }];
  const snapshot = remoteStorySnapshot('test-reader', [{ id: 'test-shelf' }], new Map([['test-shelf', rows]]), writes);
  const viewer = { id: 'test-reader', role: 'reader' };
  assert.equal(snapshot.getStory('test-a', viewer, 'test-shelf'), rows[0]);
  assert.equal(snapshot.getNextStory('test-shelf', 'test-a', viewer), rows[1]);
  assert.equal(snapshot.getStory('test-a', viewer, 'other-shelf'), undefined);
  assert.deepEqual(snapshot.listStories('test-shelf', { id: 'other-reader', role: 'parent' }), []);
  assert.equal(snapshot.getStory('test-a', { id: 'other-reader', role: 'reader' }), undefined);
  assert.deepEqual(remoteStorySnapshot('', [], new Map(), writes).listStories('test-shelf', viewer), [],
    'a signed-out or failed remote fetch contains no local fixture fallback');
  console.log('Hosted preview selection, snapshots, and safe submission passed.');
} finally {
  delete globalThis.testDevelopment;
  delete globalThis.testStoryProvider;
  delete globalThis.testAuthProvider;
  await rm(directory, { recursive: true, force: true });
}
