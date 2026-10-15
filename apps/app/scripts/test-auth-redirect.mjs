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
  const { APP_AUTH_SCHEME, AUTH_CALLBACK_PATH, isAllowedDevelopmentAuthRedirect, resolveAuthRedirectUrl } = await import(pathToFileURL(modulePath));

  assert.equal(AUTH_CALLBACK_PATH, '/auth/callback');
  assert.equal(APP_AUTH_SCHEME, 'com.alipeace.familystory:');
  assert.equal(
    resolveAuthRedirectUrl(' https://app.example.com/auth/callback ', () => {
      throw new Error('The override should take priority');
    }, true),
    'https://app.example.com/auth/callback',
  );

  let requestedPath;
  assert.equal(
    resolveAuthRedirectUrl('  ', (path) => {
      requestedPath = path;
      return 'com.alipeace.familystory://auth/callback';
    }, true),
    'com.alipeace.familystory://auth/callback',
  );
  assert.equal(requestedPath, '/auth/callback');

  for (const allowed of [
    'com.alipeace.familystory://auth/callback',
    'http://localhost:8081/auth/callback',
    'https://preview.example.com/auth/callback',
  ]) assert.equal(isAllowedDevelopmentAuthRedirect(allowed), true, `${allowed} is allowed in development`);
  for (const rejected of [
    'exp://192.168.0.2:8081/--/auth/callback',
    'http://localhost:8082/auth/callback',
    'http://example.com/auth/callback',
    'ftp://example.com/auth/callback',
    'https://user@example.com/auth/callback',
  ]) {
    assert.equal(isAllowedDevelopmentAuthRedirect(rejected), false, `${rejected} is rejected in development`);
    assert.throws(() => resolveAuthRedirectUrl(rejected, () => 'unused', true), /Unsupported development/);
    assert.equal(resolveAuthRedirectUrl(rejected, () => 'unused', false), rejected, 'production overrides remain exact');
  }
  assert.throws(() => resolveAuthRedirectUrl(undefined, () => 'exp://invalid/auth/callback', true), /Unsupported development/);

  const callbackSource = await readFile(new URL('../src/app/auth/callback.tsx', import.meta.url), 'utf8');
  assert.match(callbackSource, /exchangeCodeForSession\(code\)/);
  assert.match(callbackSource, /router\.replace\('\/auth\/callback'\)/);
  assert.match(callbackSource, /window\.history\.replaceState/);
  assert.match(callbackSource, /setTimeout\(\(\) => \{[\s\S]*?clearBrowserCodeParam\(\);[\s\S]*?router\.replace\('\/'\);[\s\S]*?\}, 300\)/);
  console.log('Auth redirect helper passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
