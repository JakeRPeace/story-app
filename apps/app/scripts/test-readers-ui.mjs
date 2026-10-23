import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'readers-ui-'));
try {
  const source = await readFile(new URL('../src/components/readers/readers-helpers.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'readers-helpers.mjs');
  await writeFile(modulePath, outputText);
  const { getInitialSelectedBookshelfIds, isReadersFeatureEnabled } = await import(pathToFileURL(modulePath));

  assert.equal(isReadersFeatureEnabled(undefined), false, 'unset Readers flag is off');
  assert.equal(isReadersFeatureEnabled('off'), false, 'off Readers flag is off');
  assert.equal(isReadersFeatureEnabled('ON '), false, 'Readers flag parsing is case and whitespace sensitive');
  assert.equal(isReadersFeatureEnabled('on'), true, 'exact on Readers flag is enabled');

  assert.deepEqual(getInitialSelectedBookshelfIds('owned-shelf', ['owned-shelf', 'another-shelf']), ['owned-shelf']);
  assert.deepEqual(getInitialSelectedBookshelfIds('not-owned', ['owned-shelf']), [], 'drops an initial Bookshelf the Parent does not own');
  assert.deepEqual(getInitialSelectedBookshelfIds('', ['owned-shelf']), [], 'does not select when no initial Bookshelf is provided');

  console.log('Readers UI helper passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
