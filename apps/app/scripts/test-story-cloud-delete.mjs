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
  await writeFile(join(directory, 'supabase-client.mjs'), 'export async function getSupabaseClient() { return globalThis.testClient; }');
  await writeFile(join(directory, 'supabase-story-mappers.mjs'), `
export const mapBookshelfRecord = (row) => row;
export const mapStoryLinkRecord = (row) => row;
export const mapStoryRecord = (row) => row;
`);
  await writeFile(join(directory, 'local-manifest-core.mjs'), 'export const sanitizeStoryTitle = (value) => value;');
  await writeFile(join(directory, 'hosted-preview.mjs'), 'export const assertHostedSampleModule = () => {};');
  await writeFile(join(directory, 'story-media.mjs'), `
export const STORY_MEDIA_BUCKET = 'story-media';
export const STORY_MEDIA_MAX_BYTES = 1;
export const STORY_MEDIA_MAX_SEGMENTS = 1;
export const STORY_MEDIA_URL_TTL_SECONDS = 300;
export const storyMediaPath = () => '';
`);
  await writeFile(join(directory, 'mux-upload.mjs'), 'export const muxUploader = { async createUpload() { throw new Error("unexpected Mux request"); } };');

  const { supabaseStoryRepository } = await import(pathToFileURL(join(directory, 'repository.mjs')));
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
  await supabaseStoryRepository.restoreStory(storyId, reader, bookshelfId);
  assert.deepEqual(rpcCalls.at(-1), { name: 'restore_story_deletion', options: { target_story_id: storyId } });
  await supabaseStoryRepository.restoreStory(storyId, parent, bookshelfId);
  assert.deepEqual(rpcCalls.at(-1), { name: 'restore_story_bookshelf_link', options: {
    target_story_id: storyId, target_bookshelf_id: bookshelfId,
  } });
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
  await rm(directory, { recursive: true, force: true });
}
