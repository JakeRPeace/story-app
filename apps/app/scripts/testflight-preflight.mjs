import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { mergedTestflightUpdateEnv, readTestflightProfileEnv } from './publish-testflight-ota.mjs';

// Runs after checkout, before dependencies are installed. Never copy worker
// credentials into set-env. Only the committed public profile switches belong there.
export function prepareTestflight(job, worker, easText, setEnv) {
  if (job !== 'build' && job !== 'update') throw new Error('Expected build or update');
  const profile = JSON.parse(easText).build.testflight;
  if (profile.environment !== 'preview' || profile.channel !== 'testflight' || profile.distribution !== 'store') {
    throw new Error('Expected the TestFlight store profile on the preview environment and testflight channel');
  }
  for (const name of ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY']) {
    if (!worker[name]?.trim()) throw new Error(`Missing ${name} in the EAS preview environment`);
  }
  if (job === 'build') return; // Build jobs already apply build.testflight.env.
  if (worker.EAS_BUILD_PROFILE !== 'testflight') throw new Error('Expected the testflight update profile');
  const flags = readTestflightProfileEnv(easText);
  const resolved = mergedTestflightUpdateEnv(flags, {});
  for (const name of Object.keys(flags)) {
    if (!name.startsWith('EXPO_PUBLIC_')) throw new Error(`Unexpected TestFlight switch: ${name}`);
    const value = resolved[name];
    if (value === undefined) throw new Error(`TestFlight switch ${name} was stripped during env merge`);
    setEnv(name, value);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const easText = readFileSync(new URL('../eas.json', import.meta.url), 'utf8');
  prepareTestflight(process.argv[2], process.env, easText, (name, value) => {
    execFileSync('set-env', [name, value], { stdio: 'inherit' });
  });
}
