import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

const appRoot = process.cwd();
const configuredMockPort = process.env.E2E_MOCK_PORT;
let mockPort = 4394;
if (configuredMockPort !== undefined && configuredMockPort !== '') {
  if (!/^\d+$/.test(configuredMockPort)) {
    throw new Error('E2E_MOCK_PORT must be an integer port between 1024 and 65535.');
  }
  mockPort = Number(configuredMockPort);
  if (!Number.isInteger(mockPort) || mockPort < 1024 || mockPort > 65535) {
    throw new Error('E2E_MOCK_PORT must be an integer port between 1024 and 65535.');
  }
}
const mockUrl = `http://127.0.0.1:${mockPort}`;
const safeEnvironment = {
  ...(process.env.PATH ? { PATH: process.env.PATH } : {}),
  ...(process.env.HOME ? { HOME: process.env.HOME } : {}),
  CI: '1',
  EXPO_NO_DOTENV: '1',
  EAS_BUILD_PROFILE: 'preview',
};

const commonPublicEnvironment = {
  EXPO_PUBLIC_SUPABASE_URL: mockUrl,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_qa_synthetic',
  EXPO_PUBLIC_AUTH_LINK_HOST: 'auth.qa.example.com',
  EXPO_PUBLIC_AUTH_REDIRECT_URL: 'https://auth.qa.example.com/auth/callback',
  EXPO_PUBLIC_MUX_UPLOAD: 'off',
};

const variants = [
  {
    name: 'local',
    publicEnvironment: {
      ...commonPublicEnvironment,
      EXPO_PUBLIC_AUTH_PROVIDER: 'local',
      EXPO_PUBLIC_STORY_REPOSITORY: 'local',
      EXPO_PUBLIC_READERS: 'on',
    },
  },
  ...['on', 'off'].map((readers) => ({
    name: `hosted-${readers}`,
    publicEnvironment: {
      ...commonPublicEnvironment,
      EXPO_PUBLIC_AUTH_PROVIDER: 'supabase',
      EXPO_PUBLIC_STORY_REPOSITORY: 'supabase',
      EXPO_PUBLIC_READERS: readers,
    },
  })),
];

function textFilesUnder(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...textFilesUnder(fullPath));
    else if (/\.(?:html|js|json)$/.test(entry.name)) files.push(fullPath);
  }
  return files;
}

for (const variant of variants) {
  const output = `e2e/.build/${variant.name}`;
  rmSync(output, { recursive: true, force: true });
  // Local tools (DevLogin, sample clip) stay in via EXPO_PUBLIC_AUTH_PROVIDER=local.
  // Do not use `expo export --dev`: SDK 58 hashes async chunks with an empty digest in
  // --dev, so same-basename routes (index, [id]) overwrite and crash with unknown modules.
  const expoArgs = [
    path.join(appRoot, 'node_modules/expo/bin/cli'),
    'export',
    '--platform',
    'web',
    '--clear',
    '--output-dir',
    output,
  ];
  const result = spawnSync(
    process.execPath,
    expoArgs,
    {
      cwd: appRoot,
      stdio: 'inherit',
      env: { ...safeEnvironment, ...variant.publicEnvironment },
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
  if (!existsSync(path.join(appRoot, output, 'index.html'))) {
    throw new Error(`Expo did not write ${output}/index.html`);
  }

  if (variant.name === 'local') {
    const bundles = textFilesUnder(path.join(appRoot, output))
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    for (const marker of ['familystory-dev-login-sentinel', 'use-sample-clip']) {
      if (!bundles.includes(marker)) {
        throw new Error(`The local auth export is missing the DevLogin/sample marker: ${marker}`);
      }
    }
  }
}
