import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'story-viewer-'));

try {
  const source = await readFile(new URL('../src/auth/story-viewer.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'story-viewer.mjs');
  await writeFile(modulePath, outputText);
  const { resolveStoryViewer } = await import(pathToFileURL(modulePath));

  assert.equal(resolveStoryViewer(null, 'supabase'), null, 'remote signed-out state has no viewer');
  assert.equal(resolveStoryViewer(null, 'other-remote-provider'), null, 'unknown providers fail closed');
  assert.equal(resolveStoryViewer(null, 'local'), null, 'local signed-out state has no viewer');

  const readerSession = {
    identity: { id: 'person-grandma', role: 'reader', displayName: 'Grandma' },
  };
  assert.deepEqual(resolveStoryViewer(readerSession, 'supabase'), {
    id: 'person-grandma',
    role: 'reader',
  });
  assert.deepEqual(resolveStoryViewer(readerSession, 'local'), {
    id: 'person-grandma',
    role: 'reader',
  });

  const rolelessSession = {
    identity: { id: 'supabase-user', displayName: 'Signed-in account' },
  };
  assert.equal(
    resolveStoryViewer(rolelessSession, 'supabase'),
    null,
    'Supabase sessions without a role must not become Parent',
  );
  assert.equal(
    resolveStoryViewer(rolelessSession, 'local'),
    null,
    'signed-in without role fails closed even in local mode',
  );

  const parentSession = {
    identity: { id: 'person-parent', role: 'parent', displayName: 'Sample Parent' },
  };
  assert.deepEqual(resolveStoryViewer(parentSession, 'local'), {
    id: 'person-parent',
    role: 'parent',
  }, 'an explicit local demo Parent session grants the Parent viewer');

  console.log('Signed-out Story viewer resolution passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
