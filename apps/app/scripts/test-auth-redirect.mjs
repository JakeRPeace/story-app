import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { ESLint } from 'eslint';
import { loadTsModule } from './ts-test-loader.mjs';

const {
  APP_AUTH_SCHEME,
  AUTH_CALLBACK_PATH,
  getConfiguredAuthLinkHost,
  isAllowedAuthRedirect,
  isAllowedDevelopmentAuthRedirect,
  isAuthCallbackPath,
  resolveAuthRedirectUrl,
} = loadTsModule('@/auth/auth-redirect');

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
  'http://127.0.0.1:8081/auth/callback',
  'http://192.168.1.101:8081/auth/callback',
  'http://10.0.0.5:8081/auth/callback',
  'http://172.16.0.5:8081/auth/callback',
  'http://172.31.255.254:8081/auth/callback',
]) assert.equal(isAllowedDevelopmentAuthRedirect(allowed), true, `${allowed} is allowed in development`);
for (const rejectedInProd of [
  'http://localhost:8081/auth/callback',
  'http://127.0.0.1:8081/auth/callback',
  'http://192.168.1.101:8081/auth/callback',
]) {
  assert.equal(isAllowedAuthRedirect(rejectedInProd, {
    isDevelopment: false,
    authLinkHost: 'links.example.test',
  }), false, `release builds reject ${rejectedInProd}`);
}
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
  'http://192.168.1.101:8082/auth/callback',
  'http://172.15.0.1:8081/auth/callback',
  'http://172.32.0.1:8081/auth/callback',
  'http://8.8.8.8:8081/auth/callback',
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

const { onRequest: callback } = loadTsModule(
  new URL('../../../web/links/functions/auth/callback.ts', import.meta.url),
);
const fallback = new Response('invitation');
const handle = (suffix) => callback({
  request: new Request('https://story.example.test/auth/callback' + suffix),
  next: async () => fallback,
});

assert.equal(await handle('/'), fallback);
for (const suffix of ['', '?token=ignored', '/?from=test']) {
  const response = await handle(suffix);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/auth/callback/');
  assert.equal(response.headers.get('cache-control'), 'no-store');
}

// Exercise the script as delivered. No request value appears in the HTML or
// retained history. The only handoff allowed is a user-initiated PKCE code.
for (const [suffix, hash, allowed] of [
  ['?code=fixture-code', '', true],
  ['/?code=fixture-code', '', true],
  ['?code=fixture-code&code=duplicate', '', false],
  ['?code=fixture-code&state=extra', '', false],
  ['?code=fixture-code', '#token=other', false],
  ['?code=fixture-code%26other%3Dbad', '', false],
  ['?error=access_denied&error_code=otp_expired', '', false],
  ['?token_hash=fixture-secret&type=magiclink', '', false],
  ['?access_token=fixture-secret', '', false],
]) {
  const response = await handle(suffix);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  const html = await response.text();
  assert.match(html, /<title>Sign in to Storytime<\/title>/);
  assert.match(html, />Open Storytime<\/button>/);
  assert.doesNotMatch(html, /fixture-|invite-preview|incomplete invitation/i);
  const button = { hidden: true, addEventListener(event, fn) { assert.equal(event, 'click'); this.click = fn; } };
  const location = new URL('https://story.example.test/auth/callback' + suffix + hash);
  const document = { getElementById: (id) => id === 'open-app' ? button : {} };
  const history = { replaceState(_state, _title, url) { location.href = new URL(url, location); } };
  runInNewContext(html.match(/<script nonce="[^"]+">([\s\S]+?)<\/script>/)[1], {
    document, location, history, URLSearchParams,
  });
  assert.equal(location.href, 'https://story.example.test/auth/callback/');
  assert.equal(button.hidden, !allowed);
  button.click?.();
  if (allowed) assert.equal(location.href, 'com.alipeace.familystory:///auth/callback?code=fixture-code');
  else assert.equal(button.click, undefined);
}

const { onRequestPost: invitePreviewPost } = loadTsModule(
  new URL('../../../web/links/functions/api/invite-preview.ts', import.meta.url),
);
const unconfiguredPreview = await invitePreviewPost({
  request: new Request('https://story.example.test/api/invite-preview', {
    method: 'POST',
    body: JSON.stringify({ token: 'a'.repeat(64) }),
  }),
  env: {},
});
assert.equal(unconfiguredPreview.status, 503);
assert.deepEqual(await unconfiguredPreview.json(), { valid: false, unavailable: true });

const malformedPreview = await invitePreviewPost({
  request: new Request('https://story.example.test/api/invite-preview', {
    method: 'POST',
    body: JSON.stringify({ token: 'short' }),
  }),
  env: { READER_INVITATION_PREVIEW_URL: 'https://preview.example.test' },
});
assert.equal(malformedPreview.status, 200);
assert.deepEqual(await malformedPreview.json(), { valid: false });

const callbackLandingHtml = await readFile(
  new URL('../../../web/links/auth/callback/index.html', import.meta.url),
  'utf8',
);
assert.match(callbackLandingHtml, /com\.alipeace\.familystory:\/\/\/auth\/callback#token=/);
assert.match(callbackLandingHtml, /unavailable\s*===\s*true/);

// Reproducible guard check: raw '/auth/callback' comparisons (as in 508e74a^ _layout.tsx)
// must fail ESLint outside src/auth/auth-redirect.ts, while auth-redirect.ts stays exempt.
const authRedirectSource = await readFile(new URL('../src/auth/auth-redirect.ts', import.meta.url), 'utf8');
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

const [exemptResult] = await eslint.lintText(authRedirectSource, {
  filePath: join(appDir, 'src/auth/auth-redirect.ts'),
});
assert.equal(
  exemptResult.messages.filter((m) => m.ruleId === 'no-restricted-syntax').length,
  0,
  'src/auth/auth-redirect.ts is exempt from the raw auth callback comparison rule',
);

console.log('Auth redirect helper passed.');
