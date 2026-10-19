import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'family-setup-test-'));
try {
  const source = await readFile(new URL('../src/domain/family-setup.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'family-setup.mjs');
  await writeFile(modulePath, outputText);
  const setup = await import(pathToFileURL(modulePath));
  assert.equal(setup.normalizeFamilyName('  Bitsy\t  Rose  '), 'Bitsy Rose');
  assert.equal(setup.normalizeFamilyName('  Émile O’Neil  '), 'Émile O’Neil');
  assert.equal(setup.isValidFamilyName(' Bitsy ', 60), true);
  assert.equal(setup.isValidFamilyName('   ', 60), false);
  assert.equal(setup.isValidFamilyName('a'.repeat(61), 60), false);
  assert.deepEqual(setup.FAMILY_AVATARS.map(({ key }) => key), ['flower', 'leaf', 'bird', 'book']);
  for (const key of ['flower', 'leaf', 'bird', 'book']) assert.equal(setup.isFamilyAvatarKey(key), true);
  for (const value of [null, 'https://example.test/avatar.png', 'unknown']) assert.equal(setup.isFamilyAvatarKey(value), false);

  const migration = await readFile(new URL('../../../supabase/migrations/0012_parent_setup.sql', import.meta.url), 'utf8');
  for (const key of setup.FAMILY_AVATARS.map(({ key }) => key)) {
    assert.ok(migration.includes(`'${key}'`), `database avatar allowlist must include ${key}`);
  }
  console.log('PASS family setup: name validation, avatar keys, and migration allowlist');
} finally {
  await rm(directory, { recursive: true, force: true });
}
