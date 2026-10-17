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
    .replaceAll("'@/data/supabase-client'", "'./supabase-client.mjs'")
    .replaceAll("'@/data/supabase-story-mappers'", "'./supabase-story-mappers.mjs'")
    .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'")
    .replaceAll("'./hosted-preview'", "'./hosted-preview.mjs'")
    .replaceAll("'./story-media'", "'./story-media.mjs'");
  await writeFile(join(directory, 'repository.mjs'), compiled);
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

  const { supabaseStoryRepository } = await import(pathToFileURL(join(directory, 'repository.mjs')));
  const reader = { id: '20000000-0000-4000-8000-000000000002', role: 'reader' };
  const parent = { id: '20000000-0000-4000-8000-000000000001', role: 'parent' };
  const storyId = '20000000-0000-4000-8000-000000000020';
  const calls = [];
  globalThis.testClient = { functions: { async invoke(name, options) {
    calls.push({ name, options });
    return globalThis.testResult;
  } } };

  globalThis.testResult = { data: { status: 'deleted' }, error: null };
  await supabaseStoryRepository.deleteStory(storyId, reader);
  assert.deepEqual(calls[0], { name: 'story-cleanup', options: { body: { action: 'delete', storyId } } });
  globalThis.testResult = { data: { status: 'pending' }, error: null };
  await supabaseStoryRepository.deleteStory(storyId, reader);
  assert.equal(calls.length, 2, 'pending tombstones count as successful requests');

  await assert.rejects(supabaseStoryRepository.deleteStory(storyId, parent), {
    message: 'Only a Reader can delete a Story',
  });
  assert.equal(calls.length, 2, 'Parent requests are rejected before invoking the Edge Function');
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
  await rm(directory, { recursive: true, force: true });
}
