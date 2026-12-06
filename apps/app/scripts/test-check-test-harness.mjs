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
  // Shared loader itself is exempt.
  await writeFile(
    join(tempDir, 'ts-test-loader.mjs'),
    [
      "import Module from 'node:module';",
      "import ts from 'typescript';",
      'export const load = () => ({ prev: Module._load, js: ts.transpileModule("export const x = 1;", {}) });',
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

  // 1. Direct transpileModule + Module._load must fail and name the fix.
  const combined = checkTestHarness({ scriptsDir: tempDir });
  assert.equal(combined.ok, false, 'catches direct ts.transpileModule and Module._load');
  assert.ok(
    combined.errors.some(
      (line) =>
        line.includes('test-legacy-screen.mjs') &&
        line.includes('ts.transpileModule') &&
        line.includes('loadTsModule from ts-test-loader.mjs'),
    ),
    'transpileModule error names loadTsModule from ts-test-loader.mjs',
  );
  assert.ok(
    combined.errors.some(
      (line) =>
        line.includes('test-legacy-screen.mjs') &&
        line.includes('Module._load') &&
        line.includes('loadTsModule from ts-test-loader.mjs'),
    ),
    'Module._load error names loadTsModule from ts-test-loader.mjs',
  );

  // 2. Standalone direct ts.transpileModule (e.g. pre-fix 633ee37 legacy scripts) also fails.
  await writeFile(
    join(tempDir, 'test-legacy-screen.mjs'),
    [
      "import ts from 'typescript';",
      "const js = ts.transpileModule('export const x = 1;', { compilerOptions: {} }).outputText;",
      'console.log(js);',
    ].join('\n'),
  );
  const transpileOnly = checkTestHarness({ scriptsDir: tempDir });
  assert.equal(transpileOnly.ok, false, 'catches standalone ts.transpileModule with no allowlist');
  assert.ok(
    transpileOnly.errors.some(
      (line) =>
        line.includes('test-legacy-screen.mjs') &&
        line.includes('ts.transpileModule') &&
        line.includes('loadTsModule from ts-test-loader.mjs'),
    ),
    'standalone transpileModule error names loadTsModule from ts-test-loader.mjs',
  );

  // 3. Migrated-only tree passes (with ts-test-loader.mjs exempt).
  await rm(join(tempDir, 'test-legacy-screen.mjs'));
  const cleanTree = checkTestHarness({ scriptsDir: tempDir });
  assert.equal(cleanTree.ok, true, 'clean migrated tree passes');
  assert.equal(cleanTree.checkedCount, 1, 'counts only non-loader scripts');

  console.log('Test harness check self-tests passed.');
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
