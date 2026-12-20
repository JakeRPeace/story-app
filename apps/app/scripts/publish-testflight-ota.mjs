import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const easJsonPath = path.join(appRoot, 'eas.json');

// `eas update` does not apply build.<profile>.env. These flags are the public
// TestFlight switches from apps/app/eas.json; EAS `--environment preview` still
// supplies the preview project's public vars.
export const TESTFLIGHT_UPDATE_ARGS = Object.freeze([
  'dlx',
  'eas-cli',
  'update',
  '--channel',
  'testflight',
  '--platform',
  'ios',
  '--environment',
  'preview',
  '--clear-cache',
  '--non-interactive',
]);

const BLOCKED_NAME = /KEY|SECRET|SERVICE_ROLE/;
const UNTOUCHED_NAME = 'FAMILY_STORY_HOSTED_GATE';

export function readTestflightProfileEnv(easJsonText) {
  let parsed;
  try {
    parsed = JSON.parse(easJsonText);
  } catch {
    throw new Error('apps/app/eas.json is not valid JSON');
  }
  const env = parsed?.build?.testflight?.env;
  if (!env || typeof env !== 'object' || Array.isArray(env)) {
    throw new Error('apps/app/eas.json is missing build.testflight.env');
  }
  /** @type {Record<string, string>} */
  const profileEnv = {};
  for (const [name, value] of Object.entries(env)) {
    if (typeof value !== 'string') {
      throw new Error(`build.testflight.env.${name} must be a string`);
    }
    profileEnv[name] = value;
  }
  return profileEnv;
}

export function parseOtaArgs(argv) {
  let dryRun = false;
  /** @type {string | undefined} */
  let message;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (arg === '--message' || arg === '-m') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('-')) throw new Error('Missing value for --message');
      if (message !== undefined) throw new Error('Pass --message only once');
      message = value;
      i += 1;
      continue;
    }
    if (arg.startsWith('--message=')) {
      const value = arg.slice('--message='.length);
      if (!value) throw new Error('Missing value for --message');
      if (message !== undefined) throw new Error('Pass --message only once');
      message = value;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return { dryRun, message };
}

export function updateCommandArgs(message) {
  const args = [...TESTFLIGHT_UPDATE_ARGS];
  if (message !== undefined) args.push('--message', message);
  return args;
}

/**
 * Shell env plus build.testflight.env, with EAS_BUILD_PROFILE=testflight.
 * FAMILY_STORY_HOSTED_GATE is never written. Names containing KEY, SECRET, or
 * SERVICE_ROLE refuse the run so they cannot be inlined into the update.
 * @param {Record<string, string>} profileEnv
 * @param {Record<string, string | undefined>} parentEnv
 */
export function mergedTestflightUpdateEnv(profileEnv, parentEnv) {
  const env = { ...parentEnv };
  // A local web export can leave these in the shell. Resolve both together
  // from EAS preview, avoiding mixed projects and a false positive on KEY.
  delete env.EXPO_PUBLIC_SUPABASE_URL;
  delete env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  const parentGate = Object.hasOwn(parentEnv, UNTOUCHED_NAME) ? parentEnv[UNTOUCHED_NAME] : undefined;
  for (const [name, value] of Object.entries(profileEnv)) {
    if (name === UNTOUCHED_NAME) continue;
    env[name] = value;
  }
  if (parentGate === undefined) delete env[UNTOUCHED_NAME];
  else env[UNTOUCHED_NAME] = parentGate;
  env.EAS_BUILD_PROFILE = 'testflight';

  const blocked = Object.keys(env).filter((name) => BLOCKED_NAME.test(name)).sort();
  if (blocked.length > 0) {
    throw new Error(`Refusing TestFlight OTA update. Env names must not contain KEY, SECRET, or SERVICE_ROLE: ${blocked.join(', ')}`);
  }
  return env;
}

export function injectedEnvNames(profileEnv) {
  const names = new Set(['EAS_BUILD_PROFILE']);
  for (const name of Object.keys(profileEnv)) {
    if (name !== UNTOUCHED_NAME) names.add(name);
  }
  return [...names].sort();
}

/**
 * @param {string[]} argv
 * @param {Record<string, string | undefined>} [parentEnv]
 * @param {typeof spawnSync} [spawn]
 * @param {string} [easJsonText]
 */
export function publishTestflightOta(argv, parentEnv = process.env, spawn = spawnSync, easJsonText) {
  const { dryRun, message } = parseOtaArgs(argv);
  const profileEnv = readTestflightProfileEnv(easJsonText ?? readFileSync(easJsonPath, 'utf8'));
  const env = mergedTestflightUpdateEnv(profileEnv, parentEnv);
  const args = updateCommandArgs(message);
  console.log(`TestFlight OTA env names: ${injectedEnvNames(profileEnv).join(' ')}`);
  if (dryRun) return { env, args, spawned: false };

  const result = spawn('pnpm', args, { cwd: appRoot, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`eas update exited ${result.status ?? 'unknown'}`);
  }
  return { env, args, spawned: true };
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
}

if (isDirectRun()) {
  try {
    publishTestflightOta(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'TestFlight OTA update failed');
    process.exit(1);
  }
}
