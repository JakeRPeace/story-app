import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'story-title-owner-'));
try {
  const helperSource = await readFile(new URL('../src/data/story-title-permissions.ts', import.meta.url), 'utf8');
  const { outputText: helper } = ts.transpileModule(helperSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  await writeFile(join(directory, 'story-title-permissions.mjs'), helper);

  const repositorySource = await readFile(new URL('../src/data/supabase-story-repository.ts', import.meta.url), 'utf8');
  const { outputText: repository } = ts.transpileModule(repositorySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  await writeFile(join(directory, 'supabase-story-repository.mjs'), repository
    .replaceAll("'./story-title-permissions'", "'./story-title-permissions.mjs'")
    .replaceAll("'@/data/story-repository'", "'./story-repository.mjs'")
    .replaceAll("'@/domain/family-setup'", "'./family-setup.mjs'")
    .replaceAll("'./story-summary'", "'./story-summary.mjs'")
    .replaceAll("'@/data/supabase-client'", "'./supabase-client.mjs'")
    .replaceAll("'@/data/supabase-story-mappers'", "'./supabase-story-mappers.mjs'")
    .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'")
    .replaceAll("'./hosted-preview'", "'./hosted-preview.mjs'")
    .replaceAll("'./story-media'", "'./story-media.mjs'")
    .replaceAll("'./mux-upload'", "'./mux-upload.mjs'"));
  await writeFile(join(directory, 'story-repository.mjs'), `export { canEditStoryDetails, canEditStoryTitle } from './story-title-permissions.mjs';`);
  await writeFile(join(directory, 'family-setup.mjs'), `export const isFamilyAvatarKey = value => ['flower', 'leaf', 'bird', 'book'].includes(value);`);
  await writeFile(join(directory, 'story-summary.mjs'), `export const READER_FALLBACK_NAME = 'someone special';`);
  await writeFile(join(directory, 'supabase-client.mjs'), `
export const state = { calls: 0, client: undefined };
export async function getSupabaseClient() { state.calls++; return state.client; }
`);
  await writeFile(join(directory, 'supabase-story-mappers.mjs'), `
export const mapBookshelfRecord = value => value;
export const mapStoryLinkRecord = value => value;
export const mapStoryRecord = value => value;
`);
  await writeFile(join(directory, 'local-manifest-core.mjs'), `
export const sanitizeStoryTitle = value => value?.trim() || undefined;
`);
  await writeFile(join(directory, 'hosted-preview.mjs'), `export const assertHostedSampleModule = () => {};`);
  await writeFile(join(directory, 'story-media.mjs'), `
export const STORY_MEDIA_BUCKET = 'story-media';
export const STORY_MEDIA_MAX_BYTES = 1;
export const STORY_MEDIA_MAX_SEGMENTS = 1;
export const STORY_MEDIA_URL_TTL_SECONDS = 1;
export const storyMediaPath = () => '';
`);
  await writeFile(join(directory, 'mux-upload.mjs'), 'export const muxUploader = { async createUpload() { throw new Error("unexpected Mux request"); } };');

  const { canEditStoryDetails, canEditStoryTitle } = await import(pathToFileURL(join(directory, 'story-title-permissions.mjs')));
  const story = { id: 'synthetic-story', readerId: 'owning-reader' };
  const owner = { id: 'owning-reader', role: 'reader' };
  assert.equal(canEditStoryDetails(story, { ...owner, role: 'parent' }), true, 'a Parent who recorded the Story retains creator edits');
  assert.equal(canEditStoryDetails(story, owner), true, 'the Reader who recorded the Story can edit its details');
  assert.equal(canEditStoryDetails(story, { id: 'parent', role: 'parent' }), false, 'a Parent cannot edit Story details');
  assert.equal(canEditStoryDetails(story, { id: 'other-reader', role: 'reader' }), false, 'another Reader cannot edit Story details');
  assert.equal(canEditStoryDetails(story, null), false, 'a signed-out viewer cannot edit Story details');
  assert.equal(canEditStoryTitle(story, owner), true, 'the Reader who recorded the Story can edit its title');
  assert.equal(canEditStoryTitle(story, { id: 'parent', role: 'parent' }), false, 'a Parent cannot edit the title');
  assert.equal(canEditStoryTitle(story, { id: 'other-reader', role: 'reader' }), false, 'another Reader cannot edit the title');
  assert.equal(canEditStoryTitle(story, null), false, 'a signed-out viewer cannot edit the title');

  const { state } = await import(pathToFileURL(join(directory, 'supabase-client.mjs')));
  const { supabaseStoryRepository } = await import(pathToFileURL(join(directory, 'supabase-story-repository.mjs')));
  await assert.rejects(
    supabaseStoryRepository.updateStoryTitle(story, 'Unauthorized title', { id: 'other-reader', role: 'reader' }),
    /Only the Reader who recorded this Story can change its title\./,
  );
  await assert.rejects(
    supabaseStoryRepository.updateStoryTitle(story, 'Unauthorized title', { id: 'parent', role: 'parent' }),
    /Only the Reader who recorded this Story can change its title\./,
  );
  assert.equal(state.calls, 0, 'non-owner requests are refused before the Supabase client is accessed');
} finally {
  await rm(directory, { recursive: true, force: true });
}

console.log('Story title owner checks passed.');
