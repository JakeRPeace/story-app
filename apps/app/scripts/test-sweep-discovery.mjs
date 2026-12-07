import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXCLUDE } from './run-test-sweep.mjs';

const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(SCRIPTS_DIR, '..');
const EXPECTED_SWEEP_COMMAND = 'node scripts/run-test-sweep.mjs';
const REGISTER_FIX_MESSAGE =
  "Don't register tests in package.json; name the file scripts/test-*.mjs and run-test-sweep.mjs picks it up";

function validatePackageSweepScript(pkg, sourceLabel) {
  const actual = pkg?.scripts?.['test:sweep'];
  if (actual !== EXPECTED_SWEEP_COMMAND) {
    return `${REGISTER_FIX_MESSAGE} (found ${JSON.stringify(actual)} in ${sourceLabel})`;
  }
  return null;
}

function runList(extraArgs = [], envOverrides = {}) {
  const env = { ...process.env };
  delete env.SWEEP_EXCLUDE;
  Object.assign(env, envOverrides);

  const stdout = execFileSync(
    process.execPath,
    ['scripts/run-test-sweep.mjs', '--list', ...extraArgs],
    { cwd: APP_DIR, encoding: 'utf8', env },
  );

  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

// Regression fixture reconstructed from commit 7dc9fdd (pre-auto-discovery && chain).
const preFix7dc9fddPkg = {
  scripts: {
    'test:sweep':
      'node scripts/test-auth-redirect.mjs && node scripts/test-story-prompts.mjs',
  },
};
const fixtureError = validatePackageSweepScript(preFix7dc9fddPkg, 'fixture:7dc9fdd');
assert.ok(
  fixtureError && fixtureError.includes(REGISTER_FIX_MESSAGE),
  `Expected old &&-chain test:sweep fixture to fail with guidance, got: ${fixtureError}`,
);

// (a) package.json test:sweep must be exactly `node scripts/run-test-sweep.mjs`.
const pkgPath = process.env.SWEEP_PACKAGE_JSON
  ? resolve(process.env.SWEEP_PACKAGE_JSON)
  : resolve(APP_DIR, 'package.json');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const liveError = validatePackageSweepScript(pkg, pkgPath);
if (liveError) assert.fail(liveError);

// (b) --list covers every scripts/test-* file except the explicit EXCLUDE list.
const allTestFiles = readdirSync(SCRIPTS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.startsWith('test-'))
  .map((entry) => entry.name)
  .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

for (const [excludedFile, reason] of Object.entries(EXCLUDE)) {
  assert.ok(
    typeof reason === 'string' && reason.trim().length > 0,
    `EXCLUDE entry "${excludedFile}" in scripts/run-test-sweep.mjs must include a non-empty reason`,
  );
  assert.ok(
    allTestFiles.includes(excludedFile),
    `EXCLUDE entry "${excludedFile}" in scripts/run-test-sweep.mjs does not exist under scripts/`,
  );
}

const listedPaths = runList();
for (const entry of listedPaths) {
  assert.ok(
    entry.startsWith('scripts/'),
    `Expected --list entry to start with "scripts/", got: ${entry}`,
  );
}
const listedFiles = listedPaths.map((entry) => entry.slice('scripts/'.length));
const expectedFiles = allTestFiles.filter((name) => !Object.hasOwn(EXCLUDE, name));

const missing = expectedFiles.filter((name) => !listedFiles.includes(name));
const extra = listedFiles.filter((name) => !expectedFiles.includes(name));
assert.deepEqual(
  listedFiles,
  expectedFiles,
  `run-test-sweep.mjs --list mismatch (missing: ${JSON.stringify(missing)}, unexpected: ${JSON.stringify(extra)}). Name sweep tests scripts/test-*.mjs or .cjs, or add an explicit EXCLUDE reason in scripts/run-test-sweep.mjs.`,
);
assert.ok(
  listedFiles.includes('test-sweep-discovery.mjs'),
  'Expected test-sweep-discovery.mjs to be auto-discovered by run-test-sweep.mjs',
);

// Verify --exclude and SWEEP_EXCLUDE filtering via --list.
const flagFiltered = runList(['--exclude', 'test-storage-crash.mjs']);
assert.equal(flagFiltered.length, listedPaths.length - 1);
assert.ok(!flagFiltered.includes('scripts/test-storage-crash.mjs'));

const envFiltered = runList([], {
  SWEEP_EXCLUDE: 'test-storage-crash.mjs, scripts/test-deno-functions.mjs',
});
assert.equal(envFiltered.length, listedPaths.length - 2);
assert.ok(!envFiltered.includes('scripts/test-storage-crash.mjs'));
assert.ok(!envFiltered.includes('scripts/test-deno-functions.mjs'));

console.log(
  `Test sweep discovery checks passed (${listedFiles.length} discovered, ${Object.keys(EXCLUDE).length} excluded).`,
);
