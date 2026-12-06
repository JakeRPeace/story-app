import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const appRoot = process.cwd();
const defaultHost = 'family-story-app.pages.dev';
const defaultOutDir = 'web-build';

const passthroughKeys = ['PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL', 'USER', 'LOGNAME'];
const publicPassthroughKeys = [
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'EXPO_PUBLIC_SUPABASE_ANON_KEY',
];

function safeValue(value) {
  return typeof value === 'string' && value.length > 0 && !value.includes('\0') ? value : undefined;
}

export function parseArgs(argv, parentEnv = process.env) {
  let host = safeValue(parentEnv.HOSTED_WEB_HOST)?.trim() || defaultHost;
  let outDir = defaultOutDir;
  let allowMux = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--host' && argv[i + 1]) {
      host = argv[++i].trim();
    } else if (argv[i] === '--out-dir' && argv[i + 1]) {
      outDir = argv[++i].trim();
    } else if (argv[i] === '--mux' && argv[i + 1]) {
      const mux = argv[++i].trim();
      if (mux !== 'on' && mux !== 'off') throw new Error('--mux must be on or off');
      allowMux = mux === 'on';
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  const parsed = new URL(`https://${host}`);
  if (
    host.includes('*') ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    parsed.pathname !== '/' ||
    parsed.search ||
    parsed.hash ||
    parsed.host !== host.toLowerCase()
  ) {
    throw new Error(`--host must be a bare hostname (got ${host})`);
  }
  return { host: parsed.hostname, outDir, allowMux };
}

// Lexical resolution plus the real path of the nearest existing ancestor, so a
// symlink cannot point rmSync outside the app root.
export function outDirForRemoval(root, outDir) {
  const rootReal = realpathSync(root);
  const lexical = path.resolve(rootReal, outDir);
  let cursor = lexical;
  while (!existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) {
      throw new Error(`Refusing to remove --out-dir outside the app root (${outDir})`);
    }
    cursor = parent;
  }
  const realBase = realpathSync(cursor);
  const suffix = path.relative(cursor, lexical);
  const realTarget = suffix ? path.resolve(realBase, suffix) : realBase;
  const relative = path.relative(rootReal, realTarget);
  const escapes = relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  if (relative === '' || escapes) {
    throw new Error(`Refusing to remove --out-dir outside the app root (${outDir})`);
  }
  return realTarget;
}

// The child build sees this allowlist only. Mux stays off unless --mux on.
// EXPO_PUBLIC_MUX_UPLOAD from the parent is never copied.
export function childBuildEnv(parentEnv, { host, allowMux }) {
  const env = {};
  for (const key of [...passthroughKeys, ...publicPassthroughKeys]) {
    const value = safeValue(parentEnv[key]);
    if (value) env[key] = value;
  }
  if (parentEnv.CI === '1' || parentEnv.CI === 'true') env.CI = parentEnv.CI;
  const readers = parentEnv.EXPO_PUBLIC_READERS;
  env.EXPO_NO_DOTENV = '1';
  env.EAS_BUILD_PROFILE = 'preview';
  env.EXPO_PUBLIC_AUTH_PROVIDER = 'supabase';
  env.EXPO_PUBLIC_STORY_REPOSITORY = 'supabase';
  env.EXPO_PUBLIC_AUTH_LINK_HOST = host;
  env.EXPO_PUBLIC_AUTH_REDIRECT_URL = `https://${host}/auth/callback`;
  env.EXPO_PUBLIC_MUX_UPLOAD = allowMux ? 'on' : 'off';
  env.EXPO_PUBLIC_READERS = readers === 'on' || readers === 'off' ? readers : 'on';
  return env;
}

function jsFilesUnder(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...jsFilesUnder(fullPath));
    else if (entry.name.endsWith('.js')) files.push(fullPath);
  }
  return files;
}

function buildHostedWeb(argv, parentEnv = process.env) {
  const { host, outDir, allowMux } = parseArgs(argv, parentEnv);
  const resolvedOutDir = outDirForRemoval(appRoot, outDir);
  rmSync(resolvedOutDir, { recursive: true, force: true });

  const env = childBuildEnv(parentEnv, { host, allowMux });
  const expoCli = path.join(appRoot, 'node_modules/expo/bin/cli');
  const result = spawnSync(
    process.execPath,
    [expoCli, 'export', '--platform', 'web', '--clear', '--output-dir', outDir],
    { cwd: appRoot, stdio: 'inherit', env },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);

  if (!existsSync(path.join(resolvedOutDir, 'index.html'))) {
    throw new Error(`Expo did not write ${outDir}/index.html`);
  }

  // Cloudflare Pages uses SPA fallback to /index.html automatically when no 404.html exists.
  rmSync(path.join(resolvedOutDir, '404.html'), { force: true });

  const headers = [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '',
    '/auth/callback*',
    '  ! Referrer-Policy',
    '  Referrer-Policy: no-referrer',
    '  Cache-Control: no-store',
    '',
  ].join('\n');
  writeFileSync(path.join(resolvedOutDir, '_headers'), headers, 'utf8');

  const forbiddenMarkers = ['familystory-dev-login-sentinel', 'Sign in as demo'];
  for (const file of jsFilesUnder(resolvedOutDir)) {
    const contents = readFileSync(file, 'utf8');
    for (const marker of forbiddenMarkers) {
      if (contents.includes(marker)) {
        throw new Error(`Refusing hosted web output: found debug marker "${marker}" in ${path.relative(appRoot, file)}`);
      }
    }
  }

  console.log(`Hosted web SPA built in ${outDir}/ for https://${host} (debug login stripped, _headers written).`);
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
}

if (isDirectRun()) {
  buildHostedWeb(process.argv.slice(2));
}
