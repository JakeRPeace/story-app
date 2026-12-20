import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareTestflight } from './testflight-preflight.mjs';

import {
  injectedEnvNames,
  mergedTestflightUpdateEnv,
  publishTestflightOta,
  readTestflightProfileEnv,
  TESTFLIGHT_UPDATE_ARGS,
} from './publish-testflight-ota.mjs';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const easText = readFileSync(path.join(appRoot, 'eas.json'), 'utf8');
const profileEnv = readTestflightProfileEnv(easText);
const fileProfile = JSON.parse(easText).build.testflight.env;

const worker = {
  EAS_BUILD_PROFILE: 'testflight',
  EXPO_PUBLIC_SUPABASE_URL: 'https://example.com',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'synthetic',
};
const switches = {};
prepareTestflight('build', worker, easText, () => assert.fail('build already gets profile env'));
prepareTestflight('update', worker, easText, (name, value) => { switches[name] = value; });
assert.deepEqual(switches, fileProfile);
assert.throws(() => prepareTestflight('build', {}, easText), /EXPO_PUBLIC_SUPABASE_URL/);
assert.throws(() => prepareTestflight('update', { ...worker, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' }, easText), /PUBLISHABLE_KEY/);
assert.throws(() => prepareTestflight('update', { ...worker, EAS_BUILD_PROFILE: 'production' }, easText), /profile/);
const manual = mergedTestflightUpdateEnv(fileProfile, worker);
assert.equal(manual.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, undefined);
assert.equal(manual.EXPO_PUBLIC_SUPABASE_URL, undefined);

const parent = {
  PATH: '/usr/bin',
  EXPO_PUBLIC_MUX_UPLOAD: 'off',
  EXPO_PUBLIC_CAMERA_UPLOAD: 'off',
  EXPO_PUBLIC_READERS: 'off',
  FAMILY_STORY_HOSTED_GATE: 'closed',
};

let spawnCalls = 0;
const dry = publishTestflightOta(['--dry-run'], parent, () => {
  spawnCalls += 1;
  return { status: 0 };
}, easText);

assert.equal(spawnCalls, 0, 'dry-run does not spawn eas-cli');
assert.equal(dry.spawned, false);
assert.deepEqual(dry.args, [...TESTFLIGHT_UPDATE_ARGS]);
assert.equal(dry.env.EAS_BUILD_PROFILE, 'testflight');
assert.equal(dry.env.PATH, '/usr/bin');
assert.equal(dry.env.FAMILY_STORY_HOSTED_GATE, 'closed', 'FAMILY_STORY_HOSTED_GATE stays at the parent value');
for (const [name, value] of Object.entries(fileProfile)) {
  assert.equal(dry.env[name] === value, true, `${name} matches build.testflight.env`);
}
assert.equal(dry.env.EXPO_PUBLIC_MUX_UPLOAD === fileProfile.EXPO_PUBLIC_MUX_UPLOAD, true, 'profile mux flag overrides the shell');
assert.equal(dry.env.EXPO_PUBLIC_CAMERA_UPLOAD === fileProfile.EXPO_PUBLIC_CAMERA_UPLOAD, true, 'profile camera flag overrides the shell');
assert.equal(dry.env.EXPO_PUBLIC_READERS === fileProfile.EXPO_PUBLIC_READERS, true, 'profile readers flag overrides the shell');
assert.deepEqual(injectedEnvNames(profileEnv), Object.keys(fileProfile).concat('EAS_BUILD_PROFILE').sort());

const captured = {};
const noted = publishTestflightOta(['--message', 'Ship the reader flow'], parent, (command, args, options) => {
  spawnCalls += 1;
  captured.command = command;
  captured.args = args;
  captured.env = options.env;
  return { status: 0 };
}, easText);
assert.equal(spawnCalls, 1, 'a real run spawns once');
assert.equal(noted.spawned, true);
assert.equal(captured.command, 'pnpm');
assert.deepEqual(captured.args, [...TESTFLIGHT_UPDATE_ARGS, '--message', 'Ship the reader flow']);
for (const [name, value] of Object.entries(fileProfile)) {
  assert.equal(captured.env[name] === value, true, `spawn env ${name} matches build.testflight.env`);
}
assert.equal(captured.env.EAS_BUILD_PROFILE, 'testflight');
assert.equal(captured.env.FAMILY_STORY_HOSTED_GATE, 'closed');

const equalsMessage = publishTestflightOta(['--message=Ship the reader flow', '--dry-run'], parent, () => {
  throw new Error('dry-run spawned');
}, easText);
assert.deepEqual(equalsMessage.args, [...TESTFLIGHT_UPDATE_ARGS, '--message', 'Ship the reader flow']);

const shortMessage = publishTestflightOta(['-m', 'Ship the reader flow', '--dry-run'], parent, () => {
  throw new Error('dry-run spawned');
}, easText);
assert.deepEqual(shortMessage.args, [...TESTFLIGHT_UPDATE_ARGS, '--message', 'Ship the reader flow']);

const pnpmSeparator = publishTestflightOta(['--', '--dry-run', '--', '--message', 'Ship the reader flow'], parent, () => {
  throw new Error('dry-run spawned');
}, easText);
assert.equal(pnpmSeparator.spawned, false);
assert.deepEqual(pnpmSeparator.args, [...TESTFLIGHT_UPDATE_ARGS, '--message', 'Ship the reader flow']);

const gated = mergedTestflightUpdateEnv(
  { ...profileEnv, FAMILY_STORY_HOSTED_GATE: 'open' },
  { FAMILY_STORY_HOSTED_GATE: 'closed' },
);
assert.equal(gated.FAMILY_STORY_HOSTED_GATE, 'closed', 'profile value does not rewrite FAMILY_STORY_HOSTED_GATE');

assert.throws(
  () => mergedTestflightUpdateEnv(profileEnv, { EXPO_PUBLIC_EXAMPLE_KEY: 'synthetic' }),
  /EXPO_PUBLIC_EXAMPLE_KEY/,
);
assert.throws(
  () => mergedTestflightUpdateEnv({ ...profileEnv, EXAMPLE_SECRET: 'synthetic' }, { PATH: '/usr/bin' }),
  /EXAMPLE_SECRET/,
);
assert.throws(
  () => mergedTestflightUpdateEnv({ ...profileEnv, EXAMPLE_SERVICE_ROLE: 'synthetic' }, { PATH: '/usr/bin' }),
  /EXAMPLE_SERVICE_ROLE/,
);

const script = path.join(appRoot, 'scripts/publish-testflight-ota.mjs');
const child = spawnSync(process.execPath, [script, '--dry-run'], {
  cwd: appRoot,
  env: { PATH: parent.PATH },
  encoding: 'utf8',
});
assert.equal(child.status, 0, 'CLI dry-run exits 0 without network');
assert.match(child.stdout, /TestFlight OTA env names:/);
for (const name of Object.keys(fileProfile)) {
  assert.match(child.stdout, new RegExp(`\\b${name}\\b`));
}
assert.match(child.stdout, /\bEAS_BUILD_PROFILE\b/);
assert.equal(child.stdout.includes('story.peaces.lol'), false, 'dry-run output has names only');
assert.equal((child.stderr ?? '').includes('story.peaces.lol'), false);

console.log('TestFlight OTA publish dry-run checks passed.');
