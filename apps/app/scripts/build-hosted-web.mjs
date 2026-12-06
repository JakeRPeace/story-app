import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const appRoot = process.cwd();
const defaultHost = 'family-story-app.pages.dev';
const defaultOutDir = 'web-build';

function parseArgs(argv) {
  let host = process.env.HOSTED_WEB_HOST?.trim() || defaultHost;
  let outDir = defaultOutDir;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--host' && argv[i + 1]) {
      host = argv[++i].trim();
    } else if (argv[i] === '--out-dir' && argv[i + 1]) {
      outDir = argv[++i].trim();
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
  return { host: parsed.hostname, outDir };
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

const { host, outDir } = parseArgs(process.argv.slice(2));
const resolvedOutDir = path.resolve(appRoot, outDir);
rmSync(resolvedOutDir, { recursive: true, force: true });

const env = {
  ...process.env,
  EAS_BUILD_PROFILE: 'preview',
  EXPO_PUBLIC_AUTH_PROVIDER: 'supabase',
  EXPO_PUBLIC_STORY_REPOSITORY: 'supabase',
  EXPO_PUBLIC_AUTH_LINK_HOST: host,
  EXPO_PUBLIC_AUTH_REDIRECT_URL: `https://${host}/auth/callback`,
  EXPO_PUBLIC_MUX_UPLOAD: process.env.EXPO_PUBLIC_MUX_UPLOAD ?? 'off',
  EXPO_PUBLIC_READERS: process.env.EXPO_PUBLIC_READERS ?? 'on',
};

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
