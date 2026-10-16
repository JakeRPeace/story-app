import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'supabase-story-mappers-'));
try {
  for (const name of ['story-summary', 'supabase-story-mappers']) {
    const source = await readFile(new URL(`../src/data/${name}.ts`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    await writeFile(
      join(directory, `${name}.mjs`),
      outputText.replaceAll("'./story-summary'", "'./story-summary.mjs'"),
    );
  }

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
    'A Personal Story',
  );
  assert.equal(mapStoryLinkRecord({ stories: book }).id, 'story-book-a');
  assert.equal(mapStoryLinkRecord({ stories: [personal] }).id, 'story-personal-a');
  assert.equal(mapStoryLinkRecord({ stories: null }), undefined);
  console.log('Supabase story mappers passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
