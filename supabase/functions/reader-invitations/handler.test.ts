import { createReaderInvitationsHandler } from './handler.ts';

function assert(condition: unknown, message = 'Assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}
function assertEquals(actual: unknown, expected: unknown, message = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(message || 'Expected ' + JSON.stringify(expected) + ', received ' + JSON.stringify(actual));
  }
}

const supabaseUrl = 'https://rpnvfmdaceodbcvysdra.supabase.co';
const parentId = '00000000-0000-4000-8000-000000000701';
const readerId = '00000000-0000-4000-8000-000000000702';
const bookshelfId = '00000000-0000-4000-8000-000000000710';
const invitationId = '00000000-0000-4000-8000-000000000777';
const inviteeEmail = 'synthetic-invitee@example.com';
const displayName = 'Synthetic Reader A';
const invitationExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

const baseEnvironment = {
  SUPABASE_URL: supabaseUrl,
  SUPABASE_PUBLISHABLE_KEY: 'synthetic-publishable-key',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key',
  READER_INVITATION_REDIRECT_URL: 'https://story.peaces.lol/auth/callback',
  READER_INVITATION_ALLOWED_ORIGIN: 'https://story.peaces.lol',
  READER_INVITATION_RESEND_API_KEY: 'synthetic-resend-api-key',
  READER_INVITATION_EMAIL_FROM: 'Synthetic Family Story <readers@example.com>',
  READER_INVITATION_TOKEN_ENCRYPTION_KEY: 'a'.repeat(64),
};

type RpcCall = { name: string; args: Record<string, unknown> };
type CapturedCall = { url: string; method: string; body?: string };
type FakeOptions = {
  action: string;
  authStatus?: number;
  ownsBookshelf?: boolean;
  resendStatus?: number;
  invitationEmail?: string;
  failedRpcs?: string[];
};
type FakeApi = {
  fetcher: typeof fetch;
  calls: CapturedCall[];
  rpcCalls: RpcCall[];
  resendCalls: Array<{ body: Record<string, unknown>; rawBody: string }>;
  unexpectedUrls: string[];
  globalFetchCalls: string[];
};
type InvocationResult = FakeApi & {
  status: number;
  responseBody: string;
  logs: string[];
};

// Global fetch and console are shared by Deno tests, so serialize their temporary replacements.
let testQueue: Promise<void> = Promise.resolve();
function serializeTest<T>(operation: () => Promise<T>): Promise<T> {
  const result = testQueue.then(operation, operation);
  testQueue = result.then(() => undefined, () => undefined);
  return result;
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeFakeApi(options: FakeOptions): FakeApi {
  const calls: CapturedCall[] = [];
  const rpcCalls: RpcCall[] = [];
  const resendCalls: Array<{ body: Record<string, unknown>; rawBody: string }> = [];
  const unexpectedUrls: string[] = [];
  const globalFetchCalls: string[] = [];
  let createdTokenHash: string | null = null;
  let stagedArgs: Record<string, unknown> | null = null;
  let discardedStage = false;
  const callerId = options.action === 'accept' || options.action === 'decline' ? readerId : parentId;
  const callerEmail = options.action === 'accept' || options.action === 'decline'
    ? inviteeEmail
    : 'synthetic-parent-a@example.com';

  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const rawBody = typeof init.body === 'string' ? init.body : '';
    calls.push({ url: url.toString(), method, body: rawBody || undefined });

    if (url.origin === supabaseUrl && url.pathname === '/auth/v1/user' && method === 'GET') {
      if (options.authStatus && options.authStatus >= 400) {
        return jsonResponse({ message: 'Synthetic auth failure' }, options.authStatus);
      }
      return jsonResponse({
        id: callerId,
        email: callerEmail,
        email_confirmed_at: new Date().toISOString(),
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: { display_name: options.action === 'accept' || options.action === 'decline' ? displayName : 'Synthetic Parent A' },
      });
    }

    if (url.origin === supabaseUrl && url.pathname === '/rest/v1/bookshelves' && method === 'GET') {
      return jsonResponse(options.ownsBookshelf === false ? [] : [{ id: bookshelfId }]);
    }

    if (url.origin === supabaseUrl && url.pathname.startsWith('/rest/v1/rpc/') && method === 'POST') {
      const name = url.pathname.slice('/rest/v1/rpc/'.length);
      const args = JSON.parse(rawBody || '{}') as Record<string, unknown>;
      rpcCalls.push({ name, args });
      if (options.failedRpcs?.includes(name)) {
        return jsonResponse({ code: '42501', message: 'Synthetic RPC denial' }, 400);
      }
      if (name === 'create_reader_invitation') {
        createdTokenHash = String(args.target_token_hash);
        return jsonResponse([{ invitation_id: invitationId, expires_at: invitationExpiry }]);
      }
      if (name === 'stage_reader_invitation_resend') {
        stagedArgs = args;
        discardedStage = false;
        return jsonResponse([{
          email: inviteeEmail,
          display_name: displayName,
          staged_token_hash: args.target_token_hash,
          staged_token_ciphertext: args.target_token_ciphertext,
          staged_expires_at: invitationExpiry,
          reused: false,
        }]);
      }
      if (name === 'discard_staged_reader_invitation_resend') {
        discardedStage = true;
        return new Response(null, { status: 204 });
      }
      if (name === 'finalize_reader_invitation_resend') return jsonResponse(invitationExpiry);
      if (name === 'list_bookshelf_readers') return jsonResponse([]);
      if ([
        'cancel_reader_invitation', 'decline_reader_invitation', 'remove_bookshelf_reader',
        'accept_reader_invitation',
      ].includes(name)) return new Response(null, { status: 204 });

      unexpectedUrls.push(url.toString());
      throw new Error('Unexpected RPC ' + name);
    }

    if (url.origin === supabaseUrl && url.pathname === '/rest/v1/reader_invitations' && method === 'GET') {
      const selected = url.searchParams.get('select') ?? '';
      if (options.action === 'resend' && selected.includes('created_by')) {
        return jsonResponse({
          id: invitationId,
          created_by: parentId,
          email: inviteeEmail,
          display_name: displayName,
          status: 'pending',
          staged_token_hash: null,
          staged_token_ciphertext: null,
          staged_expires_at: null,
        });
      }
      if (options.action === 'accept') {
        const tokenHash = /token_hash\.eq\.([0-9a-f]{64})/.exec(url.searchParams.get('or') ?? '')?.[1]
          ?? 'b'.repeat(64);
        return jsonResponse({
          email: options.invitationEmail ?? inviteeEmail,
          status: 'pending',
          expires_at: invitationExpiry,
          token_hash: tokenHash,
          staged_token_hash: null,
          staged_expires_at: null,
          staged_previous_status: null,
          accepted_by: null,
        });
      }
      if (options.action === 'send') {
        return jsonResponse({
          status: 'pending',
          accepted_by: null,
          expires_at: invitationExpiry,
          token_hash: createdTokenHash,
          staged_token_hash: null,
          staged_expires_at: null,
          staged_previous_status: null,
        });
      }
      if (options.action === 'resend') {
        const originalHash = 'f'.repeat(64);
        return jsonResponse(discardedStage
          ? {
            status: 'pending', expires_at: invitationExpiry, token_hash: originalHash,
            staged_token_hash: null, staged_expires_at: null,
          }
          : {
            status: 'pending', expires_at: invitationExpiry, token_hash: originalHash,
            staged_token_hash: stagedArgs?.target_token_hash,
            staged_expires_at: invitationExpiry,
          });
      }
      return jsonResponse(null);
    }

    if (url.origin === 'https://api.resend.com' && url.pathname === '/emails' && method === 'POST') {
      resendCalls.push({ body: JSON.parse(rawBody || '{}'), rawBody });
      return jsonResponse({ id: 'synthetic-email-id' }, options.resendStatus ?? 200);
    }

    unexpectedUrls.push(url.toString());
    throw new Error('Unexpected synthetic request to ' + url.toString());
  };

  return { fetcher, calls, rpcCalls, resendCalls, unexpectedUrls, globalFetchCalls };
}

async function runHandler(
  body: Record<string, unknown>,
  options: FakeOptions,
  configuration: { authorization?: string; origin?: string; emailConfigured?: boolean } = {},
): Promise<InvocationResult> {
  return await serializeTest(async () => {
    const fake = makeFakeApi(options);
    const logs: string[] = [];
    const originalFetch = globalThis.fetch;
    const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
    const originalConsole = new Map<(typeof methods)[number], Console[(typeof methods)[number]]>();
    for (const method of methods) {
      originalConsole.set(method, console[method]);
      Object.defineProperty(console, method, {
        configurable: true,
        writable: true,
        value: (...values: unknown[]) => logs.push(values.map((value) => {
          if (typeof value === 'string') return value;
          try { return JSON.stringify(value); } catch { return String(value); }
        }).join(' ')),
      });
    }
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const target = String(input);
      fake.globalFetchCalls.push(target);
      throw new Error('Global fetch is blocked in reader invitation handler tests');
    }) as typeof fetch;

    try {
      const {
        READER_INVITATION_REDIRECT_URL: _redirectUrl,
        READER_INVITATION_RESEND_API_KEY: _resendKey,
        READER_INVITATION_EMAIL_FROM: _emailFrom,
        ...environmentWithoutEmail
      } = baseEnvironment;
      const env = configuration.emailConfigured === false ? environmentWithoutEmail : baseEnvironment;
      const headers = new Headers({ 'content-type': 'application/json' });
      if (configuration.authorization !== undefined) headers.set('authorization', configuration.authorization);
      if (configuration.origin !== undefined) headers.set('origin', configuration.origin);
      const request = new Request('https://edge.example.test/reader-invitations', {
        method: 'POST', headers, body: JSON.stringify(body),
      });
      const response = await createReaderInvitationsHandler(env, fake.fetcher)(request);
      const responseBody = await response.text();

      assertEquals(fake.globalFetchCalls, [], 'The injected fetcher must handle every outbound request');
      assertEquals(fake.unexpectedUrls, [], 'Only the fake Supabase and Resend endpoints are allowed');
      for (const line of logs) {
        assert(!line.includes('@'), 'Log lines must not contain an email address');
        assert(!line.includes(displayName), 'Log lines must not contain the display name');
        assert(/^[A-Za-z0-9_:=./ -]*$/.test(line), 'Log lines may contain only short codes, ids, and status words');
      }
      assert(!logs.join('\n').includes(inviteeEmail), 'Logs must not contain the invitee email');
      assert(!responseBody.includes(inviteeEmail), 'Response bodies must not contain the invitee email');
      assert(!responseBody.includes(displayName), 'Response bodies must not contain the display name');

      return { ...fake, status: response.status, responseBody, logs };
    } finally {
      globalThis.fetch = originalFetch;
      for (const method of methods) {
        Object.defineProperty(console, method, {
          configurable: true,
          writable: true,
          value: originalConsole.get(method),
        });
      }
    }
  });
}

function parsedBody(result: InvocationResult): Record<string, unknown> {
  return JSON.parse(result.responseBody) as Record<string, unknown>;
}

function invitationTokenFromResend(result: InvocationResult): string {
  assertEquals(result.resendCalls.length, 1, 'Expected one Resend request');
  const requestBody = result.resendCalls[0].body;
  assertEquals(requestBody.to, [inviteeEmail]);
  const text = String(requestBody.text ?? '');
  const html = String(requestBody.html ?? '');
  const token = /invitation=([0-9a-f]{64})/.exec(text)?.[1]
    ?? /invitation=([0-9a-f]{64})/.exec(html)?.[1];
  assert(token, 'The invitation link must contain a synthetic raw token');
  return token;
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function assertTokenNotLeaked(result: InvocationResult, token: string) {
  const tokenHash = await hashToken(token);
  assert(!result.responseBody.includes(token), 'The raw invitation token must not appear in the response');
  assert(!result.logs.join('\n').includes(token), 'The raw invitation token must not appear in logs');
  for (const call of result.rpcCalls) {
    for (const [key, value] of Object.entries(call.args)) {
      if (key === 'target_token_hash') {
        assertEquals(value, tokenHash, 'Only the SHA-256 token hash may appear as the token RPC argument');
      } else {
        const serialized = JSON.stringify(value);
        assert(!serialized.includes(token), `Raw token leaked in ${call.name}.${key}`);
      }
    }
  }
}

Deno.test('Reader invitation send creates a hashed token and delivers through the injected fetcher', async () => {
  const result = await runHandler({
    action: 'send', email: inviteeEmail, displayName, bookshelfIds: [bookshelfId],
  }, { action: 'send' }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 200);
  assertEquals(parsedBody(result).ok, true);
  const token = invitationTokenFromResend(result);
  const create = result.rpcCalls.find((call) => call.name === 'create_reader_invitation');
  assert(create, 'Expected create_reader_invitation to run');
  assertEquals(create.args.caller_id, parentId);
  assertEquals(create.args.target_email, inviteeEmail);
  assertEquals(create.args.target_display_name, displayName);
  assertEquals(create.args.target_bookshelf_ids, [bookshelfId]);
  assertEquals(create.args.target_token_hash, await hashToken(token));
  assert(create.args.target_token_hash !== token);
  assertEquals(result.resendCalls[0].body.to, [inviteeEmail]);
  assertEquals(result.resendCalls.length, 1);
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation send rejects missing Authorization without RPC or Resend calls', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] },
    { action: 'send' });
  assertEquals(result.status, 401);
  assertEquals(result.rpcCalls, []);
  assertEquals(result.resendCalls, []);
  assertEquals(result.calls, []);
});

Deno.test('Reader invitation auth failure returns 401 without invitation side effects', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] },
    { action: 'send', authStatus: 401 }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 401);
  assertEquals(result.rpcCalls, []);
  assertEquals(result.resendCalls, []);
  assertEquals(result.calls.filter((call) => call.url.endsWith('/auth/v1/user')).length, 1);
});

Deno.test('Reader invitation send denies a non-owner before creating or sending', async () => {
  const result = await runHandler({
    action: 'send', email: inviteeEmail, displayName, bookshelfIds: [bookshelfId],
  }, { action: 'send', ownsBookshelf: false }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 403);
  assertEquals(result.rpcCalls, []);
  assertEquals(result.resendCalls, []);
});

Deno.test('Reader invitation send handles uncertain provider failure without leaking the token', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, displayName, bookshelfIds: [bookshelfId] },
    { action: 'send', resendStatus: 500 }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 502);
  const token = invitationTokenFromResend(result);
  assert(!result.rpcCalls.some((call) => call.name === 'cancel_reader_invitation'));
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation send cancels the pending invitation after a provider rejection', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, displayName, bookshelfIds: [bookshelfId] },
    { action: 'send', resendStatus: 422 }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 502);
  const token = invitationTokenFromResend(result);
  assertEquals(result.rpcCalls.filter((call) => call.name === 'cancel_reader_invitation').length, 1);
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation resend stages, sends, and finalizes the replacement token', async () => {
  const result = await runHandler({ action: 'resend', invitationId },
    { action: 'resend' }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 200);
  assertEquals(parsedBody(result).ok, true);
  const token = invitationTokenFromResend(result);
  const stage = result.rpcCalls.find((call) => call.name === 'stage_reader_invitation_resend');
  const finalize = result.rpcCalls.find((call) => call.name === 'finalize_reader_invitation_resend');
  assert(stage && finalize, 'Resend must stage and finalize the replacement token');
  assertEquals(stage.args.target_token_hash, await hashToken(token));
  assert(stage.args.target_token_hash !== token);
  assert(typeof stage.args.target_token_ciphertext === 'string');
  assert(!String(stage.args.target_token_ciphertext).includes(token));
  assertEquals(finalize.args.target_token_hash, await hashToken(token));
  assertEquals(result.rpcCalls.filter((call) => call.name === 'finalize_reader_invitation_resend').length, 1);
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation resend retains its staged link after an uncertain provider failure', async () => {
  const result = await runHandler({ action: 'resend', invitationId },
    { action: 'resend', resendStatus: 500 }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 502);
  const token = invitationTokenFromResend(result);
  assert(result.rpcCalls.some((call) => call.name === 'stage_reader_invitation_resend'));
  assert(!result.rpcCalls.some((call) => call.name === 'discard_staged_reader_invitation_resend'));
  assert(!result.rpcCalls.some((call) => call.name === 'finalize_reader_invitation_resend'));
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation resend discards a new stage after provider rejection', async () => {
  const result = await runHandler({ action: 'resend', invitationId },
    { action: 'resend', resendStatus: 422 }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 502);
  const token = invitationTokenFromResend(result);
  assert(result.rpcCalls.some((call) => call.name === 'discard_staged_reader_invitation_resend'));
  assert(!result.rpcCalls.some((call) => call.name === 'finalize_reader_invitation_resend'));
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation accept succeeds with a hashed token', async () => {
  const token = 'b'.repeat(64);
  const result = await runHandler({ action: 'accept', token },
    { action: 'accept' }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 200);
  assertEquals(parsedBody(result).ok, true);
  const accept = result.rpcCalls.find((call) => call.name === 'accept_reader_invitation');
  assert(accept, 'Expected accept_reader_invitation to run');
  assertEquals(accept.args.target_token_hash, await hashToken(token));
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation accept denies a mismatched invitee email', async () => {
  const token = 'c'.repeat(64);
  const result = await runHandler({ action: 'accept', token },
    { action: 'accept', invitationEmail: 'different-invitee@example.com' },
    { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 403);
  assertEquals(result.rpcCalls.filter((call) => call.name === 'accept_reader_invitation'), []);
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation decline succeeds with a hashed token', async () => {
  const token = 'd'.repeat(64);
  const result = await runHandler({ action: 'decline', token },
    { action: 'decline' }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 200);
  const decline = result.rpcCalls.find((call) => call.name === 'decline_reader_invitation');
  assert(decline, 'Expected decline_reader_invitation to run');
  assertEquals(decline.args.target_token_hash, await hashToken(token));
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation decline maps an RPC denial to 403', async () => {
  const token = 'e'.repeat(64);
  const result = await runHandler({ action: 'decline', token },
    { action: 'decline', failedRpcs: ['decline_reader_invitation'] },
    { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 403);
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation cancel succeeds and maps an RPC denial to 404', async () => {
  const success = await runHandler({ action: 'cancel', invitationId },
    { action: 'cancel' }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(success.status, 200);
  assert(success.rpcCalls.some((call) => call.name === 'cancel_reader_invitation'));

  const denied = await runHandler({ action: 'cancel', invitationId },
    { action: 'cancel', failedRpcs: ['cancel_reader_invitation'] },
    { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(denied.status, 404);
});

Deno.test('Reader invitation remove succeeds and maps an RPC denial to 404', async () => {
  const body = { action: 'remove', bookshelfId, readerId };
  const success = await runHandler(body, { action: 'remove' }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(success.status, 200);
  assert(success.rpcCalls.some((call) => call.name === 'remove_bookshelf_reader'));

  const denied = await runHandler(body, { action: 'remove', failedRpcs: ['remove_bookshelf_reader'] },
    { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(denied.status, 404);
});

Deno.test('Reader invitation rejects a disallowed request origin before authentication', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] },
    { action: 'send' }, {
      authorization: 'Bearer synthetic-user-jwt',
      origin: 'https://not-allowed.example.test',
    });
  assertEquals(result.status, 403);
  assertEquals(result.calls, []);
});

Deno.test('Reader invitation email configuration failure returns 501 before service work', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] },
    { action: 'send' }, { authorization: 'Bearer synthetic-user-jwt', emailConfigured: false });
  assertEquals(result.status, 501);
  assertEquals(result.rpcCalls, []);
  assertEquals(result.resendCalls, []);
});
