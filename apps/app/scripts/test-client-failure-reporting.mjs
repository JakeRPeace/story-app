import assert from 'node:assert/strict';
import { loadTsModule } from './ts-test-loader.mjs';

const rpcCalls = [];
const visibleCalls = [];
let installStorage = new Map();

const {
  sanitizeClientFailureMessage,
  reportClientFailure,
  withFailurePhase,
  safeOperationError,
  setClientFailureReportingEnabled,
  setClientFailureInstallIdForTests,
} = loadTsModule('@/data/client-failure-reporting', {
  env: {
    EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-test-key',
  },
  stubs: {
    '@/data/visible-failures': { addVisibleFailure: (input) => visibleCalls.push(input), safeMessage: () => 'The operation could not be completed. Please try again.' },
    'expo-constants': {
      nativeApplicationVersion: '1.2.3',
      expoConfig: { version: '1.2.3', extra: { familyStoryDevPreview: true } },
    },
    '@/data/hosted-preview': { isHostedPreviewEnabled: () => true },
    '@/data/supabase-client': {
      async getSupabaseClient() {
        return {
          async rpc(name, args) {
            rpcCalls.push({ name, args });
            return { data: '00000000-0000-4000-8000-000000000001', error: null };
          },
        };
      },
    },
    '@react-native-async-storage/async-storage': {
      default: {
        async getItem(key) { return installStorage.get(key) ?? null; },
        async setItem(key, value) { installStorage.set(key, value); },
      },
    },
    'react-native': {
      Platform: { OS: 'ios' },
    },
  },
});

assert.equal(sanitizeClientFailureMessage(undefined), '');
assert.equal(
  sanitizeClientFailureMessage('Could not load https://cdn.example.test/x and mail me@example.com'),
  'Could not load [redacted] and mail [redacted]',
);
assert.equal(
  sanitizeClientFailureMessage('/data/user/0/app/cache/story.mp4 failed'),
  '[redacted] failed',
);
assert.equal(sanitizeClientFailureMessage('x'.repeat(250)).length, 200);

const tagged = withFailurePhase('bookshelves', { code: '42501', message: 'permission denied', status: 403 });
assert.equal(tagged.phase, 'bookshelves');
assert.equal(tagged.code, '42501');
assert.equal(tagged.status, 403);
assert.match(tagged.message, /permission denied/);
const safe = safeOperationError('Upload failed', 'uploadMedia', { code: '42501', status: 403, message: 'secret payload' });
assert.equal(safe.message, 'Upload failed');
assert.equal(safe.code, '42501');
assert.equal(safe.status, 403);
assert.equal(safe.phase, 'uploadMedia');

globalThis.__DEV__ = false;
setClientFailureReportingEnabled(true);
setClientFailureInstallIdForTests('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
rpcCalls.length = 0;
reportClientFailure({
  source: 'library.remote',
  phase: 'bookshelves',
  code: 'PGRST116',
  httpStatus: 404,
  message: 'Could not load https://secret.example/path',
});

await new Promise((resolve) => setTimeout(resolve, 40));
assert.equal(rpcCalls.length, 1);
assert.equal(rpcCalls[0].name, 'report_client_failure');
assert.equal(rpcCalls[0].args.p_source, 'library.remote');
assert.equal(rpcCalls[0].args.p_phase, 'bookshelves');
assert.equal(rpcCalls[0].args.p_code, 'PGRST116');
assert.equal(rpcCalls[0].args.p_http_status, 404);
assert.equal(rpcCalls[0].args.p_message, null);
assert.equal(rpcCalls[0].args.p_platform, 'ios');
assert.equal(rpcCalls[0].args.p_app_version, '1.2.3');
assert.equal(rpcCalls[0].args.p_install_id, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');

setClientFailureReportingEnabled(false);
rpcCalls.length = 0;
reportClientFailure({ source: 'other', message: 'should not send' });
await new Promise((resolve) => setTimeout(resolve, 20));
assert.equal(rpcCalls.length, 0);
assert.equal(visibleCalls.at(-1).message, 'should not send');
setClientFailureReportingEnabled(true);

console.info('Client failure reporting tests passed');
