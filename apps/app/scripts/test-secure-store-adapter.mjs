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
  const events = [];
  const accessible = 7;
  const secureStoreMock = {
    AFTER_FIRST_UNLOCK: accessible,
    async getItemAsync(key) { events.push(`get:${key}`); return values.get(key) ?? null; },
    async setItemAsync(key, value, options) {
      assert.ok(Buffer.byteLength(value, 'utf8') <= SECURE_STORE_VALUE_LIMIT_BYTES, `${key} fits SecureStore's value limit`);
      assert.equal(options?.keychainAccessible, accessible, 'writes use AFTER_FIRST_UNLOCK when available');
      values.set(key, value);
      writes.push(key);
      events.push(`set:${key}`);
    },
    async deleteItemAsync(key) { events.push(`delete:${key}`); values.delete(key); },
  };
  const storage = createSecureStoreAdapter(secureStoreMock);

  assert.equal(sanitizeSecureStoreKey('auth/session key'), 'auth_session_key');
  await storage.setItem('auth/session key', 'small session');
  assert.equal(await storage.getItem('auth/session key'), 'small session');
  assert.equal(values.has('auth_session_key'), true, 'sanitized key is used with SecureStore');

  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  let firstGeneration;
  let secondGeneration;
  try {
    const largeValue = 'a'.repeat(5000);
    events.length = 0;
    await storage.setItem('auth/session key', largeValue);
    const firstPointer = values.get('auth_session_key.n');
    const firstMatch = /^g:([^:]+):3$/.exec(firstPointer);
    assert.ok(firstMatch, 'the pointer stores a generation and count');
    firstGeneration = firstMatch[1];
    assert.equal(await storage.getItem('auth/session key'), largeValue, 'large values round trip across chunks');
    assert.equal(warnings.length, 1, 'large values produce one size warning');
    assert.equal(values.has('auth_session_key'), false, 'chunked data removes the stale direct value');
    assert.ok(values.has(`auth_session_key.g.${firstGeneration}.0`));
    assert.ok(values.has(`auth_session_key.g.${firstGeneration}.2`));
    const firstChunkWrite = events.findIndex(event => event === `set:auth_session_key.g.${firstGeneration}.2`);
    const firstPointerWrite = events.findIndex(event => event === 'set:auth_session_key.n');
    assert.ok(firstChunkWrite >= 0 && firstChunkWrite < firstPointerWrite,
      'all fresh generation chunks are written before the pointer commit');

    const unicodeValue = '💐'.repeat(1025);
    events.length = 0;
    await storage.setItem('auth/session key', unicodeValue);
    const secondMatch = /^g:([^:]+):3$/.exec(values.get('auth_session_key.n'));
    assert.ok(secondMatch);
    secondGeneration = secondMatch[1];
    assert.notEqual(secondGeneration, firstGeneration, 'each chunked write uses a fresh generation');
    assert.equal(await storage.getItem('auth/session key'), unicodeValue, 'UTF-8 chunks preserve multibyte characters');
    assert.ok(values.has(`auth_session_key.g.${secondGeneration}.2`));
    const pointerCommit = events.indexOf('set:auth_session_key.n');
    const oldChunkDelete = events.indexOf(`delete:auth_session_key.g.${firstGeneration}.0`);
    assert.ok(pointerCommit >= 0 && oldChunkDelete > pointerCommit,
      'old generation chunks are deleted only after the pointer commit');
    assert.equal(values.has(`auth_session_key.g.${firstGeneration}.0`), false);

    events.length = 0;
    await storage.setItem('auth/session key', 'short again');
    assert.equal(await storage.getItem('auth/session key'), 'short again');
    assert.equal(values.has('auth_session_key.n'), false);
    assert.equal(values.has(`auth_session_key.g.${secondGeneration}.0`), false,
      'short writes clear old generation chunks after switching to the direct value');
    assert.equal(values.has('auth_session_key.g'), false, 'short writes clear the generation inventory');
    assert.ok(events.indexOf('set:auth_session_key') < events.indexOf('delete:auth_session_key.n'));
    assert.ok(events.indexOf('delete:auth_session_key.n') < events.indexOf(`delete:auth_session_key.g.${secondGeneration}.0`));
  } finally {
    console.warn = originalWarn;
  }

  const safeKey = 'auth_session_key';
  const generationA = 'interruptedA';
  const generationB = 'interruptedB';
  values.set(`${safeKey}.n`, 'corrupt-count');
  values.set(`${safeKey}.g`, JSON.stringify(['legacy', generationA, generationB]));
  for (const generation of [generationA, generationB]) {
    values.set(`${safeKey}.g.${generation}.0`, 'part-0');
    values.set(`${safeKey}.g.${generation}.1`, 'part-1');
  }
  values.set(`${safeKey}.0`, 'legacy-0');
  values.set(`${safeKey}.1`, 'legacy-1');
  events.length = 0;
  await storage.removeItem('auth/session key');
  assert.equal([...values.keys()].some(key => key.startsWith(safeKey)), false,
    'remove clears the direct key, metadata, legacy chunks, and all registered generations');
  for (const generation of [generationA, generationB]) {
    const remove0 = events.indexOf(`delete:${safeKey}.g.${generation}.0`);
    const remove1 = events.indexOf(`delete:${safeKey}.g.${generation}.1`);
    assert.ok(remove0 >= 0 && remove1 > remove0, 'corrupt-count cleanup deletes each generation sequentially');
  }

  const orphanGeneration = 'orphanGeneration';
  values.delete(`${safeKey}.n`);
  values.set(`${safeKey}.g`, JSON.stringify([orphanGeneration]));
  values.set(`${safeKey}.g.${orphanGeneration}.0`, 'orphan');
  await storage.removeItem('auth/session key');
  assert.equal([...values.keys()].some(key => key.startsWith(safeKey)), false,
    'a missing pointer still clears every generation in the inventory');
  assert.ok(writes.length > 0);
  console.info('SecureStore adapter tests passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
