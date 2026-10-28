import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'web-invitation-capture-'));
const pendingKey = 'family-story.pending-invitation';
const token = 'SyntheticToken_00000000000000000001';
let importSequence = 0;

function makeBrowser(href, pendingValue) {
  let currentHref = new URL(href, 'https://app.example.com').href;
  const entries = [currentHref];
  const handlers = new Map();
  const replacementCalls = [];
  const values = new Map();
  if (pendingValue !== undefined) values.set(pendingKey, pendingValue);

  const location = {};
  Object.defineProperty(location, 'href', {
    get: () => currentHref,
    set: (value) => { currentHref = new URL(value, currentHref).href; },
  });
  Object.defineProperty(location, 'pathname', { get: () => new URL(currentHref).pathname });
  Object.defineProperty(location, 'search', { get: () => new URL(currentHref).search });
  Object.defineProperty(location, 'hash', { get: () => new URL(currentHref).hash });

  const history = {
    state: { fixture: 'synthetic-history-state' },
    get length() { return entries.length; },
    replaceState(state, title, path) {
      replacementCalls.push({ state, title, path });
      currentHref = new URL(path, currentHref).href;
      entries[entries.length - 1] = currentHref;
    },
  };
  const localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const browser = {
    location,
    history,
    localStorage,
    addEventListener(type, handler) {
      const listeners = handlers.get(type) ?? new Set();
      listeners.add(handler);
      handlers.set(type, listeners);
    },
    dispatch(type) {
      for (const handler of handlers.get(type) ?? []) handler({ type });
    },
    setHref(value) { location.href = value; },
    entries,
    replacementCalls,
    values,
    handlers,
  };
  return browser;
}

async function loadCapture(browser) {
  if (browser) globalThis.window = browser;
  else delete globalThis.window;
  const url = `${pathToFileURL(join(directory, 'web-invitation-capture.mjs')).href}?case=${importSequence++}`;
  return import(url);
}

try {
  const pendingSource = await readFile(new URL('../src/auth/pending-invitation.ts', import.meta.url), 'utf8');
  const captureSource = await readFile(new URL('../src/auth/web-invitation-capture.web.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'pending-invitation.mjs'), ts.transpileModule(pendingSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);
  const captureOutput = ts.transpileModule(captureSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace("from './pending-invitation'", "from './pending-invitation.mjs'");
  await writeFile(join(directory, 'web-invitation-capture.mjs'), captureOutput);

  const nativeSource = await readFile(new URL('../src/auth/web-invitation-capture.ts', import.meta.url), 'utf8');
  await writeFile(join(directory, 'native-capture.mjs'), ts.transpileModule(nativeSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);

  const browser = makeBrowser(`/auth/callback?code=c#token=${token}`);
  const capture = await loadCapture(browser);
  const initialLength = browser.history.length;
  assert.equal(new URL(browser.location.href).pathname + new URL(browser.location.href).search, '/auth/callback?code=c');
  assert.deepEqual(capture.getWebInvitationCaptureSnapshot(), { token, sequence: 1 }, 'captures the initial fragment token in memory');
  assert.equal(browser.history.length, initialLength, 'initial cleanup uses replaceState without adding history');
  assert.equal(browser.entries.some((entry) => entry.includes(token)), false, 'no history entry retains the token');
  assert.equal(browser.replacementCalls[0].state, browser.history.state, 'preserves the existing history state');
  assert.equal(JSON.stringify(browser.replacementCalls[0]).includes(token), false, 'does not put the token in the replacement state or URL');
  assert.equal(browser.replacementCalls[0].path, '/auth/callback?code=c', 'keeps the auth code query for the exchange');
  assert.equal(browser.handlers.get('hashchange')?.size, 1, 'installs the hashchange listener at module load');
  assert.equal(browser.handlers.get('popstate')?.size, 1, 'installs the popstate listener at module load');

  const repeatedToken = 'SyntheticToken_00000000000000000002';
  const lengthBeforeHashchange = browser.history.length;
  browser.setHref(`/auth/callback?code=c#token=${repeatedToken}`);
  browser.dispatch('hashchange');
  assert.equal(new URL(browser.location.href).hash, '', 'strips a later hashchange fragment');
  assert.deepEqual(capture.getWebInvitationCaptureSnapshot(), { token: repeatedToken, sequence: 2 }, 'captures a later fragment token');
  assert.equal(browser.history.length, lengthBeforeHashchange, 'later hash cleanup does not add a history entry');
  assert.equal(browser.entries.some((entry) => entry.includes(repeatedToken)), false, 'replaces the token-bearing entry');

  const lengthBeforeRepeat = browser.history.length;
  browser.setHref(`/auth/callback#token=${repeatedToken}`);
  browser.dispatch('hashchange');
  assert.deepEqual(capture.getWebInvitationCaptureSnapshot(), { token: repeatedToken, sequence: 3 }, 'captures the same token again as a new invitation event');
  assert.equal(browser.history.length, lengthBeforeRepeat, 'reopening the same token does not grow history');

  const queryTokenBrowser = makeBrowser(`/auth/callback?code=c&token_hash=h&type=invite&token=${token}#`);
  const queryCapture = await loadCapture(queryTokenBrowser);
  const queryUrl = new URL(queryTokenBrowser.location.href);
  assert.equal(queryUrl.pathname + queryUrl.search, '/auth/callback?code=c&token_hash=h&type=invite', 'removes only the token query and fragment');
  assert.deepEqual(queryCapture.getWebInvitationCaptureSnapshot(), { sequence: 0 }, 'ignores a token query');

  const validPending = JSON.stringify({ token, expiresAt: Date.now() + 60_000 });
  const invalidEntries = [
    ['expired', JSON.stringify({ token, expiresAt: Date.now() - 1 })],
    ['malformed JSON', '{not-json'],
    ['invalid token', JSON.stringify({ token: 'invalid!', expiresAt: Date.now() + 60_000 })],
  ];
  for (const path of ['/', '/auth/callback']) {
    const validBrowser = makeBrowser(path, validPending);
    await loadCapture(validBrowser);
    assert.equal(validBrowser.values.get(pendingKey), validPending, `keeps valid pending state on ${path}`);
    for (const [description, value] of invalidEntries) {
      const invalidBrowser = makeBrowser(path, value);
      await loadCapture(invalidBrowser);
      assert.equal(invalidBrowser.values.has(pendingKey), false, `clears ${description} on ${path}`);
    }
  }

  const historyBrowser = makeBrowser(`/auth/callback#token=${token}`);
  const historyCapture = await loadCapture(historyBrowser);
  const pending = await import(pathToFileURL(join(directory, 'pending-invitation.mjs')).href);
  await pending.savePendingInvitation(historyCapture.getWebInvitationCaptureSnapshot().token, historyBrowser.localStorage);
  historyBrowser.setHref('/');
  await loadCapture(historyBrowser);
  historyBrowser.setHref('/auth/callback');
  await loadCapture(historyBrowser);
  assert.equal(await pending.loadPendingInvitation(historyBrowser.localStorage), token, 'retains the invitation across back and forward app starts');

  const noWindowCapture = await loadCapture(undefined);
  assert.deepEqual(noWindowCapture.getWebInvitationCaptureSnapshot(), { sequence: 0 });

  const emptyWindowCapture = await loadCapture({});
  assert.deepEqual(emptyWindowCapture.getWebInvitationCaptureSnapshot(), { sequence: 0 });
  let listenerCalls = 0;
  const missingLocationCapture = await loadCapture({ addEventListener() { listenerCalls++; } });
  assert.equal(listenerCalls, 0);
  assert.deepEqual(missingLocationCapture.getWebInvitationCaptureSnapshot(), { sequence: 0 });

  const locationDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const listenerDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'addEventListener');
  try {
    delete globalThis.location;
    delete globalThis.addEventListener;
    const globalWindowCapture = await loadCapture(globalThis);
    assert.deepEqual(globalWindowCapture.getWebInvitationCaptureSnapshot(), { sequence: 0 });
    const nativeModule = await import(pathToFileURL(join(directory, 'native-capture.mjs')).href);
    const snapshot = nativeModule.getWebInvitationCaptureSnapshot();
    assert.deepEqual(snapshot, { sequence: 0 });
    assert.equal(nativeModule.getWebInvitationCaptureSnapshot(), snapshot);
    assert.equal(Object.isFrozen(snapshot), true);
    const unsubscribe = nativeModule.subscribeToWebInvitationCapture(() => { throw new Error('unexpected notification'); });
    assert.equal(typeof unsubscribe, 'function');
    nativeModule.clearCapturedWebInvitationToken(0);
    unsubscribe();
    assert.equal(nativeModule.getWebInvitationCaptureSnapshot(), snapshot);
    assert.deepEqual(Object.keys(nativeModule), Object.keys(globalWindowCapture));
  } finally {
    if (locationDescriptor) Object.defineProperty(globalThis, 'location', locationDescriptor);
    else delete globalThis.location;
    if (listenerDescriptor) Object.defineProperty(globalThis, 'addEventListener', listenerDescriptor);
    else delete globalThis.addEventListener;
  }

  console.log('Web invitation capture passed.');
} finally {
  delete globalThis.window;
  await rm(directory, { recursive: true, force: true });
}
