import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkTestHarness } from './check-test-harness.mjs';

const tempDir = await mkdtemp(join(tmpdir(), 'check-test-harness-'));

try {
  // Reconstructed pre-fix af744ca^ duplicated ts.transpileModule + Module._load harness.
  await writeFile(
    join(tempDir, 'test-legacy-screen.mjs'),
    [
      "import Module from 'node:module';",
      "import ts from 'typescript';",
      'const prev = Module._load;',
      "Module._load = (req) => (req === '@/components/themed-text' ? {} : prev(req));",
      "const js = ts.transpileModule('export const x = 1;', { compilerOptions: {} }).outputText;",
      'console.log(js);',
    ].join('\n'),
  );
  // Migrated script using the shared loader.
  await writeFile(
    join(tempDir, 'test-migrated.mjs'),
    [
      "import { loadTsModule } from './ts-test-loader.mjs';",
      "const { resolveStoryViewer } = loadTsModule('@/auth/story-viewer');",
      'console.log(resolveStoryViewer);',
    ].join('\n'),
  );

  // 1. Unallowlisted direct transpileModule + Module._load must fail and name the fix.
  const unallowlisted = checkTestHarness({ scriptsDir: tempDir, allowlist: [] });
  assert.equal(unallowlisted.ok, false, 'catches unallowlisted ts.transpileModule and Module._load');
  assert.ok(
    unallowlisted.errors.some(
      (line) =>
        line.includes('test-legacy-screen.mjs') &&
        line.includes('ts.transpileModule') &&
        line.includes('loadTsModule from ts-test-loader.mjs'),
    ),
    'transpileModule error names loadTsModule from ts-test-loader.mjs',
  );
  assert.ok(
    unallowlisted.errors.some(
      (line) =>
        line.includes('test-legacy-screen.mjs') &&
        line.includes('Module._load') &&
        line.includes('loadTsModule from ts-test-loader.mjs'),
    ),
    'Module._load error names loadTsModule from ts-test-loader.mjs',
  );

  // 2. Allowlisted legacy script without Module._load passes; stale migrated allowlist entry fails.
  await writeFile(
    join(tempDir, 'test-legacy-screen.mjs'),
    [
      "import ts from 'typescript';",
      "const js = ts.transpileModule('export const x = 1;', { compilerOptions: {} }).outputText;",
      'console.log(js);',
    ].join('\n'),
  );
  const allowlistedPass = checkTestHarness({
    scriptsDir: tempDir,
    allowlist: ['test-legacy-screen.mjs'],
  });
  assert.equal(allowlistedPass.ok, true, 'allowlisted legacy transpile script passes');

  const staleAllowlist = checkTestHarness({
    scriptsDir: tempDir,
    allowlist: ['test-legacy-screen.mjs', 'test-migrated.mjs'],
  });
  assert.equal(staleAllowlist.ok, false, 'migrated script still in allowlist fails');
  assert.ok(
    staleAllowlist.errors.some(
      (line) => line.includes('test-migrated.mjs') && line.includes('Stale allowlist entry'),
    ),
    'stale allowlist error names the migrated file',
  );

  // 3. Migrated-only tree with empty allowlist passes.
  await rm(join(tempDir, 'test-legacy-screen.mjs'));
  const cleanTree = checkTestHarness({ scriptsDir: tempDir, allowlist: [] });
  assert.equal(cleanTree.ok, true, 'clean migrated tree passes with empty allowlist');

  console.log('Test harness ratchet self-tests passed.');
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
