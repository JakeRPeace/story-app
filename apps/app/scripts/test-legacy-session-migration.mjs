import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'legacy-session-migration-'));
try {
  const source = await readFile(new URL('../src/data/legacy-session-migration.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'legacy-session-migration.mjs');
  await writeFile(modulePath, outputText);
  const { legacySupabaseSessionKeys, migrateLegacySupabaseSession } = await import(pathToFileURL(modulePath));

  const sessionKey = 'sb-project-ref-auth-token';
  const verifierKey = `${sessionKey}-code-verifier`;
  assert.deepEqual(legacySupabaseSessionKeys('https://project-ref.supabase.co'), [sessionKey, verifierKey]);

  const oldValues = new Map([
    [sessionKey, '{"access_token":"old-session"}'],
    [verifierKey, 'old-code-verifier'],
  ]);
  const secureValues = new Map([[sessionKey, '{"access_token":"new-session"}']]);
  const events = [];
  const oldStorage = {
    async getItem(key) { events.push(`old:get:${key}`); return oldValues.get(key) ?? null; },
    async setItem(key, value) { oldValues.set(key, value); },
    async removeItem(key) { events.push(`old:remove:${key}`); oldValues.delete(key); },
  };
  const secureStorage = {
    async getItem(key) { events.push(`secure:get:${key}`); return secureValues.get(key) ?? null; },
    async setItem(key, value) { events.push(`secure:set:${key}`); secureValues.set(key, value); },
    async removeItem(key) { secureValues.delete(key); },
  };

  await migrateLegacySupabaseSession(oldStorage, secureStorage, 'https://project-ref.supabase.co');
  assert.equal(secureValues.get(sessionKey), '{"access_token":"new-session"}',
    'an existing SecureStore session is preserved');
  assert.equal(secureValues.get(verifierKey), 'old-code-verifier',
    'the legacy PKCE verifier is copied when SecureStore has no value');
  assert.equal(oldValues.has(sessionKey), false, 'the old session is removed after migration');
  assert.equal(oldValues.has(verifierKey), false, 'the old PKCE verifier is removed after migration');
  assert.deepEqual(events.filter((event) => event.endsWith(sessionKey)), [
    `old:get:${sessionKey}`,
    `secure:get:${sessionKey}`,
    `secure:get:${sessionKey}`,
    `old:remove:${sessionKey}`,
  ], 'an existing secure session is re-read before removing the old copy');
  assert.deepEqual(events.filter((event) => event.endsWith(verifierKey)), [
    `old:get:${verifierKey}`,
    `secure:get:${verifierKey}`,
    `secure:set:${verifierKey}`,
    `secure:get:${verifierKey}`,
    `old:remove:${verifierKey}`,
  ], 'a copied legacy value is re-read before removing its old copy');

  const unconfirmedValues = new Map([[sessionKey, 'legacy-session']]);
  await migrateLegacySupabaseSession({
    async getItem(key) { return unconfirmedValues.get(key) ?? null; },
    async setItem() {},
    async removeItem(key) { unconfirmedValues.delete(key); },
  }, {
    async getItem() { return null; },
    async setItem() {},
    async removeItem() {},
  }, 'https://project-ref.supabase.co');
  assert.equal(unconfirmedValues.get(sessionKey), 'legacy-session',
    'the old value remains when SecureStore cannot confirm the copy');

  const retainedValues = new Map([[sessionKey, 'legacy-session']]);
  await assert.rejects(migrateLegacySupabaseSession({
    async getItem(key) { return retainedValues.get(key) ?? null; },
    async setItem() {},
    async removeItem(key) { retainedValues.delete(key); },
  }, {
    async getItem() { return null; },
    async setItem() { throw new Error('SecureStore write failed'); },
    async removeItem() {},
  }, 'https://project-ref.supabase.co'), /SecureStore write failed/);
  assert.equal(retainedValues.get(sessionKey), 'legacy-session',
    'the only copy remains when SecureStore cannot accept the migration');

  console.info('Legacy session migration tests passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
