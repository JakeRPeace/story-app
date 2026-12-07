import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDirectory, '../../..');
const functionsDirectory = resolve(repoRoot, 'supabase/functions');
// story-prompts imports the shared sanitizer that Metro bundles from the app.
const sharedSanitizerDirectory = resolve(repoRoot, 'apps/app/src/shared');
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

// Read access stays on the functions tree plus the shared sanitizer. The
// reader-invitations index test scans handler.ts/index.ts so a setting without
// env passthrough fails.
const storyPromptsEntry = join(functionsDirectory, 'story-prompts/index.ts');
const graph = spawnSync(deno, ['info', '--json', storyPromptsEntry], { encoding: 'utf8' });
if (graph.error) {
  console.error(`Could not inspect the story-prompts module graph: ${graph.error.message}`);
  process.exit(1);
}
if (graph.status !== 0) {
  console.error(graph.stderr || graph.stdout);
  process.exit(graph.status ?? 1);
}
const sanitizerInGraph = graph.stdout.includes(`${join('apps', 'app', 'src', 'shared', 'story-prompt-sanitize.ts')}`)
  || graph.stdout.includes('apps/app/src/shared/story-prompt-sanitize.ts');
if (!sanitizerInGraph) {
  console.error('story-prompts module graph is missing apps/app/src/shared/story-prompt-sanitize.ts');
  process.exit(1);
}

const result = spawnSync(
  deno,
  ['test', `--allow-read=${functionsDirectory}`, `--allow-read=${sharedSanitizerDirectory}`, functionsDirectory],
  { stdio: 'inherit' },
);
if (result.error) {
  console.error(`Could not run Deno tests: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
