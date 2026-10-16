import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'supabase-story-mappers-'));
try {
  for (const name of ['story-summary', 'supabase-story-mappers', 'sweep-policy', 'local-manifest-core']) {
    const source = await readFile(new URL(`../src/data/${name}.ts`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    await writeFile(
      join(directory, `${name}.mjs`),
      outputText
        .replaceAll("'./story-summary'", "'./story-summary.mjs'")
        .replaceAll("'./sweep-policy'", "'./sweep-policy.mjs'"),
    );
  }
  const repositorySource = await readFile(new URL('../src/data/supabase-story-repository.ts', import.meta.url), 'utf8');
  const repositoryText = ts.transpileModule(repositorySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
    .replaceAll("'@/data/supabase-client'", "'./supabase-client.mjs'")
    .replaceAll("'@/data/supabase-story-mappers'", "'./supabase-story-mappers.mjs'")
    .replaceAll("'./local-manifest-core'", "'./local-manifest-core.mjs'");
  await writeFile(join(directory, 'supabase-story-repository.mjs'), repositoryText);
  await writeFile(join(directory, 'supabase-client.mjs'), `
export let activeClient;
export function setClient(client) { activeClient = client; }
export async function getSupabaseClient() { return activeClient; }
`);

  const { mapBookshelfRecord, mapStoryLinkRecord, mapStoryRecord } = await import(
    pathToFileURL(join(directory, 'supabase-story-mappers.mjs'))
  );

  assert.deepEqual(mapBookshelfRecord({ id: 'shelf-a', child_name: 'Test Child A' }), {
    id: 'shelf-a',
    childName: 'Test Child A',
    name: "Test Child A's Bookshelf",
  });
  assert.deepEqual(mapBookshelfRecord({ id: 'shelf-b', child_name: '  ' }), {
    id: 'shelf-b',
    childName: undefined,
    name: 'Your Bookshelf',
  });

  const book = mapStoryRecord({
    id: 'story-book-a',
    created_by: 'reader-a',
    story_type: 'book-reading',
    title: '  The Test Book  ',
    author: 'Test Author',
    prompt: null,
    created_at: '2026-10-15T12:00:00.000Z',
  });
  assert.deepEqual(book, {
    id: 'story-book-a',
    readerId: 'reader-a',
    customTitle: 'The Test Book',
    titleEditable: true,
    type: 'book-reading',
    title: 'The Test Book',
    author: 'Test Author',
    readerName: 'someone special',
    readerNameMissing: true,
    createdAt: '2026-10-15T12:00:00.000Z',
  });
  assert.equal(book.playbackSource, undefined);

  const personalRecord = {
    id: 'story-personal-a',
    created_by: 'reader-b',
    story_type: 'personal',
    title: null,
    author: null,
    prompt: 'A synthetic memory',
    created_at: '2026-10-15T13:00:00.000Z',
  };
  const personal = mapStoryRecord(personalRecord);
  assert.equal(personal.title, 'A synthetic memory');
  assert.equal(personal.readerId, 'reader-b');
  assert.equal(personal.customTitle, undefined);
  assert.equal(personal.titleEditable, true);
  assert.equal(
    mapStoryRecord({ ...personalRecord, prompt: null }).title,
    'Untitled Story',
  );
  assert.equal(mapStoryRecord({ ...personalRecord, title: ' \n\t ' }).title, 'Untitled Story');
  assert.equal(mapStoryLinkRecord({ stories: book }).id, 'story-book-a');
  assert.equal(mapStoryLinkRecord({ stories: [personal] }).id, 'story-personal-a');
  assert.equal(mapStoryLinkRecord({ stories: null }), undefined);

  const { supabaseStoryRepository } = await import(pathToFileURL(join(directory, 'supabase-story-repository.mjs')));
  const { setClient } = await import(pathToFileURL(join(directory, 'supabase-client.mjs')));
  const reader = { id: 'reader-a', role: 'reader' };
  let request;
  const clientFor = ({ data = { id: 'story-a' }, error = null } = {}) => {
    request = { filters: [] };
    const query = {
      update(values) { request.values = values; return this; },
      eq(column, value) { request.filters.push([column, value]); return this; },
      select(columns) { request.columns = columns; return this; },
      async maybeSingle() { return { data, error }; },
    };
    return { from(table) { request.table = table; return query; } };
  };
  setClient(clientFor());
  await supabaseStoryRepository.updateStoryTitle('story-a', `  ${'x'.repeat(130)}  `, reader);
  assert.equal(request.table, 'stories');
  assert.equal(request.values.title, 'x'.repeat(120), 'Supabase Story title writes use the shared 120-character sanitizer');
  assert.deepEqual(request.filters, [['id', 'story-a'], ['created_by', 'reader-a']]);
  assert.equal(request.columns, 'id');
  setClient(clientFor());
  await supabaseStoryRepository.updateStoryTitle('story-a', '  \t  ', reader);
  assert.equal(request.values.title, null, 'a blank sanitized title clears the custom title');
  setClient(clientFor({ data: null }));
  await assert.rejects(supabaseStoryRepository.updateStoryTitle('missing-story', 'Title', reader), /Could not save this Story title/,
    'an RLS-hidden or missing update target fails closed when zero rows update');
  setClient(clientFor({ data: null, error: new Error('synthetic Supabase failure') }));
  await assert.rejects(supabaseStoryRepository.updateStoryTitle('story-a', 'Title', reader), /Could not save this Story title/);
  await assert.rejects(supabaseStoryRepository.updateStoryTitle('story-a', 'Title', { id: 'parent-a', role: 'parent' }), /Only a Reader/);
  console.log('Supabase story mappers passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
