import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'auth-redirect-'));
try {
  const source = await readFile(new URL('../src/auth/auth-redirect.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'auth-redirect.mjs');
  await writeFile(modulePath, outputText);
  const { AUTH_CALLBACK_PATH, resolveAuthRedirectUrl } = await import(pathToFileURL(modulePath));

  assert.equal(AUTH_CALLBACK_PATH, '/auth/callback');
  assert.equal(
    resolveAuthRedirectUrl(' https://app.example.com/auth/callback ', () => {
      throw new Error('The override should take priority');
    }),
    'https://app.example.com/auth/callback',
  );

  let requestedPath;
  assert.equal(
    resolveAuthRedirectUrl('  ', (path) => {
      requestedPath = path;
      return 'com.alipeace.familystory://auth/callback';
    }),
    'com.alipeace.familystory://auth/callback',
  );
  assert.equal(requestedPath, '/auth/callback');
  console.log('Auth redirect helper passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
