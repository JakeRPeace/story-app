import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(DEFAULT_SCRIPTS_DIR, '..');

export const TEST_SCRIPT_PATTERN = /^test-.*\.(?:mjs|cjs)$/;

export const EXCLUDE = Object.freeze({
  'test-check-test-harness.mjs':
    'CI runs it separately via pnpm run check:test-harness (.github/workflows/checks.yml).',
});

export function normalizeExcludeName(raw) {
  return raw.trim().replace(/^\.\//, '').replace(/^scripts\//, '');
}

function addCsvExcludes(target, csv) {
  for (const part of csv.split(',')) {
    const normalized = normalizeExcludeName(part);
    if (normalized) target.add(normalized);
  }
}

export function parseSweepArgs(argv, env = process.env) {
  let list = false;
  const extraExcludes = new Set();

  if (env.SWEEP_EXCLUDE) {
    addCsvExcludes(extraExcludes, env.SWEEP_EXCLUDE);
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--list') {
      list = true;
    } else if (arg === '--exclude') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('Missing value for --exclude. Usage: node scripts/run-test-sweep.mjs [--list] [--exclude <name>]');
      }
      addCsvExcludes(extraExcludes, value);
      i += 1;
    } else if (arg.startsWith('--exclude=')) {
      const value = arg.slice('--exclude='.length);
      if (!value) {
        throw new Error('Missing value for --exclude=. Usage: node scripts/run-test-sweep.mjs [--list] [--exclude <name>]');
      }
      addCsvExcludes(extraExcludes, value);
    } else {
      throw new Error(`Unknown argument: ${arg}. Usage: node scripts/run-test-sweep.mjs [--list] [--exclude <name>]`);
    }
  }

  return { list, extraExcludes };
}

export function discoverTestScripts({
  scriptsDir = DEFAULT_SCRIPTS_DIR,
  extraExcludes = new Set(),
} = {}) {
  return readdirSync(scriptsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && TEST_SCRIPT_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .filter((name) => !Object.hasOwn(EXCLUDE, name) && !extraExcludes.has(name))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let parsed;
  try {
    parsed = parseSweepArgs(process.argv.slice(2), process.env);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  }

  const scripts = discoverTestScripts({ extraExcludes: parsed.extraExcludes });

  if (parsed.list) {
    for (const file of scripts) {
      console.log(`scripts/${file}`);
    }
    process.exit(0);
  }

  for (const file of scripts) {
    const relPath = `scripts/${file}`;
    const result = spawnSync(process.execPath, [relPath], {
      cwd: APP_DIR,
      stdio: 'inherit',
      env: process.env,
    });
    if (result.error) {
      console.error(`test:sweep failed to launch ${relPath}: ${result.error.message}`);
      process.exit(1);
    }
    if (result.status !== 0) {
      const detail = result.signal ? `signal ${result.signal}` : `exit ${result.status ?? 1}`;
      console.error(`test:sweep failed in ${relPath} (${detail})`);
      process.exit(result.status ?? 1);
    }
  }

  console.log(`test:sweep passed (${scripts.length} scripts).`);
}
