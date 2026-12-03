import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'story-cloud-delete-'));
try {
  const source = await readFile(new URL('../src/data/supabase-story-repository.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
    .replaceAll("'./story-title-permissions'", "'./story-title-permissions.mjs'")
    .replaceAll("'./story-summary'", "'./story-summary.mjs'")
    .replaceAll("'@/data/supabase-client'", "'./supabase-client.mjs'")
    .replaceAll("'@/data/story-summary'", "'./story-summary.mjs'")
    .replaceAll("'@/data/supabase-story-mappers'", "'./supabase-story-mappers.mjs'")
    .replaceAll("'@/domain/family-setup'", "'./family-setup.mjs'")
    .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'")
    .replaceAll("'./hosted-preview'", "'./hosted-preview.mjs'")
    .replaceAll("'./story-media'", "'./story-media.mjs'")
    .replaceAll("'./mux-upload'", "'./mux-upload.mjs'");
  await writeFile(join(directory, 'repository.mjs'), compiled);
  const helper = await readFile(new URL('../src/data/story-title-permissions.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'story-title-permissions.mjs'), ts.transpileModule(helper, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);
  await writeFile(join(directory, 'story-summary.mjs'), 'export const READER_FALLBACK_NAME = "someone special";');
  await writeFile(join(directory, 'family-setup.mjs'), 'export const isFamilyAvatarKey = () => false;');
  await writeFile(join(directory, 'supabase-client.mjs'), 'export async function getSupabaseClient() { globalThis.clientGetCalls++; return globalThis.testClient; }');
  await writeFile(join(directory, 'supabase-story-mappers.mjs'), `
export const mapBookshelfRecord = (row) => row;
export const mapStoryLinkRecord = (row) => row;
export const mapStoryRecord = (row) => row;
`);
  await writeFile(join(directory, 'local-manifest-core.mjs'), 'export const sanitizeStoryTitle = (value) => value;');
  await writeFile(join(directory, 'hosted-preview.mjs'), 'export const assertHostedSampleModule = () => {}; export const assertHostedMediaSource = () => {};');
  await writeFile(join(directory, 'story-media.mjs'), `
export const STORY_MEDIA_BUCKET = 'story-media';
export const STORY_MEDIA_MAX_BYTES = 1;
export const STORY_MEDIA_MAX_SEGMENTS = 1;
export const MUX_PUBLICATION_TIMEOUT_SAMPLE_MS = 180000;
export const MUX_PUBLICATION_TIMEOUT_CAMERA_MS = 1200000;
export const STORY_MEDIA_URL_TTL_SECONDS = 300;
export const storyMediaPath = () => '';
`);
  await writeFile(join(directory, 'mux-upload.mjs'), 'export const muxUploader = { async createUpload() { throw new Error("unexpected Mux request"); } };');

  const { supabaseStoryRepository } = await import(pathToFileURL(join(directory, 'repository.mjs')));
  globalThis.clientGetCalls = 0;
  const reader = { id: '20000000-0000-4000-8000-000000000002', role: 'reader' };
  const parent = { id: '20000000-0000-4000-8000-000000000001', role: 'parent' };
  const storyId = '20000000-0000-4000-8000-000000000020';
  const calls = [];
  const rpcCalls = [];
  globalThis.testClient = {
    functions: { async invoke(name, options) {
      calls.push({ name, options });
      return globalThis.testResult;
    } },
    async rpc(name, options) {
      rpcCalls.push({ name, options });
      return globalThis.testRpcResult;
    },
  };

  globalThis.testResult = { data: { status: 'scheduled', purgeAfter: '2026-11-01T12:00:00.000Z' }, error: null };
  await supabaseStoryRepository.deleteStory(storyId, reader);
  assert.deepEqual(calls[0], { name: 'story-cleanup', options: { body: { action: 'delete', storyId } } });
  globalThis.testResult = { data: { status: 'in_progress', purgeAfter: '2026-11-01T12:00:00.000Z' }, error: null };
  await supabaseStoryRepository.deleteStory(storyId, reader);
  assert.equal(calls.length, 2, 'pending tombstones count as successful requests');

  await assert.rejects(supabaseStoryRepository.deleteStory(storyId), {
    message: 'Story unavailable',
  });
  globalThis.testRpcResult = { data: null, error: null };
  const bookshelfId = '20000000-0000-4000-8000-000000000010';
  await supabaseStoryRepository.deleteStory(storyId, parent, bookshelfId);
  assert.deepEqual(rpcCalls.at(-1), { name: 'unlink_story_from_bookshelf', options: {
    target_story_id: storyId, target_bookshelf_id: bookshelfId,
  } });
  globalThis.testResult = { data: { status: 'scheduled', purgeAfter: '2026-12-01T12:00:00.000Z' }, error: null };
  await supabaseStoryRepository.deleteStory(storyId, parent, bookshelfId, true);
  assert.equal(calls.at(-1).name, 'story-cleanup', 'a Parent creator uses the whole-Story deletion route');
  assert.deepEqual(calls.at(-1).options.body, { action: 'delete', storyId });
  await supabaseStoryRepository.restoreStory(storyId, reader, bookshelfId);
  assert.deepEqual(rpcCalls.at(-1), { name: 'restore_story_deletion', options: { target_story_id: storyId } });
  await supabaseStoryRepository.restoreStory(storyId, parent, bookshelfId);
  assert.deepEqual(rpcCalls.at(-1), { name: 'restore_story_bookshelf_link', options: {
    target_story_id: storyId, target_bookshelf_id: bookshelfId,
  } });
  globalThis.testRpcResult = { data: [{ story_id: storyId, title: 'Juniper Test', requested_at: '2026-11-01T00:00:00.000Z', restore_until: '2026-12-01T00:00:00.000Z' }], error: null };
  assert.deepEqual(await supabaseStoryRepository.listDeletedStories(parent), [{
    id: storyId, title: 'Juniper Test', requestedAt: '2026-11-01T00:00:00.000Z', restoreUntil: '2026-12-01T00:00:00.000Z',
  }]);
  globalThis.testRpcResult = { data: null, error: { code: '42501' } };
  await assert.rejects(supabaseStoryRepository.restoreDeletedStory(storyId, parent), {
    message: 'This Story was already restored, or is no longer available.',
  });
  const queriesBeforeInvalidId = globalThis.clientGetCalls;
  assert.equal(await supabaseStoryRepository.getStory('not-a-uuid', reader), undefined);
  assert.equal(globalThis.clientGetCalls, queriesBeforeInvalidId, 'malformed Story ids are rejected before any client query');
  const snapshotSource = await readFile(new URL('../src/data/remote-story-snapshot.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'remote-story-snapshot.mjs'), ts.transpileModule(snapshotSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);
  const { remoteStorySnapshot } = await import(pathToFileURL(join(directory, 'remote-story-snapshot.mjs')));
  const routedDeletes = [];
  const snapshot = remoteStorySnapshot(parent.id, [{ id: bookshelfId, viewerRole: 'parent', name: 'Juniper Test’s Bookshelf' }],
    new Map([[bookshelfId, [
      { id: storyId, readerId: parent.id },
      { id: '20000000-0000-4000-8000-000000000021', readerId: reader.id },
    ]]]), {
      async updateStoryTitle() {}, async updateStoryNote() {},
      async deleteStory(...args) { routedDeletes.push(args); },
      async restoreStory() {}, async listDeletedStories() { return []; }, async restoreDeletedStory() {},
    });
  await snapshot.deleteStory(storyId, parent, bookshelfId);
  await snapshot.deleteStory('20000000-0000-4000-8000-000000000021', parent, bookshelfId);
  assert.deepEqual(routedDeletes[0], [storyId, parent, bookshelfId, true],
    'the hosted snapshot routes a Parent creator to whole-Story delete');
  assert.deepEqual(routedDeletes[1], ['20000000-0000-4000-8000-000000000021', parent, bookshelfId],
    'the hosted snapshot leaves a non-creator Parent on unlink');
  globalThis.testResult = { data: null, error: new Error('Synthetic provider detail') };
  await assert.rejects(supabaseStoryRepository.deleteStory(storyId, reader), {
    message: 'Could not delete this Story. Please try again.',
  });
  globalThis.testResult = { data: { status: 'unknown' }, error: null };
  await assert.rejects(supabaseStoryRepository.deleteStory(storyId, reader), {
    message: 'Could not delete this Story. Please try again.',
  });
  console.log('Story cloud deletion role checks, invocation, pending success, and friendly errors passed.');
} finally {
  delete globalThis.testClient;
  delete globalThis.testResult;
  delete globalThis.testRpcResult;
  delete globalThis.clientGetCalls;
  await rm(directory, { recursive: true, force: true });
}
