import { createReaderInvitationsHandler } from './handler.ts';
import { readReaderInvitationEnv } from './env.ts';

function assert(condition: unknown, message = 'Assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEquals(actual: unknown, expected: unknown, message = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(message || `Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  }
}

const projectRef = 'synthetic-project-ref';
const supabaseUrl = `https://${projectRef}.supabase.co`;
const invitationId = '00000000-0000-4000-8000-000000000777';
const parentId = '00000000-0000-4000-8000-000000000701';
const inviteeEmail = 'synthetic-reader@example.com';
const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

Deno.test('Reader invitation environment reaches resend handler settings', async () => {
  const fakeKeyBytes = new Uint8Array(32).fill(23);
  let fakeKeyBinary = '';
  for (const byte of fakeKeyBytes) fakeKeyBinary += String.fromCharCode(byte);
  const fakeEncryptionKey = btoa(fakeKeyBinary);
  const fakeRecipientHmacKey = btoa('synthetic-test-hmac-key-000000000000');
  const settings: Record<string, string> = {
    SUPABASE_URL: supabaseUrl,
    SUPABASE_PUBLISHABLE_KEY: 'synthetic-publishable-key',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key',
    READER_INVITATION_REDIRECT_URL: 'https://story.peaces.lol/auth/callback',
    READER_INVITATION_ALLOWED_ORIGIN: 'https://story.peaces.lol',
    READER_INVITATION_RESEND_API_KEY: 'synthetic-resend-api-key',
    READER_INVITATION_EMAIL_FROM: 'Synthetic Reader <readers@example.com>',
    READER_INVITATION_TOKEN_ENCRYPTION_KEY: fakeEncryptionKey,
    READER_INVITATION_RECIPIENT_HMAC_KEY: fakeRecipientHmacKey,
    READER_INVITATION_RECIPIENT_ALLOWLIST: '*@example.com',
    READER_INVITATION_ALLOWED_PROJECT_REFS: projectRef,
  };
  const env = readReaderInvitationEnv((name) => settings[name]);
  const rpcCalls: string[] = [];
  const providerKeys: Array<string | null> = [];
  const blockedGlobalFetches: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    blockedGlobalFetches.push(String(input));
    throw new Error('Global fetch is blocked in index environment wiring test');
  }) as typeof fetch;

  try {
    const fetcher: typeof fetch = async (input, init = {}) => {
      const target = new URL(String(input));
      const method = init.method ?? 'GET';
      const rawBody = typeof init.body === 'string' ? init.body : '';
      if (target.origin === 'https://api.resend.com' && target.pathname === '/emails' && method === 'POST') {
        providerKeys.push(new Headers(init.headers).get('Idempotency-Key'));
        return Response.json({ id: 'synthetic-email-id' });
      }
      if (target.origin !== supabaseUrl) throw new Error(`Unexpected mock target ${target.origin}`);
      if (target.pathname === '/auth/v1/user' && method === 'GET') {
        return Response.json({
          id: parentId,
          email: 'synthetic-parent@example.com',
          email_confirmed_at: new Date().toISOString(),
        });
      }
      if (target.pathname === '/rest/v1/reader_invitations' && method === 'GET') {
        return Response.json({
          id: invitationId,
          created_by: parentId,
          email: inviteeEmail,
          display_name: 'Synthetic Reader',
          status: 'pending',
          expires_at: expiresAt,
          token_hash: 'f'.repeat(64),
          staged_token_hash: null,
          staged_token_ciphertext: null,
          staged_expires_at: null,
          staged_previous_status: null,
          staged_created_at: null,
          staged_send_count: null,
        });
      }
      if (target.pathname === '/rest/v1/rpc/stage_reader_invitation_resend' && method === 'POST') {
        rpcCalls.push('stage_reader_invitation_resend');
        const args = JSON.parse(rawBody) as Record<string, unknown>;
        return Response.json([{
          email: inviteeEmail,
          display_name: 'Synthetic Reader',
          staged_token_hash: args.target_token_hash,
          staged_token_ciphertext: args.target_token_ciphertext,
          staged_expires_at: expiresAt,
          reused: false,
          staged_created_at: new Date().toISOString(),
          staged_send_count: 1,
        }]);
      }
      if (target.pathname === '/rest/v1/rpc/finalize_reader_invitation_resend' && method === 'POST') {
        rpcCalls.push('finalize_reader_invitation_resend');
        return Response.json(expiresAt);
      }
      throw new Error(`Unexpected mock request ${method} ${target.pathname}`);
    };

    const request = new Request('https://edge.example.test/reader-invitations', {
      method: 'POST',
      headers: { authorization: 'Bearer synthetic-user-jwt', 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'resend', invitationId }),
    });
    const response = await createReaderInvitationsHandler(env, fetcher)(request);
    const responseText = await response.text();
    assertEquals(response.status, 200);
    assert(!responseText.includes('Secure invitation retry is not configured'));
    assertEquals(rpcCalls, ['stage_reader_invitation_resend', 'finalize_reader_invitation_resend']);
    assert(providerKeys[0]?.startsWith(`reader-invitation/${invitationId}/`));
    assert(/^reader-invitation\/[^/]+\/\d+$/.test(providerKeys[0] ?? ''));
    assertEquals(blockedGlobalFetches, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test('Reader invitation env reader passes every setting accessed by the handler', async () => {
  const handlerSource = await Deno.readTextFile(new URL('./handler.ts', import.meta.url));
  const keys = [...handlerSource.matchAll(/\benv\.((?:READER_INVITATION|SUPABASE)_\w+)/g)]
    .map((match) => match[1]);
  const uniqueKeys = [...new Set(keys)].sort();
  const env = readReaderInvitationEnv((name) => `synthetic-${name}`);
  assert(uniqueKeys.length > 0, 'Expected handler environment reads to be discovered');
  assertEquals(uniqueKeys.filter((key) => env[key as keyof typeof env] !== `synthetic-${key}`), []);
});

Deno.test('Reader invitation index wires its handler through readReaderInvitationEnv', async () => {
  const indexSource = await Deno.readTextFile(new URL('./index.ts', import.meta.url));
  assert(/Deno\.serve\(createReaderInvitationsHandler\(readReaderInvitationEnv\(\(n\)\s*=>\s*Deno\.env\.get\(n\)\)\)\)\s*;/.test(indexSource));
});
