import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Buffer } from 'node:buffer';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'secure-store-adapter-'));
try {
  const source = await readFile(new URL('../src/data/secure-store-adapter.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'secure-store-adapter.mjs');
  await writeFile(modulePath, outputText);
  const { createSecureStoreAdapter, sanitizeSecureStoreKey, SECURE_STORE_VALUE_LIMIT_BYTES } = await import(pathToFileURL(modulePath));

  const values = new Map();
  const writes = [];
  const secureStoreMock = {
    async getItemAsync(key) { return values.get(key) ?? null; },
    async setItemAsync(key, value) {
      assert.ok(Buffer.byteLength(value, 'utf8') <= SECURE_STORE_VALUE_LIMIT_BYTES, `${key} fits SecureStore's value limit`);
      values.set(key, value);
      writes.push(key);
    },
    async deleteItemAsync(key) { values.delete(key); },
  };
  const storage = createSecureStoreAdapter(secureStoreMock);

  assert.equal(sanitizeSecureStoreKey('auth/session key'), 'auth_session_key');
  await storage.setItem('auth/session key', 'small session');
  assert.equal(await storage.getItem('auth/session key'), 'small session');
  assert.equal(values.has('auth_session_key'), true, 'sanitized key is used with SecureStore');

  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    const largeValue = 'a'.repeat(5000);
    await storage.setItem('auth/session key', largeValue);
    assert.equal(await storage.getItem('auth/session key'), largeValue, 'large values round trip across chunks');
    assert.equal(values.get('auth_session_key.n'), '3');
    assert.equal(warnings.length, 1, 'large values produce one size warning');
    assert.equal(values.has('auth_session_key'), false, 'chunked data removes the stale direct value');

    const unicodeValue = '💐'.repeat(1025);
    await storage.setItem('auth/session key', unicodeValue);
    assert.equal(await storage.getItem('auth/session key'), unicodeValue, 'UTF-8 chunks preserve multibyte characters');
    assert.equal(values.get('auth_session_key.n'), '3');
    assert.equal(values.has('auth_session_key.2'), true);

    await storage.setItem('auth/session key', 'short again');
    assert.equal(await storage.getItem('auth/session key'), 'short again');
    assert.equal(values.has('auth_session_key.n'), false);
    assert.equal(values.has('auth_session_key.0'), false, 'stale chunks are deleted after a shorter write');
    assert.equal(values.has('auth_session_key.2'), false, 'all stale chunks are deleted');
  } finally {
    console.warn = originalWarn;
  }

  await storage.removeItem('auth/session key');
  assert.equal(await storage.getItem('auth/session key'), null, 'delete clears the stored session');
  assert.equal([...values.keys()].some((key) => key.startsWith('auth_session_key')), false, 'delete clears chunk metadata and chunks');
  assert.ok(writes.length > 0);
  console.info('SecureStore adapter tests passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
