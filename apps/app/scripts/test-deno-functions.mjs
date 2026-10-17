import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const functionsDirectory = resolve(scriptDirectory, '../../../supabase/functions');
const localDeno = join(homedir(), '.deno', 'bin', 'deno');

function works(command) {
  const result = spawnSync(command, ['--version'], { stdio: 'ignore' });
  return !result.error && result.status === 0;
}

const deno = works('deno') ? 'deno' : works(localDeno) ? localDeno : undefined;
if (!deno) {
  if (process.env.CI === 'true') {
    console.error('Deno is required in CI to run Supabase function tests');
    process.exit(1);
  }
  console.log('Deno not found; skipping Supabase function tests');
  process.exit(0);
}

const result = spawnSync(deno, ['test', functionsDirectory], { stdio: 'inherit' });
if (result.error) {
  console.error(`Could not run Deno tests: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
