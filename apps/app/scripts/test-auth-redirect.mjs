import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ESLint } from 'eslint';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'auth-redirect-'));
try {
  const source = await readFile(new URL('../src/auth/auth-redirect.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'auth-redirect.mjs');
  await writeFile(modulePath, outputText);
  const {
    APP_AUTH_SCHEME,
    AUTH_CALLBACK_PATH,
    getConfiguredAuthLinkHost,
    isAllowedAuthRedirect,
    isAllowedDevelopmentAuthRedirect,
    isAuthCallbackPath,
    resolveAuthRedirectUrl,
  } = await import(pathToFileURL(modulePath));

  assert.equal(AUTH_CALLBACK_PATH, '/auth/callback');
  assert.equal(APP_AUTH_SCHEME, 'com.alipeace.familystory:');
  for (const matchingPath of ['/auth/callback', '/auth/callback/', '/auth/callback///']) {
    assert.equal(isAuthCallbackPath(matchingPath), true, `${matchingPath} matches the auth callback path`);
  }
  for (const nonMatchingPath of [
    '',
    '/',
    '/auth/callback/extra',
    '/other/auth/callback',
    'auth/callback',
    '/auth/callback?code=fixture-code',
    null,
    undefined,
  ]) {
    assert.equal(isAuthCallbackPath(nonMatchingPath), false, `${String(nonMatchingPath)} does not match the auth callback path`);
  }
  assert.equal(
    resolveAuthRedirectUrl(' https://links.example.test/auth/callback ', () => {
      throw new Error('The override should take priority');
    }, true, 'links.example.test'),
    'https://links.example.test/auth/callback',
  );

  let requestedPath;
  assert.equal(
    resolveAuthRedirectUrl('  ', (path) => {
      requestedPath = path;
      return 'com.alipeace.familystory:///auth/callback';
    }, true),
    'com.alipeace.familystory:///auth/callback',
  );
  assert.equal(requestedPath, '/auth/callback');

  for (const allowed of [
    'com.alipeace.familystory:///auth/callback',
    'com.alipeace.familystory://auth/callback',
    'http://localhost:8081/auth/callback',
  ]) assert.equal(isAllowedDevelopmentAuthRedirect(allowed), true, `${allowed} is allowed in development`);
  assert.equal(isAllowedDevelopmentAuthRedirect('https://links.example.test/auth/callback', 'links.example.test'), true);
  assert.equal(isAllowedAuthRedirect('com.alipeace.familystory:///auth/callback', {
    isDevelopment: false,
    authLinkHost: 'links.example.test',
  }), false, 'release builds do not allow a custom-scheme redirect');
  assert.equal(isAllowedAuthRedirect('com.alipeace.familystory://auth/callback', {
    isDevelopment: false,
    authLinkHost: 'links.example.test',
  }), false, 'release builds do not allow the double-slash custom-scheme form');
  assert.equal(isAllowedAuthRedirect('https://links.example.test/auth/callback', {
    isDevelopment: false,
    authLinkHost: 'links.example.test',
  }), true, 'the configured HTTPS callback is allowed in production');
  assert.equal(isAllowedAuthRedirect('https://other.example.test/auth/callback', {
    isDevelopment: false,
    authLinkHost: 'links.example.test',
  }), false, 'release builds allow only the configured HTTPS host');

  for (const invalidHost of [
    'https://links.example.test',
    'links.example.test:8443',
    'links.example.test/auth/callback',
    '*.example.test',
    'user@links.example.test',
  ]) assert.throws(() => getConfiguredAuthLinkHost(invalidHost), /bare hostname/);

  for (const rejected of [
    'exp://192.168.0.2:8081/--/auth/callback',
    'http://localhost:8082/auth/callback',
    'http://example.com/auth/callback',
    'http://localhost:8081/other',
    'ftp://example.com/auth/callback',
    'https://user@example.com/auth/callback',
    'https://other.example.test/auth/callback',
    'https://links.example.test:8443/auth/callback',
    'https://links.example.test/auth/callback/extra',
    'https://*.example.test/auth/callback',
    'com.alipeace.familystory:///auth/callback/extra',
    'com.alipeace.familystory:///other',
  ]) {
    assert.equal(isAllowedDevelopmentAuthRedirect(rejected, 'links.example.test'), false, `${rejected} is rejected in development`);
    assert.throws(() => resolveAuthRedirectUrl(rejected, () => 'unused', true, 'links.example.test'), /Unsupported/);
    assert.throws(() => resolveAuthRedirectUrl(rejected, () => 'unused', false, 'links.example.test'), /Unsupported/);
  }
  assert.throws(() => resolveAuthRedirectUrl(undefined, () => 'exp://invalid/auth/callback', true), /Unsupported/);

  const callbackSource = await readFile(new URL('../src/app/auth/callback.tsx', import.meta.url), 'utf8');
  const callbackHelpersSource = await readFile(new URL('../src/auth/auth-callback-helpers.ts', import.meta.url), 'utf8');
  const providerSource = await readFile(new URL('../src/auth/supabase-auth-provider.tsx', import.meta.url), 'utf8');
  const entrySource = await readFile(new URL('../index.js', import.meta.url), 'utf8');
  const rootLayoutSource = await readFile(new URL('../src/app/_layout.tsx', import.meta.url), 'utf8');
  assert.ok(entrySource.indexOf("import './src/auth/web-invitation-capture'") < entrySource.indexOf("import 'expo-router/entry'"), 'captures and cleans the web URL before Expo Router loads');
  assert.match(rootLayoutSource, /router\.replace\('\/auth\/callback'\)/, 'routes a captured invitation to the callback from another screen');
  assert.match(rootLayoutSource, /subscribeToWebInvitationCapture/, 'root layout observes same-tab invitation arrivals');
  assert.match(providerSource, /Linking\.createURL\('\/auth\/callback', \{ isTripleSlashed: true \}\)/);
  assert.match(callbackSource, /exchangeCodeForSession\(code\)/);
  // Auth and invitation params are cleared in place (no extra history entry), then the browser URL is cleaned.
  assert.match(callbackHelpersSource, /router\.setParams\(\{ code: undefined, token_hash: undefined, type: undefined, invitation: undefined,/);
  assert.match(callbackHelpersSource, /nonInvitationStatusAfterCodeClear: NonInvitationCallbackStatus \| undefined/);
  assert.match(callbackSource, /const priorNonInvitationStatus = !hasAuthParam && !incomingInvitationToken/);
  assert.match(callbackSource, /nonInvitationStatusAfterCodeClear = 'complete'/);
  assert.match(callbackSource, /if \(active && !priorNonInvitationStatus\) setExchangeStatus\('error'\)/);
  assert.match(callbackHelpersSource, /replaceState\(window\.history\.state, '', cleanCallbackUrl\(window\.location\.href\)\)/);
  assert.match(callbackSource, /Platform\.OS !== 'web' \? firstParam\(params\['#'\]\) : undefined/, 'only native reads the router fragment');
  assert.match(callbackSource, /parseInvitationFragment\(platformFragment\) \?\? parseInvitationFragment\(routeFragment\)/, 'native falls back to the router fragment');
  assert.match(callbackHelpersSource, /router\.setParams\(\{ invitation: undefined, \.\.\.\(Platform\.OS !== 'web' \? \{ '#': undefined \} : \{\}\) \}\)/, 'native clears the router fragment');
  assert.match(callbackHelpersSource, /window\.history\.replaceState/);
  assert.match(callbackHelpersSource, /setTimeout\(\(\) => \{[\s\S]*?clearBrowserCodeParam\(\);[\s\S]*?router\.replace\('\/'\);[\s\S]*?\}, 300\)/);
  assert.match(callbackSource, /from '@\/auth\/auth-callback-helpers'/, 'callback route uses extracted auth helpers');

  const fallbackSource = await readFile(new URL('../../../web/links/functions/auth/callback.ts', import.meta.url), 'utf8');
  const fallbackModulePath = join(directory, 'callback-fallback.mjs');
  await writeFile(fallbackModulePath, ts.transpileModule(fallbackSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);
  const { onRequest: redirectToCallbackFallback } = await import(pathToFileURL(fallbackModulePath));
  const fallbackResponse = await redirectToCallbackFallback({
    request: new Request('https://story.example.test/auth/callback?code=fixture-code&state=fixture-state'),
    next: () => {
      throw new Error('the un-slashed callback must redirect without calling next');
    },
  });
  assert.equal(fallbackResponse.status, 308, 'the callback fallback uses its permanent redirect');
  const fallbackTarget = new URL(fallbackResponse.headers.get('location'));
  assert.equal(fallbackTarget.pathname, '/auth/callback/');
  assert.equal(fallbackTarget.search, '', 'the static callback fallback never receives the auth code query');

  let nextCalled = false;
  const staticFallbackResponse = new Response('static callback fallback', { status: 200 });
  const trailingSlashResponse = await redirectToCallbackFallback({
    request: new Request('https://story.example.test/auth/callback/'),
    next: async () => {
      nextCalled = true;
      return staticFallbackResponse;
    },
  });
  assert.equal(nextCalled, true, 'the trailing-slash callback serves the static fallback');
  assert.equal(trailingSlashResponse, staticFallbackResponse);
  assert.notEqual(trailingSlashResponse.status, 308);
  assert.equal(trailingSlashResponse.headers.get('location'), null, 'the trailing-slash callback does not redirect');

  nextCalled = false;
  const queriedTrailingSlashResponse = await redirectToCallbackFallback({
    request: new Request('https://story.example.test/auth/callback/?code=fixture-code&state=fixture-state'),
    next: () => {
      nextCalled = true;
      throw new Error('the queried trailing-slash callback must redirect without calling next');
    },
  });
  assert.equal(queriedTrailingSlashResponse.status, 308, 'the queried trailing-slash callback uses its permanent redirect');
  const queriedTrailingSlashTarget = new URL(queriedTrailingSlashResponse.headers.get('location'));
  assert.equal(queriedTrailingSlashTarget.pathname, '/auth/callback/');
  assert.equal(queriedTrailingSlashTarget.search, '', 'the static callback fallback never receives the auth code query');
  assert.equal(nextCalled, false, 'the queried trailing-slash callback does not serve the static fallback');

  // Reproducible guard check: raw '/auth/callback' comparisons (as in 508e74a^ _layout.tsx)
  // must fail ESLint outside src/auth/auth-redirect.ts, while auth-redirect.ts stays exempt.
  const appDir = fileURLToPath(new URL('..', import.meta.url));
  const eslint = new ESLint({ cwd: appDir });
  const offendingSnippet = [
    "export function check(pathname: string, AUTH_CALLBACK_PATH: string) {",
    "  const a = pathname === '/auth/callback';",
    "  const b = pathname.replace(/\\/+$/, '') === '/auth/callback';",
    "  const c = pathname !== '/auth/callback/';",
    "  const d = pathname === AUTH_CALLBACK_PATH;",
    "  return a || b || c || d;",
    "}",
  ].join('\n');
  const [offendingResult] = await eslint.lintText(offendingSnippet, {
    filePath: join(appDir, 'src/app/_layout.tsx'),
  });
  const restrictedErrors = offendingResult.messages.filter((m) => m.ruleId === 'no-restricted-syntax');
  assert.equal(restrictedErrors.length, 4, 'every raw auth callback comparison fails no-restricted-syntax');
  assert.match(restrictedErrors[0].message, /isAuthCallbackPath\(\) from @\/auth\/auth-redirect/);

  const [exemptResult] = await eslint.lintText(source, {
    filePath: join(appDir, 'src/auth/auth-redirect.ts'),
  });
  assert.equal(
    exemptResult.messages.filter((m) => m.ruleId === 'no-restricted-syntax').length,
    0,
    'src/auth/auth-redirect.ts is exempt from the raw auth callback comparison rule',
  );

  console.log('Auth redirect helper passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
