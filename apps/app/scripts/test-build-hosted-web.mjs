import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { childBuildEnv, outDirForRemoval, parseArgs } from './build-hosted-web.mjs';

const parent = {
  PATH: '/usr/bin',
  HOME: '/home/example',
  CI: '1',
  HOSTED_WEB_HOST: 'preview.example.com',
  EXPO_PUBLIC_MUX_UPLOAD: 'on',
  EXPO_PUBLIC_READERS: 'off',
  EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic',
  MUX_TOKEN_SECRET: 'synthetic-mux-secret',
  GITHUB_TOKEN: 'synthetic-token',
  EXPO_PUBLIC_AUTH_PROVIDER: 'local',
  EXPO_PUBLIC_STORY_REPOSITORY: 'local',
};

const blocked = childBuildEnv(parent, { host: 'preview.example.com', allowMux: false });
assert.equal(blocked.EXPO_NO_DOTENV, '1');
assert.equal(blocked.EXPO_PUBLIC_MUX_UPLOAD, 'off');
assert.equal(blocked.EXPO_PUBLIC_AUTH_PROVIDER, 'supabase');
assert.equal(blocked.EXPO_PUBLIC_STORY_REPOSITORY, 'supabase');
assert.equal(blocked.EXPO_PUBLIC_READERS, 'off');
assert.equal(blocked.EXPO_PUBLIC_AUTH_LINK_HOST, 'preview.example.com');
assert.equal(blocked.EXPO_PUBLIC_AUTH_REDIRECT_URL, 'https://preview.example.com/auth/callback');
assert.equal(blocked.EXPO_PUBLIC_SUPABASE_URL, 'https://example.supabase.co');
assert.equal(blocked.PATH, '/usr/bin');
assert.equal(blocked.CI, '1');
assert.equal(Object.hasOwn(blocked, 'MUX_TOKEN_SECRET'), false);
assert.equal(Object.hasOwn(blocked, 'GITHUB_TOKEN'), false);
assert.equal(Object.hasOwn(blocked, 'HOSTED_WEB_HOST'), false);

const allowed = childBuildEnv(
  { ...parent, EXPO_PUBLIC_READERS: 'maybe' },
  { host: 'preview.example.com', allowMux: true },
);
assert.equal(allowed.EXPO_PUBLIC_MUX_UPLOAD, 'on');
assert.equal(allowed.EXPO_PUBLIC_READERS, 'on');

const parsed = parseArgs(['--host', 'story.example.com', '--out-dir', 'web-build', '--mux', 'on'], {});
assert.deepEqual(parsed, { host: 'story.example.com', outDir: 'web-build', allowMux: true });
assert.equal(parseArgs([], parent).allowMux, false);
assert.throws(() => parseArgs(['--mux', 'yes'], {}), /--mux must be on or off/);

const root = mkdtempSync(path.join(tmpdir(), 'hosted-web-root-'));
const outside = mkdtempSync(path.join(tmpdir(), 'hosted-web-outside-'));
try {
  mkdirSync(path.join(root, 'nested'));
  const inside = outDirForRemoval(root, 'web-build');
  const rootReal = realpathSync(root);
  assert.equal(inside.startsWith(rootReal + path.sep), true);
  assert.throws(() => outDirForRemoval(root, '../outside'), /outside the app root/);
  assert.throws(() => outDirForRemoval(root, outside), /outside the app root/);
  symlinkSync(outside, path.join(root, 'escape'));
  assert.throws(() => outDirForRemoval(root, 'escape'), /outside the app root/);
  assert.throws(() => outDirForRemoval(root, '.'), /outside the app root/);
} finally {
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
}

console.log('Hosted web build guard passed');
