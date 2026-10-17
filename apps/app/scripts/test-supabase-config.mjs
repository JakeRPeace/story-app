import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/data/supabase-config.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { normalizeSupabaseUrl, readSupabaseConfig } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

// TEST DATA ONLY: no client is created and no network requests are made.
const origin = 'https://rpnvfmdaceodbcvysdra.supabase.co';
for (const suffix of ['', '/', '///', '/rest/v1', '/rest/v1/', '/rest/v1///']) {
  assert.equal(normalizeSupabaseUrl(`  ${origin}${suffix}\n`), origin);
  assert.deepEqual(readSupabaseConfig(`${origin}${suffix}`, ' placeholder-public-key '), {
    url: origin, key: 'placeholder-public-key',
  });
}
assert.equal(normalizeSupabaseUrl(undefined), '');
assert.equal(normalizeSupabaseUrl('  '), '');
assert.equal(normalizeSupabaseUrl('http://localhost:54321/rest/v1/'), 'http://localhost:54321');
assert.equal(readSupabaseConfig(origin, 'publishable-placeholder', 'anon-placeholder').key, 'publishable-placeholder');
assert.equal(readSupabaseConfig(origin, undefined, ' anon-placeholder ').key, 'anon-placeholder');
assert.equal(readSupabaseConfig(origin, '  ', 'anon-placeholder').key, 'anon-placeholder');
for (const [url, key] of [[undefined, 'placeholder'], [origin, undefined], ['  ', 'placeholder']]) {
  assert.throws(() => readSupabaseConfig(url, key), /required/);
}
for (const url of [
  'http://example.com', 'ftp://example.com', 'https://user:placeholder@example.com',
  'https://example.com?token=placeholder', 'https://example.com#fragment', 'invalid',
]) assert.throws(() => readSupabaseConfig(url, 'placeholder'));

console.log('Supabase public configuration and URL normalization passed.');
