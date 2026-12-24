import {
  DEFAULT_STAGED_SENDS_PER_BATCH,
  createReaderInvitationsHandler,
  isRecipientAllowed,
  parseAllowedOrigins,
  parseRecipientAllowlist,
} from './handler.ts';
import { computeRecipientKeyHmac, isValidRecipientHmacKey, normalizeRecipientKey } from './recipient-key.ts';
import type { ReaderInvitationEnv } from './env.ts';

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
const recipientHmacKey = btoa('synthetic-test-hmac-key-000000000000');

const baseEnvironment = {
  SUPABASE_URL: supabaseUrl,
  SUPABASE_PUBLISHABLE_KEY: 'synthetic-publishable-key',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key',
  READER_INVITATION_REDIRECT_URL: 'https://story.peaces.lol/auth/callback?source=synthetic&invitation=stale&token=stale',
  READER_INVITATION_ALLOWED_ORIGIN: 'https://story.peaces.lol',
  READER_INVITATION_RESEND_API_KEY: 'synthetic-resend-api-key',
  READER_INVITATION_EMAIL_FROM: 'Synthetic Storytime <readers@example.com>',
  READER_INVITATION_TOKEN_ENCRYPTION_KEY: 'a'.repeat(64),
  READER_INVITATION_RECIPIENT_HMAC_KEY: recipientHmacKey,
  READER_INVITATION_RECIPIENT_ALLOWLIST: inviteeEmail,
  READER_INVITATION_ALLOWED_PROJECT_REFS: 'rpnvfmdaceodbcvysdra',
};

type RpcCall = { name: string; args: Record<string, unknown> };
type CapturedCall = { url: string; method: string; body?: string };
type FakeInvitationState = {
  status: string;
  expires_at: string;
  token_hash: string;
  staged_token_hash: string | null;
  staged_token_ciphertext: string | null;
  staged_expires_at: string | null;
  staged_previous_status: string | null;
  accepted_by: string | null;
};
type FakeOptions = {
  action: string;
  authStatus?: number;
  ownsBookshelf?: boolean;
  resendStatus?: number;
  resendStatuses?: number[];
  resendNetworkError?: boolean;
  resendAbort?: boolean;
  invitationEmail?: string;
  invitationDisplayName?: string | null;
  failedRpcs?: string[];
  failedRpcAttempts?: Record<string, number>;
  rpcErrorCodes?: Record<string, string>;
  rpcErrorMessages?: Record<string, string>;
  initialInvitationState?: Partial<FakeInvitationState>;
  initialStagedSendCount?: number;
  initialStagedCreatedAt?: string;
  invalidStagedCreatedAt?: boolean;
  handlerRepeatCount?: number;
  commitOnFinalizeFailure?: boolean;
  invitationDeliveryMode?: string;
  acceptedShelves?: string[];
  memberShelves?: string[];
  memberRole?: string;
  acceptResult?: number;
  lookupFailure?: string;
  childName?: string | null;
};
type FakeApi = {
  fetcher: typeof fetch;
  calls: CapturedCall[];
  rpcCalls: RpcCall[];
  resendCalls: Array<{ body: Record<string, unknown>; rawBody: string; idempotencyKey: string | null }>;
  invitationReadStates: FakeInvitationState[];
  invitationState: FakeInvitationState;
  unexpectedUrls: string[];
  globalFetchCalls: string[];
};
type InvocationResult = FakeApi & {
  status: number;
  responseBody: string;
  logs: string[];
  invocationResults: Array<{ status: number; responseBody: string; responseHeaders: Headers }>;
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

function makeFakeApi(options: FakeOptions, targetSupabaseUrl = supabaseUrl): FakeApi {
  const calls: CapturedCall[] = [];
  const rpcCalls: RpcCall[] = [];
  const resendCalls: Array<{ body: Record<string, unknown>; rawBody: string; idempotencyKey: string | null }> = [];
  const invitationReadStates: FakeInvitationState[] = [];
  const unexpectedUrls: string[] = [];
  const globalFetchCalls: string[] = [];
  let createdTokenHash: string | null = null;
  const invitationState: FakeInvitationState = {
    status: options.initialInvitationState?.status ?? 'pending',
    expires_at: options.initialInvitationState?.expires_at ?? invitationExpiry,
    token_hash: options.initialInvitationState?.token_hash ?? 'f'.repeat(64),
    staged_token_hash: options.initialInvitationState?.staged_token_hash ?? null,
    staged_token_ciphertext: options.initialInvitationState?.staged_token_ciphertext ?? null,
    staged_expires_at: options.initialInvitationState?.staged_expires_at ?? null,
    staged_previous_status: options.initialInvitationState?.staged_previous_status ?? null,
    accepted_by: options.initialInvitationState?.accepted_by ?? null,
  };
  let stagedSendCount = options.initialStagedSendCount ?? (invitationState.staged_token_hash ? 1 : 0);
  let stagedCreatedAt = options.initialStagedCreatedAt ?? new Date(Date.now() - 120_000).toISOString();
  let resendResponseIndex = 0;
  let finalizeAttempts = 0;
  const remainingFailures = new Map(Object.entries(options.failedRpcAttempts ?? {}));
  const callerId = options.action === 'accept' || options.action === 'decline' ? readerId : parentId;
  const callerEmail = options.action === 'accept' || options.action === 'decline'
    ? inviteeEmail
    : 'synthetic-parent-a@example.com';

  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const rawBody = typeof init.body === 'string' ? init.body : '';
    calls.push({ url: url.toString(), method, body: rawBody || undefined });

    if (url.origin === targetSupabaseUrl && url.pathname === '/auth/v1/user' && method === 'GET') {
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

    if (url.origin === targetSupabaseUrl && url.pathname === '/rest/v1/bookshelves' && method === 'GET') {
      if (options.action === 'accept') return jsonResponse({ child_name: ' Synthetic fallback ' });
      return jsonResponse(options.ownsBookshelf === false ? [] : [{ id: bookshelfId }]);
    }

    if (options.action === 'accept' && method === 'GET' && ['/rest/v1/reader_invitation_bookshelves', '/rest/v1/bookshelf_members', '/rest/v1/children'].includes(url.pathname)) {
      const table = url.pathname.split('/').pop();
      if (options.lookupFailure === table) return jsonResponse({ message: 'Synthetic lookup failure' }, 500);
      if (table === 'reader_invitation_bookshelves') {
        assertEquals(url.searchParams.get('invitation_id'), `eq.${invitationId}`);
        assertEquals(url.searchParams.get('status'), 'eq.active');
        assertEquals(url.searchParams.get('reader_id'), `eq.${readerId}`);
        return jsonResponse((options.acceptedShelves ?? [bookshelfId]).map((id) => ({ bookshelf_id: id })));
      }
      if (table === 'bookshelf_members') {
        assertEquals(url.searchParams.get('user_id'), `eq.${readerId}`);
        assertEquals(url.searchParams.get('status'), 'eq.active');
        assertEquals(url.searchParams.get('role'), 'eq.reader');
        assertEquals(url.searchParams.get('bookshelf_id'), `in.(${(options.acceptedShelves ?? [bookshelfId]).join(',')})`);
        return jsonResponse((options.memberShelves ?? options.acceptedShelves ?? [bookshelfId]).filter((id) => (options.acceptedShelves ?? [bookshelfId]).includes(id) && (options.memberRole ?? 'reader') === 'reader').map((id) => ({ bookshelf_id: id })));
      }
      return jsonResponse(options.childName === null ? null : { name: options.childName ?? ' Synthetic Child ' });
    }

    if (url.origin === targetSupabaseUrl && url.pathname.startsWith('/rest/v1/rpc/') && method === 'POST') {
      const name = url.pathname.slice('/rest/v1/rpc/'.length);
      const args = JSON.parse(rawBody || '{}') as Record<string, unknown>;
      rpcCalls.push({ name, args });
      if (name === 'finalize_reader_invitation_resend') finalizeAttempts += 1;
      const failureCount = Number(remainingFailures.get(name) ?? 0);
      const alwaysFail = options.failedRpcs?.includes(name) === true;
      const rpcErrorCode = options.rpcErrorCodes?.[name];
      if (alwaysFail || failureCount > 0 || rpcErrorCode) {
        if (failureCount > 0) remainingFailures.set(name, failureCount - 1);
        if (name === 'finalize_reader_invitation_resend' && finalizeAttempts === 1 && options.commitOnFinalizeFailure) {
          commitFinalizedInvitation();
        }
        return jsonResponse({
          code: rpcErrorCode ?? '42501',
          message: options.rpcErrorMessages?.[name] ??
            (rpcErrorCode === 'RL429' ? 'reader invitation rate limit: synthetic' : 'Synthetic RPC denial'),
        }, 400);
      }
      if (name === 'create_reader_link_invitation') {
        return jsonResponse([{ invitation_id: invitationId, expires_at: invitationExpiry }]);
      }
      if (name === 'create_reader_invitation') {
        createdTokenHash = String(args.target_token_hash);
        return jsonResponse([{ invitation_id: invitationId, expires_at: invitationExpiry }]);
      }
      if (name === 'stage_reader_invitation_resend') {
        if (invitationState.staged_token_hash && invitationState.staged_token_ciphertext &&
          invitationState.staged_expires_at && new Date(invitationState.staged_expires_at).getTime() > Date.now() &&
          stagedSendCount < DEFAULT_STAGED_SENDS_PER_BATCH) {
          stagedSendCount += 1;
          return jsonResponse([{
            email: inviteeEmail,
            display_name: displayName,
            staged_token_hash: invitationState.staged_token_hash,
            staged_token_ciphertext: invitationState.staged_token_ciphertext,
            staged_expires_at: invitationState.staged_expires_at,
            reused: true,
            staged_created_at: options.invalidStagedCreatedAt ? null : stagedCreatedAt,
            staged_send_count: stagedSendCount,
          }]);
        }
        invitationState.staged_token_hash = String(args.target_token_hash);
        invitationState.staged_token_ciphertext = String(args.target_token_ciphertext);
        invitationState.staged_expires_at = invitationExpiry;
        invitationState.staged_previous_status = invitationState.status;
        invitationState.status = 'pending';
        stagedCreatedAt = new Date().toISOString();
        stagedSendCount = 1;
        return jsonResponse([{
          email: inviteeEmail,
          display_name: displayName,
          staged_token_hash: invitationState.staged_token_hash,
          staged_token_ciphertext: invitationState.staged_token_ciphertext,
          staged_expires_at: invitationState.staged_expires_at,
          reused: false,
          staged_created_at: options.invalidStagedCreatedAt ? null : stagedCreatedAt,
          staged_send_count: stagedSendCount,
        }]);
      }
      if (name === 'discard_staged_reader_invitation_resend') {
        if (invitationState.staged_token_hash !== args.target_token_hash || stagedSendCount !== 1) {
          return jsonResponse({ code: '42501', message: 'Synthetic RPC denial' }, 400);
        }
        invitationState.status = invitationState.staged_previous_status ?? 'pending';
        invitationState.staged_token_hash = null;
        invitationState.staged_token_ciphertext = null;
        invitationState.staged_expires_at = null;
        invitationState.staged_previous_status = null;
        stagedCreatedAt = '';
        stagedSendCount = 0;
        return new Response(null, { status: 204 });
      }
      if (name === 'release_reader_invitation_send') {
        if (invitationState.staged_token_hash === args.target_token_hash && stagedSendCount > 1) {
          stagedSendCount -= 1;
          return jsonResponse(true);
        }
        return jsonResponse(false);
      }
      if (name === 'finalize_reader_invitation_resend') {
        if (invitationState.token_hash !== args.target_token_hash) commitFinalizedInvitation();
        return jsonResponse(invitationState.expires_at);
      }
      if (name === 'list_bookshelf_readers') return jsonResponse([]);
      if ([
        'cancel_reader_invitation', 'decline_reader_invitation', 'remove_bookshelf_reader',
      ].includes(name)) return jsonResponse(true);
      if (name === 'accept_reader_invitation') return jsonResponse(options.acceptResult ?? (invitationState.status === 'accepted' ? 0 : 1));

      unexpectedUrls.push(url.toString());
      throw new Error('Unexpected RPC ' + name);
    }

    if (url.origin === targetSupabaseUrl && url.pathname === '/rest/v1/reader_invitations' && method === 'GET') {
      const selected = url.searchParams.get('select') ?? '';
      if (options.action === 'resend' && selected.includes('created_by')) {
        const snapshot = { ...invitationState };
        invitationReadStates.push(snapshot);
        return jsonResponse({
          id: invitationId,
          created_by: parentId,
          email: options.invitationEmail ?? inviteeEmail,
          display_name: options.invitationDisplayName !== undefined ? options.invitationDisplayName : displayName,
          staged_send_count: stagedSendCount || null,
          ...snapshot,
        });
      }
      if (options.action === 'accept') {
        const tokenHash = /token_hash\.eq\.([0-9a-f]{64})/.exec(url.searchParams.get('or') ?? '')?.[1]
          ?? 'b'.repeat(64);
        return jsonResponse({
          id: invitationId,
          email: options.invitationEmail ?? inviteeEmail,
          delivery_mode: options.invitationDeliveryMode ?? 'email',
          status: options.initialInvitationState?.status ?? 'pending',
          expires_at: invitationExpiry,
          token_hash: tokenHash,
          staged_token_hash: null,
          staged_expires_at: null,
          staged_previous_status: null,
          accepted_by: options.initialInvitationState?.accepted_by ?? null,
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
        invitationReadStates.push({ ...invitationState });
        return jsonResponse({ ...invitationState });
      }
      return jsonResponse(null);
    }

    if (url.origin === 'https://api.resend.com' && url.pathname === '/emails' && method === 'POST') {
      resendCalls.push({
        body: JSON.parse(rawBody || '{}'),
        rawBody,
        idempotencyKey: new Headers(init.headers).get('Idempotency-Key'),
      });
      if (options.resendNetworkError) throw new Error('Synthetic Resend network failure');
      if (options.resendAbort) throw new DOMException('Synthetic Resend request timeout', 'AbortError');
      const resendStatus = options.resendStatuses?.[resendResponseIndex++] ?? options.resendStatus ?? 200;
      return jsonResponse({ id: 'synthetic-email-id' }, resendStatus);
    }

    unexpectedUrls.push(url.toString());
    throw new Error('Unexpected synthetic request to ' + url.toString());
  };

  function commitFinalizedInvitation() {
    if (invitationState.staged_token_hash) {
      invitationState.token_hash = invitationState.staged_token_hash;
      invitationState.expires_at = invitationState.staged_expires_at ?? invitationState.expires_at;
      invitationState.staged_token_hash = null;
      invitationState.staged_token_ciphertext = null;
      invitationState.staged_expires_at = null;
      invitationState.staged_previous_status = null;
      stagedCreatedAt = '';
      invitationState.status = 'pending';
      stagedSendCount = 0;
    }
  }

  return { fetcher, calls, rpcCalls, resendCalls, invitationReadStates, invitationState, unexpectedUrls, globalFetchCalls };
}

async function runHandler(
  body: Record<string, unknown>,
  options: FakeOptions,
  configuration: {
    authorization?: string;
    origin?: string;
    emailConfigured?: boolean;
    resendConfigured?: boolean;
    allowedOrigin?: string | null;
    redirectUrl?: string | null;
    recipientAllowlist?: string | null;
    recipientHmacKey?: string | null;
    allowedProjectRefs?: string | null;
    supabaseUrl?: string;
  } = {},
): Promise<InvocationResult & { responseHeaders: Headers }> {
  return await serializeTest(async () => {
    const targetSupabaseUrl = configuration.supabaseUrl ?? supabaseUrl;
    const fake = makeFakeApi(options, targetSupabaseUrl);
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
      let configuredEnvironment: ReaderInvitationEnv = configuration.emailConfigured === false ? environmentWithoutEmail : baseEnvironment;
      if (configuration.resendConfigured === false) {
        const {
          READER_INVITATION_RESEND_API_KEY: _rk,
          READER_INVITATION_EMAIL_FROM: _ef,
          ...withoutResend
        } = configuredEnvironment;
        configuredEnvironment = withoutResend;
      }
      const {
        READER_INVITATION_RECIPIENT_ALLOWLIST: _defaultAllowlist,
        ...environmentWithoutAllowlist
      } = configuredEnvironment;
      let env: ReaderInvitationEnv = configuration.recipientAllowlist === undefined
        ? configuredEnvironment
        : {
          ...environmentWithoutAllowlist,
          ...(configuration.recipientAllowlist === null
            ? {}
            : { READER_INVITATION_RECIPIENT_ALLOWLIST: configuration.recipientAllowlist }),
        };
      if (configuration.allowedOrigin !== undefined) {
        const { READER_INVITATION_ALLOWED_ORIGIN: _ao, ...withoutAllowedOrigin } = env;
        env = configuration.allowedOrigin === null
          ? withoutAllowedOrigin
          : { ...withoutAllowedOrigin, READER_INVITATION_ALLOWED_ORIGIN: configuration.allowedOrigin };
      }
      if (configuration.redirectUrl !== undefined) {
        const { READER_INVITATION_REDIRECT_URL: _ru, ...withoutRedirectUrl } = env;
        env = configuration.redirectUrl === null
          ? withoutRedirectUrl
          : { ...withoutRedirectUrl, READER_INVITATION_REDIRECT_URL: configuration.redirectUrl };
      }
      if (configuration.allowedProjectRefs !== undefined) {
        const { READER_INVITATION_ALLOWED_PROJECT_REFS: _allowedProjectRefs, ...withoutAllowedProjectRefs } = env;
        env = configuration.allowedProjectRefs === null
          ? withoutAllowedProjectRefs
          : { ...withoutAllowedProjectRefs, READER_INVITATION_ALLOWED_PROJECT_REFS: configuration.allowedProjectRefs };
      }
      if (configuration.recipientHmacKey !== undefined) {
        const { READER_INVITATION_RECIPIENT_HMAC_KEY: _recipientHmacKey, ...withoutRecipientHmacKey } = env;
        env = configuration.recipientHmacKey === null
          ? withoutRecipientHmacKey
          : { ...withoutRecipientHmacKey, READER_INVITATION_RECIPIENT_HMAC_KEY: configuration.recipientHmacKey };
      }
      if (configuration.supabaseUrl !== undefined) env = { ...env, SUPABASE_URL: configuration.supabaseUrl };
      const headers = new Headers({ 'content-type': 'application/json' });
      if (configuration.authorization !== undefined) headers.set('authorization', configuration.authorization);
      if (configuration.origin !== undefined) headers.set('origin', configuration.origin);
      const handler = createReaderInvitationsHandler(env, fake.fetcher);
      const invocationResults: Array<{ status: number; responseBody: string; responseHeaders: Headers }> = [];
      for (let index = 0; index < (options.handlerRepeatCount ?? 1); index += 1) {
        const request = new Request('https://edge.example.test/reader-invitations', {
          method: 'POST', headers, body: JSON.stringify(body),
        });
        const response = await handler(request);
        invocationResults.push({ status: response.status, responseBody: await response.text(), responseHeaders: response.headers });
      }
      const finalResult = invocationResults[invocationResults.length - 1];
      assert(finalResult, 'Expected at least one handler invocation');
      const { status, responseBody, responseHeaders } = finalResult;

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

      return { ...fake, status, responseBody, responseHeaders, logs, invocationResults };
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
  const token = /#token=([0-9a-f]{64})/.exec(text)?.[1]
    ?? /#token=([0-9a-f]{64})/.exec(html)?.[1];
  assert(token, 'The invitation link fragment must contain a synthetic raw token');
  const linkText = /Accept invitation: (https:\/\/\S+)/.exec(text)?.[1];
  assert(linkText, 'The text email must contain an invitation link');
  const link = new URL(linkText);
  assert(!linkText.includes('invitation='), 'The link must not use an invitation query parameter');
  assert(!link.searchParams.has('invitation'), 'The token must not appear in the query string');
  assert(!link.searchParams.has('token'), 'The token must not be a query parameter');
  assert(!link.search.includes(token), 'The raw token must not appear in the query string');
  assertEquals(link.searchParams.get('source'), 'synthetic');
  assertEquals(link.hash, `#token=${token}`);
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
        if (call.name === 'stage_reader_invitation_resend' && value !== tokenHash) {
          assert(/^[0-9a-f]{64}$/.test(String(value)), 'A raced stage may supply a separate SHA-256 token hash');
          assert(value !== token, 'The stage RPC must never receive the raw invitation token');
        } else {
          assertEquals(value, tokenHash, 'Only the SHA-256 token hash may appear as the token RPC argument');
        }
      } else {
        const serialized = JSON.stringify(value);
        assert(!serialized.includes(token), `Raw token leaked in ${call.name}.${key}`);
      }
    }
  }
}

async function encryptFixtureToken(token: string, associatedInvitationId = invitationId): Promise<string> {
  const keyBytes = Uint8Array.from('a'.repeat(64).match(/../g)!.map((byte) => Number.parseInt(byte, 16)));
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = new Uint8Array(12).fill(42);
  const ciphertext = await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(associatedInvitationId),
  }, key, new TextEncoder().encode(token));
  const toHex = (bytes: Uint8Array) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${toHex(iv)}.${toHex(new Uint8Array(ciphertext))}`;
}

async function assertResendFailure(result: InvocationResult, expectedError: string, token: string) {
  assertEquals(result.status, 502);
  assertEquals(result.responseBody, JSON.stringify({ error: expectedError }));
  assert(!result.responseBody.toLowerCase().includes('no active link'));
  await assertResendResponsePrivacy(result, token);
}

async function assertResendResponsePrivacy(result: InvocationResult, token: string) {
  assert(!result.responseBody.toLowerCase().includes('no active link'));
  assert(!result.responseBody.includes(token));
  assert(!result.responseBody.includes(inviteeEmail));
  assert(!result.responseBody.includes(displayName));
  assert(!result.logs.join('\n').includes(token));
  assert(!result.logs.join('\n').includes(inviteeEmail));
  assert(!result.logs.join('\n').includes(displayName));
  for (const call of result.rpcCalls) {
    const serialized = JSON.stringify(call.args);
    assert(!serialized.includes(token), `Raw token leaked in ${call.name} RPC args`);
    assert(!serialized.includes(inviteeEmail), `Invitee email leaked in ${call.name} RPC args`);
    assert(!serialized.includes(displayName), `Display name leaked in ${call.name} RPC args`);
  }
  await assertTokenNotLeaked(result, token);
}

function resendRpcNames(result: InvocationResult): string[] {
  return result.rpcCalls.map((call) => call.name);
}

async function assertDiscardUsesTokenHash(result: InvocationResult, token: string) {
  const discard = result.rpcCalls.find((call) => call.name === 'discard_staged_reader_invitation_resend');
  assert(discard, 'Expected the new staged token to be discarded');
  assertEquals(discard.args.target_token_hash, await hashToken(token));
}

function latestInvitationRead(result: InvocationResult): FakeInvitationState {
  assertEquals(result.invitationReadStates.length, 2, 'Expected the initial read and post-failure re-read');
  return result.invitationReadStates[result.invitationReadStates.length - 1];
}

function assertOriginalInviteStillWorks(result: InvocationResult) {
  const latest = latestInvitationRead(result);
  assertEquals(latest.status, 'pending');
  assertEquals(latest.token_hash, 'f'.repeat(64));
  assert(new Date(latest.expires_at).getTime() > Date.now(), 'The original invitation must remain unexpired');
}

Deno.test('Reader invitation allowlist parser accepts exact emails and exact domains only', () => {
  assertEquals(parseRecipientAllowlist('  PERSON@example.com, *@resend.dev, , *@, foo, *.x, bad@example..com '), [
    { kind: 'email', value: 'person@example.com' },
    { kind: 'domain', value: 'resend.dev' },
  ]);
  assert(isRecipientAllowed('Person@Example.com', ' person@example.com '));
  assert(isRecipientAllowed('Reader@resend.dev', '*@resend.dev'));
  assert(!isRecipientAllowed('Reader@child.resend.dev', '*@resend.dev'));
  assert(!isRecipientAllowed('reader@example.com', '*@'));
  assert(!isRecipientAllowed('reader@example..com', 'reader@example..com'));
  assert(!isRecipientAllowed('reader@example.com', ''));
});

Deno.test('Reader invitation recipient HMAC normalization and output are stable', async () => {
  assertEquals(normalizeRecipientKey('Synthetic.Reader+tag@Example.net'), 'synthetic.reader@example.net');
  assertEquals(normalizeRecipientKey('SYNTHETIC.Reader@EXAMPLE.COM'), 'synthetic.reader@example.com');
  assertEquals(normalizeRecipientKey('Synthetic.Reader@example.net'), 'synthetic.reader@example.net');
  assertEquals(normalizeRecipientKey('SyntheticReader@example.net'), 'syntheticreader@example.net');
  assert(isValidRecipientHmacKey(recipientHmacKey));
  assert(isValidRecipientHmacKey('a'.repeat(64)));
  assert(!isValidRecipientHmacKey('synthetic-short-hmac-key'));
  const hmac = await computeRecipientKeyHmac('Synthetic.Reader+tag@Example.net', recipientHmacKey);
  assert(/^[0-9a-f]{64}$/.test(hmac));
  assertEquals(hmac, await computeRecipientKeyHmac('synthetic.reader@example.net', recipientHmacKey));
  assert(hmac !== await computeRecipientKeyHmac('synthetic.reader@example.net', btoa('synthetic-other-hmac-key-000000000000')));
});

Deno.test('Reader invitation allowlist rejects non-matching domains, plus-tag, and Unicode lookalikes', () => {
  const allowlist = '*@resend.dev,tester@example.com';
  for (const email of [
    'x@example.net',
    'x@resend.dev.example.net',
    'tester+tag@example.com',
    'tester@exam\u0440le.com',
    'tester@example.com\u200B',
    'te\u200Bster@example.com',
    'ｔester@example.com',
  ]) {
    assert(!isRecipientAllowed(email, allowlist));
  }
  assert(isRecipientAllowed('delivered@resend.dev', allowlist));
  assert(isRecipientAllowed('Tester@Example.com', allowlist));
  assertEquals(parseRecipientAllowlist('*@resend.dev,tester@example.com,ｔester@example.com,tester@exam\u0440le.com'), [
    { kind: 'domain', value: 'resend.dev' },
    { kind: 'email', value: 'tester@example.com' },
  ]);
});

Deno.test('Reader invitation send rejects malformed ASCII email inputs with 400', async () => {
  for (const email of ['evil.com,x@resend.dev', 'a\"b@example.com', '<x@example.com>', 'x y@example.com']) {
    const result = await runHandler({ action: 'send', email, bookshelfIds: [bookshelfId] },
      { action: 'send' }, {
        authorization: 'Bearer synthetic-user-jwt',
        recipientAllowlist: '*@resend.dev,tester@example.com',
      });
    assertEquals(result.status, 400);
    assertEquals(result.rpcCalls, []);
    assertEquals(result.resendCalls, []);
    assertEquals(result.calls.map((call) => new URL(call.url).pathname), ['/auth/v1/user']);
  }
});

Deno.test('Reader invitation send rejects syntactically valid recipients outside the allowlist with 403', async () => {
  const result = await runHandler({
    action: 'send', email: 'x@example.net', bookshelfIds: [bookshelfId],
  }, { action: 'send' }, {
    authorization: 'Bearer synthetic-user-jwt',
    recipientAllowlist: '*@resend.dev,tester@example.com',
  });
  assertEquals(result.status, 403);
  assertEquals(parsedBody(result).code, 'RECIPIENT_NOT_ALLOWED');
  assertEquals(result.rpcCalls, []);
  assertEquals(result.resendCalls, []);
});

Deno.test('Reader invitation allowlist warns once for malformed entries without logging their values', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] },
    { action: 'send' }, {
      authorization: 'Bearer synthetic-user-jwt',
      recipientAllowlist: `${inviteeEmail},not-an-address,broken@`,
    });
  assertEquals(result.status, 200);
  const warnings = result.logs.filter((line) => line.includes('malformed reader invitation allowlist'));
  assertEquals(warnings, ['Skipped 2 malformed reader invitation allowlist entries']);
  assert(!warnings.join('\n').includes('not-an-address'));
  assert(!warnings.join('\n').includes(inviteeEmail));
});

Deno.test('Reader invitation send blocks recipients when the allowlist is unset or empty', async () => {
  for (const recipientAllowlist of [null, '']) {
    const result = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] },
      { action: 'send' }, { authorization: 'Bearer synthetic-user-jwt', recipientAllowlist });
    assertEquals(result.status, 403);
    assertEquals(parsedBody(result), {
      code: 'RECIPIENT_NOT_ALLOWED',
      error: 'Invitations can’t be sent to this email address yet. No invitation was created.',
    });
    assertEquals(result.rpcCalls, []);
    assertEquals(result.resendCalls, []);
    assertEquals(result.calls.map((call) => new URL(call.url).pathname), ['/auth/v1/user']);
  }
});

Deno.test('Reader invitation send blocks non-matching and invalid-only allowlists before REST or RPC calls', async () => {
  for (const recipientAllowlist of ['another@example.com', '*@, foo, *.x']) {
    const result = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] },
      { action: 'send' }, { authorization: 'Bearer synthetic-user-jwt', recipientAllowlist });
    assertEquals(result.status, 403);
    assertEquals(result.rpcCalls, []);
    assertEquals(result.resendCalls, []);
    assertEquals(result.calls.map((call) => new URL(call.url).pathname), ['/auth/v1/user']);
  }
});

Deno.test('Reader invitation send accepts an exact case-insensitive allowlist entry', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, displayName, bookshelfIds: [bookshelfId] },
    { action: 'send' }, {
      authorization: 'Bearer synthetic-user-jwt',
      recipientAllowlist: ' SYNTHETIC-INVITEE@EXAMPLE.COM ',
    });
  assertEquals(result.status, 200);
  assert(result.rpcCalls.some((call) => call.name === 'create_reader_invitation'));
  assertEquals(result.resendCalls.length, 1);
});

Deno.test('Reader invitation send accepts an exact-domain wildcard allowlist entry', async () => {
  const email = 'synthetic-pattern-reader@resend.dev';
  const result = await runHandler({ action: 'send', email, bookshelfIds: [bookshelfId] },
    { action: 'send' }, {
      authorization: 'Bearer synthetic-user-jwt',
      recipientAllowlist: ' *@resend.dev ',
    });
  assertEquals(result.status, 200);
  assertEquals(result.resendCalls.length, 1);
  assertEquals(result.resendCalls[0].body.to, [email]);
});

Deno.test('Reader invitation send explains an existing pending invitation', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] }, {
    action: 'send', failedRpcs: ['create_reader_invitation'],
    rpcErrorMessages: { create_reader_invitation: 'pending invitation already exists' },
  }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 409);
  assertEquals(parsedBody(result), { error: 'An invitation is already waiting for this email. Resend it, or cancel it to send a corrected one.' });
});

Deno.test('Reader invitation send explains how to correct a self-invite', async () => {
  const result = await runHandler({
    action: 'send', email: 'synthetic-parent-a@example.com', bookshelfIds: [bookshelfId],
  }, { action: 'send' }, {
    authorization: 'Bearer synthetic-user-jwt',
    recipientAllowlist: '*@example.com',
  });
  assertEquals(result.status, 409);
  assertEquals(parsedBody(result), {
    error: 'You can’t invite yourself. Enter the email of the person you’d like to invite.',
  });
  assertEquals(result.rpcCalls, []);
  assertEquals(result.resendCalls, []);
});

Deno.test('Reader invitation send creates a hashed token and delivers through the injected fetcher', async () => {
  const result = await runHandler({
    action: 'send', email: inviteeEmail, displayName, bookshelfIds: [bookshelfId],
  }, { action: 'send' }, {
    authorization: 'Bearer synthetic-user-jwt',
    recipientAllowlist: ' SYNTHETIC-INVITEE@EXAMPLE.COM ',
  });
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
  assertEquals(create.args.target_recipient_key_hmac,
    await computeRecipientKeyHmac(inviteeEmail, recipientHmacKey));
  assert(/^[0-9a-f]{64}$/.test(String(create.args.target_recipient_key_hmac)));
  assert(create.args.target_recipient_key_hmac !== inviteeEmail);
  assertEquals(result.resendCalls[0].body.to, [inviteeEmail]);
  assertEquals(result.resendCalls.length, 1);
  assertEquals(result.resendCalls[0].idempotencyKey, `reader-invitation/${invitationId}/send`);
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation send and resend fail closed without a valid recipient HMAC key', async () => {
  for (const action of ['send', 'resend']) {
    for (const recipientHmacKey of [null, '', 'synthetic-short-hmac-key']) {
      const body = action === 'send'
        ? { action, email: inviteeEmail, bookshelfIds: [bookshelfId] }
        : { action, invitationId };
      const result = await runHandler(body, { action }, {
        authorization: 'Bearer synthetic-user-jwt',
        recipientHmacKey,
      });
      assertEquals(result.status, 500);
      assertEquals(parsedBody(result), {
        error: 'Reader invitation recipient protection is not configured correctly.',
      });
      assertEquals(result.rpcCalls, []);
      assertEquals(result.resendCalls, []);
      assert(!result.calls.some((call) => new URL(call.url).pathname.startsWith('/rest/v1/')));
      if (recipientHmacKey) assert(!result.logs.join('\n').includes(recipientHmacKey));
    }
  }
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

Deno.test('Reader invitation send follows its definite rejection path for provider 429', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, displayName, bookshelfIds: [bookshelfId] },
    { action: 'send', resendStatus: 429 }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 502);
  assertEquals(parsedBody(result), {
    error: 'The email provider rejected the invitation. No email was sent; try again later.',
  });
  assert(result.rpcCalls.some((call) => call.name === 'cancel_reader_invitation'));
  assertEquals(result.resendCalls.length, 1);
});

Deno.test('Reader invitation create rate limit maps RL429 to 429 without sending email', async () => {
  const result = await runHandler({
    action: 'send', email: inviteeEmail, displayName, bookshelfIds: [bookshelfId],
  }, { action: 'send', rpcErrorCodes: { create_reader_invitation: 'RL429' } }, {
    authorization: 'Bearer synthetic-user-jwt',
  });
  assertEquals(result.status, 429);
  assertEquals(parsedBody(result), {
    code: 'RATE_LIMITED',
    error: 'Too many invitations sent recently. Try again later. No invitation was created.',
  });
  assertEquals(result.rpcCalls.map((call) => call.name), ['create_reader_invitation']);
  assertEquals(result.resendCalls, []);
});

Deno.test('Reader invitation greetings use Hello without the email when display name is empty', async () => {
  const sent = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] },
    { action: 'send' }, { authorization: 'Bearer synthetic-user-jwt' });
  const resent = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend', invitationDisplayName: null,
  }, { authorization: 'Bearer synthetic-user-jwt' });
  for (const result of [sent, resent]) {
    assertEquals(result.status, 200);
    const payload = result.resendCalls[0].body;
    const html = String(payload.html);
    const text = String(payload.text);
    assert(html.startsWith('<p>Hello,</p>'));
    assert(text.startsWith('Hello,\n'));
    assert(!html.includes(inviteeEmail));
    assert(!text.includes(inviteeEmail));
  }
});

Deno.test('Reader invitation greetings stay plain Hello even when a display name is set', async () => {
  const sent = await runHandler({ action: 'send', email: inviteeEmail, displayName, bookshelfIds: [bookshelfId] },
    { action: 'send' }, { authorization: 'Bearer synthetic-user-jwt' });
  const resent = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend', invitationDisplayName: displayName,
  }, { authorization: 'Bearer synthetic-user-jwt' });
  for (const result of [sent, resent]) {
    assertEquals(result.status, 200);
    const payload = result.resendCalls[0].body;
    assert(String(payload.html).startsWith('<p>Hello,</p>'));
    assert(String(payload.text).startsWith('Hello,\n'));
    assert(!String(payload.html).includes(displayName));
    assert(!String(payload.text).includes(displayName));
  }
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
  assert(/^reader-invitation\/[^/]+\/\d+$/.test(result.resendCalls[0].idempotencyKey ?? ''),
    'A resend key must use only the staged batch creation epoch');
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation resend starts a new batch after three attempts', async () => {
  const exhaustedToken = 'e'.repeat(64);
  const exhaustedHash = await hashToken(exhaustedToken);
  const previousBatchCreatedAt = '2026-10-22T12:00:00.000Z';
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend',
    initialInvitationState: {
      status: 'pending',
      token_hash: 'f'.repeat(64),
      staged_token_hash: exhaustedHash,
      staged_token_ciphertext: await encryptFixtureToken(exhaustedToken),
      staged_expires_at: invitationExpiry,
      staged_previous_status: 'pending',
    },
    initialStagedSendCount: DEFAULT_STAGED_SENDS_PER_BATCH,
    initialStagedCreatedAt: previousBatchCreatedAt,
  }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 200);
  const token = invitationTokenFromResend(result);
  assert(token !== exhaustedToken, 'An exhausted batch must receive a newly minted token');
  const stage = result.rpcCalls.find((call) => call.name === 'stage_reader_invitation_resend');
  assert(stage);
  assertEquals(stage.args.target_token_hash, await hashToken(token));
  assert(stage.args.target_token_hash !== exhaustedHash);
  assert(result.resendCalls[0].idempotencyKey !==
    `reader-invitation/${invitationId}/${Date.parse(previousBatchCreatedAt)}`);
});

Deno.test('Reader invitation resend preparation error does not claim an expired link still works', async () => {
  const expiredAt = new Date(Date.now() - 60_000).toISOString();
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend',
    invalidStagedCreatedAt: true,
    initialInvitationState: { status: 'expired', expires_at: expiredAt },
  }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 502);
  assertEquals(parsedBody(result), {
    error: 'The resend could not be prepared safely. The earlier invite link has expired.',
  });
  assertEquals(result.resendCalls, []);
});

Deno.test('Reader invitation project ref guard accepts configured hosted and local URLs only', async () => {
  const hosted = await runHandler({ action: 'cancel', invitationId }, { action: 'cancel' }, {
    authorization: 'Bearer synthetic-user-jwt',
    supabaseUrl: 'https://rpnvfmdaceodbcvysdra.supabase.co',
    allowedProjectRefs: 'other-ref, rpnvfmdaceodbcvysdra',
  });
  assertEquals(hosted.status, 200);

  const unlisted = await runHandler({ action: 'cancel', invitationId }, { action: 'cancel' }, {
    authorization: 'Bearer synthetic-user-jwt',
    supabaseUrl: 'https://unlisted-ref.supabase.co',
    allowedProjectRefs: 'rpnvfmdaceodbcvysdra',
  });
  assertEquals(unlisted.status, 403);
  assertEquals(unlisted.calls, []);

  const unset = await runHandler({ action: 'cancel', invitationId }, { action: 'cancel' }, {
    authorization: 'Bearer synthetic-user-jwt',
    allowedProjectRefs: null,
  });
  assertEquals(unset.status, 403);
  assertEquals(unset.calls, []);

  for (const localUrl of ['http://kong:8000', 'http://127.0.0.1:54321', 'http://localhost:54321']) {
    const local = await runHandler({ action: 'cancel', invitationId }, { action: 'cancel' }, {
      authorization: 'Bearer synthetic-user-jwt',
      supabaseUrl: localUrl,
      allowedProjectRefs: 'local',
    });
    assertEquals(local.status, 200);
  }

  const arbitraryHttp = await runHandler({ action: 'cancel', invitationId }, { action: 'cancel' }, {
    authorization: 'Bearer synthetic-user-jwt',
    supabaseUrl: 'http://arbitrary.example.test:8000',
    allowedProjectRefs: 'local',
  });
  assertEquals(arbitraryHttp.status, 403);
  assertEquals(arbitraryHttp.calls, []);
});

Deno.test('Reader invitation resend blocks an earlier invite after its stored address leaves the allowlist', async () => {
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend', invitationEmail: 'synthetic-removed-reader@example.net',
  }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 403);
  assertEquals(parsedBody(result), {
    code: 'RECIPIENT_NOT_ALLOWED',
    error: 'Invitations can’t be sent to this email address right now. No email was sent; the earlier invite link is unchanged.',
  });
  assertEquals(result.rpcCalls, []);
  assertEquals(result.resendCalls, []);
  assert(!result.calls.some((call) => call.url.includes('/rpc/')));
});

Deno.test('Reader invitation resend stage rate limit maps RL429 to 429 without sending email', async () => {
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend', rpcErrorCodes: { stage_reader_invitation_resend: 'RL429' },
  }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 429);
  assertEquals(parsedBody(result), {
    code: 'RATE_LIMITED',
    error: 'Too many resends for this invitation. Try again later. The earlier invite link still works.',
  });
  assertEquals(result.rpcCalls.map((call) => call.name), ['stage_reader_invitation_resend']);
  assertEquals(result.resendCalls, []);
});

Deno.test('Reader invitation resend 409 stays uncertain and reuses one key per batch', async () => {
  const token = 'e'.repeat(64);
  const tokenHash = await hashToken(token);
  const batchCreatedAt = '2026-10-22T12:00:00.000Z';
  const reused = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend',
    resendStatuses: [409, 409],
    handlerRepeatCount: 2,
    initialInvitationState: {
      status: 'pending',
      token_hash: 'f'.repeat(64),
      staged_token_hash: tokenHash,
      staged_token_ciphertext: await encryptFixtureToken(token),
      staged_expires_at: invitationExpiry,
      staged_previous_status: 'pending',
    },
    initialStagedSendCount: 1,
    initialStagedCreatedAt: batchCreatedAt,
  }, { authorization: 'Bearer synthetic-user-jwt' });
  const expectedError = 'Couldn’t resend the email, and we couldn’t confirm which invite link works. Check Readers before retrying.';
  assertEquals(reused.invocationResults.map((result) => result.status), [502, 502]);
  assertEquals(parsedBody(reused), { error: expectedError });
  assertEquals(reused.rpcCalls.map((call) => call.name), [
    'stage_reader_invitation_resend',
    'stage_reader_invitation_resend',
  ]);
  const batchKey = 'reader-invitation/' + invitationId + '/' + Date.parse(batchCreatedAt);
  assertEquals(reused.resendCalls.map((call) => call.idempotencyKey), [batchKey, batchKey]);
  assert(/^reader-invitation\/[^/]+\/\d+$/.test(batchKey));

  const newBatch = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend',
  }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(newBatch.status, 200);
  assert(/^reader-invitation\/[^/]+\/\d+$/.test(newBatch.resendCalls[0].idempotencyKey ?? ''));
  assert(newBatch.resendCalls[0].idempotencyKey !== batchKey, 'A new stage must receive a different batch key');
});

Deno.test('Reader invitation reused-batch provider 429 refunds each retry and allows another resend', async () => {
  const token = 'd'.repeat(64);
  const tokenHash = await hashToken(token);
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend',
    resendStatuses: [429, 429, 429, 200],
    handlerRepeatCount: 4,
    initialInvitationState: {
      status: 'pending',
      token_hash: 'f'.repeat(64),
      staged_token_hash: tokenHash,
      staged_token_ciphertext: await encryptFixtureToken(token),
      staged_expires_at: invitationExpiry,
      staged_previous_status: 'pending',
    },
    initialStagedSendCount: 1,
    initialStagedCreatedAt: '2026-10-22T12:00:00.000Z',
  }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.invocationResults.map((invocation) => invocation.status), [502, 502, 502, 200]);
  assertEquals(result.status, 200);
  const releases = result.rpcCalls.filter((call) => call.name === 'release_reader_invitation_send');
  assertEquals(releases.length, 3);
  for (const release of releases) {
    assertEquals(release.args.caller_id, parentId);
    assertEquals(release.args.target_invitation_id, invitationId);
    assertEquals(release.args.target_token_hash, tokenHash);
  }
  assertEquals(result.rpcCalls.filter((call) => call.name === 'discard_staged_reader_invitation_resend'), []);
  assertEquals(result.resendCalls.length, 4);
  assert(result.resendCalls.every((call) => call.idempotencyKey === result.resendCalls[0].idempotencyKey));
  assertEquals(result.rpcCalls.filter((call) => call.name === 'finalize_reader_invitation_resend').length, 1);
});

Deno.test('Reader invitation resend refunds reused attempts only for definite provider 4xx rejections', async () => {
  const token = 'd'.repeat(64);
  const tokenHash = await hashToken(token);
  for (const status of [400, 422, 429]) {
    const result = await runHandler({ action: 'resend', invitationId }, {
      action: 'resend',
      resendStatus: status,
      initialInvitationState: {
        status: 'pending',
        token_hash: 'f'.repeat(64),
        staged_token_hash: tokenHash,
        staged_token_ciphertext: await encryptFixtureToken(token),
        staged_expires_at: invitationExpiry,
        staged_previous_status: 'pending',
      },
      initialStagedSendCount: 1,
      initialStagedCreatedAt: '2026-10-22T12:00:00.000Z',
    }, { authorization: 'Bearer synthetic-user-jwt' });
    assertEquals(result.status, 502);
    assertEquals(result.rpcCalls.map((call) => call.name), [
      'stage_reader_invitation_resend', 'release_reader_invitation_send',
    ]);
    assertEquals(result.rpcCalls[1].args.target_token_hash, tokenHash);
  }
});

Deno.test('Reader invitation resend does not refund reused attempts with uncertain provider outcomes', async () => {
  const token = 'd'.repeat(64);
  const tokenHash = await hashToken(token);
  const cases: Array<{ resendStatus?: number; resendAbort?: boolean; resendNetworkError?: boolean }> = [
    { resendStatus: 408 },
    { resendStatus: 409 },
    { resendStatus: 500 },
    { resendStatus: 503 },
    { resendAbort: true },
    { resendNetworkError: true },
  ];
  for (const options of cases) {
    const result = await runHandler({ action: 'resend', invitationId }, {
      action: 'resend',
      ...options,
      initialInvitationState: {
        status: 'pending',
        token_hash: 'f'.repeat(64),
        staged_token_hash: tokenHash,
        staged_token_ciphertext: await encryptFixtureToken(token),
        staged_expires_at: invitationExpiry,
        staged_previous_status: 'pending',
      },
      initialStagedSendCount: 1,
      initialStagedCreatedAt: '2026-10-22T12:00:00.000Z',
    }, { authorization: 'Bearer synthetic-user-jwt' });
    assertEquals(result.status, 502);
    assert(!result.rpcCalls.some((call) => call.name === 'release_reader_invitation_send'));
    assert(!result.rpcCalls.some((call) => call.name === 'discard_staged_reader_invitation_resend'));
    assertEquals(result.rpcCalls.filter((call) => call.name === 'stage_reader_invitation_resend').length, 1);
  }
});

Deno.test('Reader invitation resend reports legacy invitations that cannot be staged', async () => {
  for (const status of ['pending', 'expired', 'declined']) {
    const result = await runHandler({ action: 'resend', invitationId }, {
      action: 'resend',
      initialInvitationState: { status },
      rpcErrorCodes: { stage_reader_invitation_resend: '22023' },
      rpcErrorMessages: { stage_reader_invitation_resend: 'Invitation cannot be resent' },
    }, { authorization: 'Bearer synthetic-user-jwt' });
    assertEquals(result.status, 409);
    assertEquals(parsedBody(result), { error: status === 'pending'
      ? 'This invitation can’t be resent. Cancel it and send a new invitation.'
      : 'This invitation can’t be resent. Invite them again from Invite a Reader.' });
    assertEquals(result.resendCalls, []);
  }
});

Deno.test('Reader invitation resend rate-limit copy reflects expired and declined links', async () => {
  const expiredAt = new Date(Date.now() - 60_000).toISOString();
  const stagedExpiry = new Date(Date.now() + 60_000).toISOString();
  const cases = [
    {
      state: { status: 'expired', expires_at: expiredAt },
      expected: 'Too many resends for this invitation. Try again later. The earlier invite link has expired.',
    },
    {
      state: { status: 'pending', expires_at: expiredAt },
      expected: 'Too many resends for this invitation. Try again later. The earlier invite link has expired.',
    },
    {
      state: { status: 'declined' },
      expected: 'Too many resends for this invitation. Try again later. The earlier invite was declined, so its link can’t be used.',
    },
    {
      state: {
        status: 'pending', expires_at: expiredAt, staged_token_hash: 'a'.repeat(64),
        staged_expires_at: stagedExpiry,
      },
      expected: 'Too many resends for this invitation. Try again later. The link from the earlier resend still works.',
    },
  ];
  for (const { state, expected } of cases) {
    const result = await runHandler({ action: 'resend', invitationId }, {
      action: 'resend',
      rpcErrorCodes: { stage_reader_invitation_resend: 'RL429' },
      rpcErrorMessages: { stage_reader_invitation_resend: 'reader invitation rate limit: resend' },
      initialInvitationState: state,
    }, { authorization: 'Bearer synthetic-user-jwt' });
    assertEquals(result.status, 429);
    assertEquals(parsedBody(result), { code: 'RATE_LIMITED', error: expected });
  }
});

Deno.test('Reader invitation resend rate-limit copy maps cooldown and rolling budgets', async () => {
  const cases = [
    ['cooldown', 'Please wait a minute before resending this invitation. The earlier invite link still works.'],
    ['recipient_hourly', 'Too many invitations sent recently. The earlier invite link still works.'],
    ['recipient_daily', 'Too many invitations sent recently. The earlier invite link still works.'],
    ['hourly', 'Too many invitations sent recently. The earlier invite link still works.'],
    ['daily', 'Too many invitations sent recently. The earlier invite link still works.'],
  ] as const;
  for (const [limit, expected] of cases) {
    const result = await runHandler({ action: 'resend', invitationId }, {
      action: 'resend',
      rpcErrorCodes: { stage_reader_invitation_resend: 'RL429' },
      rpcErrorMessages: { stage_reader_invitation_resend: 'reader invitation rate limit: ' + limit },
    }, { authorization: 'Bearer synthetic-user-jwt' });
    assertEquals(result.status, 429);
    assertEquals(parsedBody(result), { code: 'RATE_LIMITED', error: expected });
  }
});

Deno.test('Reader invitation resend rejection discards the new stage and keeps the original link', async () => {
  const result = await runHandler({ action: 'resend', invitationId },
    { action: 'resend', resendStatus: 422 }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  await assertResendFailure(result, 'Couldn’t resend the email. The earlier invite link still works.', token);
  assertEquals(resendRpcNames(result), ['stage_reader_invitation_resend', 'discard_staged_reader_invitation_resend']);
  await assertDiscardUsesTokenHash(result, token);
  assertOriginalInviteStillWorks(result);
  assertEquals(latestInvitationRead(result).staged_token_hash, null);
});

Deno.test('Reader invitation resend treats provider 429 as not sent and discards its stage', async () => {
  const result = await runHandler({ action: 'resend', invitationId },
    { action: 'resend', resendStatus: 429 }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  await assertResendFailure(result, 'Couldn’t resend the email. The earlier invite link still works.', token);
  assertEquals(resendRpcNames(result), ['stage_reader_invitation_resend', 'discard_staged_reader_invitation_resend']);
  await assertDiscardUsesTokenHash(result, token);
  assertOriginalInviteStillWorks(result);
});

Deno.test('Reader invitation resend network failure keeps the new stage when delivery is uncertain', async () => {
  const result = await runHandler({ action: 'resend', invitationId },
    { action: 'resend', resendNetworkError: true }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  await assertResendFailure(result,
    'Couldn’t resend the email. The earlier invite link still works. If this email does arrive, its link will also work.', token);
  assertEquals(resendRpcNames(result), ['stage_reader_invitation_resend']);
  assertOriginalInviteStillWorks(result);
  assertEquals(latestInvitationRead(result).staged_token_hash, await hashToken(token));
});

Deno.test('Reader invitation resend 500 failure keeps the new stage when delivery is uncertain', async () => {
  const result = await runHandler({ action: 'resend', invitationId },
    { action: 'resend', resendStatus: 500 }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  await assertResendFailure(result,
    'Couldn’t resend the email. The earlier invite link still works. If this email does arrive, its link will also work.', token);
  assertEquals(resendRpcNames(result), ['stage_reader_invitation_resend']);
  assertOriginalInviteStillWorks(result);
  assertEquals(latestInvitationRead(result).staged_token_hash, await hashToken(token));
});

Deno.test('Reader invitation resend rejection reports both links when discarding the new stage fails', async () => {
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend', resendStatus: 422,
    failedRpcAttempts: { discard_staged_reader_invitation_resend: 1 },
  }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  await assertResendFailure(result,
    'Couldn’t resend the email. The earlier invite link still works. If this email does arrive, its link will also work.', token);
  assertEquals(resendRpcNames(result), ['stage_reader_invitation_resend', 'discard_staged_reader_invitation_resend']);
  await assertDiscardUsesTokenHash(result, token);
  const latest = latestInvitationRead(result);
  assertEquals(latest.status, 'pending');
  assertEquals(latest.token_hash, 'f'.repeat(64));
  assertEquals(latest.staged_token_hash, await hashToken(token));
  assert(new Date(latest.staged_expires_at ?? '').getTime() > Date.now());
});

Deno.test('Reader invitation resend reused-stage rejection preserves the earlier resend link', async () => {
  const token = 'e'.repeat(64);
  const tokenHash = await hashToken(token);
  const originalExpiredAt = new Date(Date.now() - 60_000).toISOString();
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend', resendStatus: 422,
    initialInvitationState: {
      status: 'pending',
      expires_at: originalExpiredAt,
      token_hash: 'f'.repeat(64),
      staged_token_hash: tokenHash,
      staged_token_ciphertext: await encryptFixtureToken(token),
      staged_expires_at: invitationExpiry,
      staged_previous_status: 'expired',
    },
    initialStagedSendCount: 1,
  }, { authorization: 'Bearer synthetic-user-jwt' });
  const deliveredToken = invitationTokenFromResend(result);
  assertEquals(deliveredToken, token);
  await assertResendFailure(result, 'Couldn’t resend the email. The invite link from the earlier resend still works.', token);
  assertEquals(resendRpcNames(result), ['stage_reader_invitation_resend', 'release_reader_invitation_send']);
  const release = result.rpcCalls.find((call) => call.name === 'release_reader_invitation_send');
  assertEquals(release?.args.target_token_hash, tokenHash);
  const latest = latestInvitationRead(result);
  assertEquals(latest.status, 'pending');
  assertEquals(latest.token_hash, 'f'.repeat(64));
  assert(new Date(latest.expires_at).getTime() < Date.now());
  assertEquals(latest.staged_token_hash, tokenHash);
  assert(new Date(latest.staged_expires_at ?? '').getTime() > Date.now());
  assertEquals(latest.staged_previous_status, 'expired');
});

Deno.test('Reader invitation resend rejects staged ciphertext bound to a different invitation id', async () => {
  const token = 'd'.repeat(64);
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend',
    initialInvitationState: {
      staged_token_hash: await hashToken(token),
      staged_token_ciphertext: await encryptFixtureToken(token, '00000000-0000-4000-8000-000000000778'),
      staged_expires_at: invitationExpiry,
      staged_previous_status: 'pending',
    },
  }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 502);
  assertEquals(result.rpcCalls, []);
  assertEquals(result.resendCalls, []);
  assert(!result.responseBody.includes(token));
  assert(!result.logs.join('\n').includes(token));
});

Deno.test('Reader invitation resend rejection restores an expired invitation', async () => {
  const expiredAt = new Date(Date.now() - 60_000).toISOString();
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend', resendStatus: 422,
    initialInvitationState: { status: 'expired', expires_at: expiredAt, token_hash: 'f'.repeat(64) },
  }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  await assertResendFailure(result,
    'Couldn’t resend the email. The earlier invite had expired, so its link can’t be used. Try again later.', token);
  assertEquals(resendRpcNames(result), ['stage_reader_invitation_resend', 'discard_staged_reader_invitation_resend']);
  await assertDiscardUsesTokenHash(result, token);
  const latest = latestInvitationRead(result);
  assertEquals(latest.status, 'expired');
  assertEquals(latest.token_hash, 'f'.repeat(64));
  assert(new Date(latest.expires_at).getTime() < Date.now());
  assertEquals(latest.staged_token_hash, null);
});

Deno.test('Reader invitation resend rejection restores a declined invitation', async () => {
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend', resendStatus: 422,
    initialInvitationState: { status: 'declined', token_hash: 'f'.repeat(64) },
  }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  await assertResendFailure(result,
    'Couldn’t resend the email. The earlier invite was declined, so its link can’t be used. Try again later.', token);
  assertEquals(resendRpcNames(result), ['stage_reader_invitation_resend', 'discard_staged_reader_invitation_resend']);
  await assertDiscardUsesTokenHash(result, token);
  const latest = latestInvitationRead(result);
  assertEquals(latest.status, 'declined');
  assertEquals(latest.token_hash, 'f'.repeat(64));
  assertEquals(latest.staged_token_hash, null);
});

Deno.test('Reader invitation resend finalize failure twice keeps both valid links and does not discard', async () => {
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend', failedRpcAttempts: { finalize_reader_invitation_resend: 2 },
  }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  await assertResendFailure(result,
    'The email was sent and its link works, but we couldn’t finish updating the invite. The earlier invite link also still works. Resending from Readers reuses the same link and finishes the update.', token);
  assertEquals(resendRpcNames(result), [
    'stage_reader_invitation_resend',
    'finalize_reader_invitation_resend',
    'finalize_reader_invitation_resend',
  ]);
  const stagedHash = await hashToken(token);
  const latest = latestInvitationRead(result);
  assertEquals(latest.status, 'pending');
  assertEquals(latest.token_hash, 'f'.repeat(64));
  assert(new Date(latest.expires_at).getTime() > Date.now());
  assertEquals(latest.staged_token_hash, stagedHash);
  assert(new Date(latest.staged_expires_at ?? '').getTime() > Date.now());
  assertEquals(latest.staged_previous_status, 'pending');
  assertEquals(result.invitationState.staged_token_hash, stagedHash);
  assert(!result.rpcCalls.some((call) => call.name === 'discard_staged_reader_invitation_resend'));
});

Deno.test('Reader invitation resend finalize failure does not claim an expired earlier link still works', async () => {
  const expiredAt = new Date(Date.now() - 60_000).toISOString();
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend',
    initialInvitationState: { status: 'expired', expires_at: expiredAt, token_hash: 'f'.repeat(64) },
    failedRpcAttempts: { finalize_reader_invitation_resend: 2 },
  }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  await assertResendFailure(result,
    'The email was sent and its link works, but we couldn’t finish updating the invite. Resending from Readers reuses the same link and finishes the update.', token);
  assertEquals(resendRpcNames(result), [
    'stage_reader_invitation_resend',
    'finalize_reader_invitation_resend',
    'finalize_reader_invitation_resend',
  ]);
  const latest = latestInvitationRead(result);
  assertEquals(latest.status, 'pending');
  assertEquals(latest.token_hash, 'f'.repeat(64));
  assert(new Date(latest.expires_at).getTime() < Date.now());
  assertEquals(latest.staged_token_hash, await hashToken(token));
  assert(new Date(latest.staged_expires_at ?? '').getTime() > Date.now());
  assertEquals(latest.staged_previous_status, 'expired');
  assert(!result.rpcCalls.some((call) => call.name === 'discard_staged_reader_invitation_resend'));
});

Deno.test('Reader invitation resend finalize retry succeeds after one failure', async () => {
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend', failedRpcAttempts: { finalize_reader_invitation_resend: 1 },
  }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  assertEquals(result.status, 200);
  assertEquals(parsedBody(result), { ok: true, expiresAt: invitationExpiry });
  assertEquals(resendRpcNames(result), [
    'stage_reader_invitation_resend',
    'finalize_reader_invitation_resend',
    'finalize_reader_invitation_resend',
  ]);
  assertEquals(result.invitationState.token_hash, await hashToken(token));
  assertEquals(result.invitationState.staged_token_hash, null);
  assert(!result.rpcCalls.some((call) => call.name === 'discard_staged_reader_invitation_resend'));
  await assertResendResponsePrivacy(result, token);
});

Deno.test('Reader invitation resend finalize retry accepts a committed staged hash after two failures', async () => {
  const result = await runHandler({ action: 'resend', invitationId }, {
    action: 'resend',
    failedRpcAttempts: { finalize_reader_invitation_resend: 2 },
    commitOnFinalizeFailure: true,
  }, { authorization: 'Bearer synthetic-user-jwt' });
  const token = invitationTokenFromResend(result);
  assertEquals(result.status, 200);
  assertEquals(parsedBody(result), { ok: true, expiresAt: invitationExpiry });
  assertEquals(resendRpcNames(result), [
    'stage_reader_invitation_resend',
    'finalize_reader_invitation_resend',
    'finalize_reader_invitation_resend',
  ]);
  const stagedHash = await hashToken(token);
  assertEquals(result.invitationState.token_hash, stagedHash);
  assertEquals(result.invitationState.status, 'pending');
  assertEquals(result.invitationState.staged_token_hash, null);
  assert(!result.rpcCalls.some((call) => call.name === 'discard_staged_reader_invitation_resend'));
  assertEquals(result.invitationReadStates.length, 2);
  assertEquals(result.invitationReadStates[1].token_hash, stagedHash);
  await assertResendResponsePrivacy(result, token);
});

Deno.test('Reader invitation accept succeeds with a hashed token', async () => {
  const token = 'b'.repeat(64);
  const result = await runHandler({ action: 'accept', token },
    { action: 'accept' }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 200);
  assertEquals(parsedBody(result), { ok: true, bookshelfId, childName: 'Synthetic Child' });
  const accept = result.rpcCalls.find((call) => call.name === 'accept_reader_invitation');
  assert(accept, 'Expected accept_reader_invitation to run');
  assertEquals(accept.args.target_token_hash, await hashToken(token));
  await assertTokenNotLeaked(result, token);
});

Deno.test('Reader invitation accept limits context to active memberships on the invitation', async () => {
  const otherId = '00000000-0000-4000-8000-000000000711';
  const run = (options: Partial<FakeOptions>) => runHandler({ action: 'accept', token: 'b'.repeat(64) },
    { action: 'accept', ...options }, { authorization: 'Bearer synthetic-user-jwt' });
  const multiple = await run({ acceptedShelves: [bookshelfId, otherId] });
  assertEquals(parsedBody(multiple), { ok: true });
  const twoLinksOneMember = await run({ acceptedShelves: [bookshelfId, otherId], memberShelves: [bookshelfId] });
  assertEquals(parsedBody(twoLinksOneMember), { ok: true });
  const single = await run({ acceptedShelves: [bookshelfId], memberShelves: [bookshelfId] });
  assertEquals(parsedBody(single), { ok: true, bookshelfId, childName: 'Synthetic Child' });
  const singleNotMember = await run({ acceptedShelves: [bookshelfId], memberShelves: [otherId] });
  assertEquals(parsedBody(singleNotMember), { ok: true });
  const noMembership = await run({ memberShelves: [] });
  assertEquals(parsedBody(noMembership), { ok: true });
  const noLinks = await run({ acceptedShelves: [] });
  assertEquals(parsedBody(noLinks), { ok: true });
  const nonReader = await run({ memberRole: 'parent' });
  assertEquals(parsedBody(nonReader), { ok: true });
  for (const options of [{ failedRpcs: ['accept_reader_invitation'] }, { acceptResult: -1 }]) {
    const denied = await run(options);
    assertEquals(denied.status, 403);
    assertEquals(parsedBody(denied), { code: 'INVITATION_UNAVAILABLE', error: 'This invitation expired or is no longer available.' });
    assert(!denied.calls.some((call) => call.url.includes('/reader_invitation_bookshelves')));
  }
  const fallback = await run({ childName: null });
  assertEquals(parsedBody(fallback), { ok: true, bookshelfId, childName: 'Synthetic fallback' });
  const empty = await run({ childName: '  ' });
  assertEquals(parsedBody(empty), { ok: true, bookshelfId });
  for (const lookupFailure of ['reader_invitation_bookshelves', 'bookshelf_members', 'children']) {
    const failed = await run({ lookupFailure });
    assertEquals(failed.status, 200);
    assertEquals(parsedBody(failed), { ok: true });
  }
  const concurrentAccept = await run({ acceptResult: 0 });
  assertEquals(parsedBody(concurrentAccept), { ok: true });
  const alreadyAccepted = await run({ initialInvitationState: { status: 'accepted', accepted_by: readerId } });
  assertEquals(parsedBody(alreadyAccepted), { ok: true });
  const unavailable = await run({ initialInvitationState: { status: 'accepted', accepted_by: parentId } });
  assertEquals(unavailable.status, 403);
  assertEquals(parsedBody(unavailable), { code: 'INVITATION_UNAVAILABLE', error: 'This invitation expired or is no longer available.' });
  assert(!unavailable.calls.some((call) => call.url.includes('/reader_invitation_bookshelves')));
});

Deno.test('Reader invitation accept denies a mismatched invitee email', async () => {
  const token = 'c'.repeat(64);
  const result = await runHandler({ action: 'accept', token },
    { action: 'accept', invitationEmail: 'different-invitee@example.com' },
    { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 403);
  assertEquals(parsedBody(result), { code: 'EMAIL_MISMATCH', error: 'Sign in with the invited email address.' });
  assert(!result.calls.some((call) => call.url.includes('/reader_invitation_bookshelves')));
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

Deno.test('Reader invitation allowed origins support comma-separated exact origins and fail closed on wildcards', async () => {
  assertEquals(parseAllowedOrigins(undefined), ['https://story.peaces.lol']);
  assertEquals(parseAllowedOrigins(''), ['https://story.peaces.lol']);
  assertEquals(
    parseAllowedOrigins('https://story.peaces.lol, https://family-story-app.pages.dev/ , https://*.example.test, *, http://example.com'),
    ['https://story.peaces.lol', 'https://family-story-app.pages.dev'],
  );
  assertEquals(parseAllowedOrigins('*'), []);
  assertEquals(parseAllowedOrigins('http://localhost:8081, http://127.0.0.1:8081'), ['http://localhost:8081', 'http://127.0.0.1:8081']);

  const allowedOrigin = 'https://story.peaces.lol,https://family-story-app.pages.dev';
  for (const origin of ['https://story.peaces.lol', 'https://family-story-app.pages.dev']) {
    const ok = await runHandler({ action: 'cancel', invitationId },
      { action: 'cancel' }, { authorization: 'Bearer synthetic-user-jwt', allowedOrigin, origin });
    assertEquals(ok.status, 200);
    assertEquals(ok.responseHeaders.get('access-control-allow-origin'), origin);
  }
  const denied = await runHandler({ action: 'cancel', invitationId },
    { action: 'cancel' }, { authorization: 'Bearer synthetic-user-jwt', allowedOrigin, origin: 'https://unlisted.example.test' });
  assertEquals(denied.status, 403);
  assertEquals(denied.responseHeaders.get('access-control-allow-origin'), null);

  const wildcard = await runHandler({ action: 'cancel', invitationId },
    { action: 'cancel' }, { authorization: 'Bearer synthetic-user-jwt', allowedOrigin: '*', origin: 'https://story.peaces.lol' });
  assertEquals(wildcard.status, 403);
});

Deno.test('Reader invitation allows story.peaces.lol redirect when allowed origin is the hosted web app and rejects unlisted redirects', async () => {
  const linkResult = await runHandler({ action: 'create_link', bookshelfId },
    { action: 'create_link' }, {
      authorization: 'Bearer synthetic-user-jwt',
      allowedOrigin: 'https://family-story-app.pages.dev',
      redirectUrl: 'https://story.peaces.lol/auth/callback',
      recipientAllowlist: null,
      resendConfigured: false,
    });
  assertEquals(linkResult.status, 200);
  assert(String(parsedBody(linkResult).inviteUrl).startsWith('https://story.peaces.lol/auth/callback#token='));

  const sendResult = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] },
    { action: 'send' }, {
      authorization: 'Bearer synthetic-user-jwt',
      allowedOrigin: 'https://family-story-app.pages.dev',
      redirectUrl: 'https://story.peaces.lol/auth/callback',
    });
  assertEquals(sendResult.status, 200);
  assertEquals(sendResult.resendCalls.length, 1);

  const badRedirect = await runHandler({ action: 'create_link', bookshelfId },
    { action: 'create_link' }, {
      authorization: 'Bearer synthetic-user-jwt',
      allowedOrigin: 'https://family-story-app.pages.dev',
      redirectUrl: 'https://evil.example/auth/callback',
    });
  assertEquals(badRedirect.status, 502);
  assertEquals(badRedirect.rpcCalls, []);
});

Deno.test('Share link creation works without an email recipient allowlist or Resend credentials', async () => {
  const unset = await runHandler({ action: 'create_link', bookshelfId },
    { action: 'create_link' }, {
      authorization: 'Bearer synthetic-user-jwt',
      recipientAllowlist: null,
      resendConfigured: false,
    });
  assertEquals(unset.status, 200);
  assert(String(parsedBody(unset).inviteUrl).includes('#token='));
  assertEquals(unset.resendCalls, []);

  const empty = await runHandler({ action: 'create_link', bookshelfId },
    { action: 'create_link' }, {
      authorization: 'Bearer synthetic-user-jwt',
      recipientAllowlist: '',
      resendConfigured: false,
    });
  assertEquals(empty.status, 200);
  assert(String(parsedBody(empty).inviteUrl).includes('#token='));
  assertEquals(empty.resendCalls, []);
});

Deno.test('Share link creation uses one recipient key per child and maps the recipient rate limit', async () => {
  const result = await runHandler({ action: 'create_link', bookshelfId },
    { action: 'create_link' }, { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(result.status, 200);
  const created = result.rpcCalls.find((call) => call.name === 'create_reader_link_invitation');
  assert(created, 'Expected create_reader_link_invitation');
  assertEquals(created.args.target_bookshelf_id, bookshelfId);
  assertEquals(created.args.target_recipient_key_hmac, await computeRecipientKeyHmac(
    `link.${bookshelfId}@invite.familystory.invalid`, recipientHmacKey));

  const limited = await runHandler({ action: 'create_link', bookshelfId },
    { action: 'create_link', rpcErrorCodes: { create_reader_link_invitation: 'RL429' } },
    { authorization: 'Bearer synthetic-user-jwt' });
  assertEquals(limited.status, 429);
  assertEquals(JSON.parse(limited.responseBody).code, 'RATE_LIMITED');
});

Deno.test('Reader invitation email configuration failure returns 501 before service work', async () => {
  const result = await runHandler({ action: 'send', email: inviteeEmail, bookshelfIds: [bookshelfId] },
    { action: 'send' }, { authorization: 'Bearer synthetic-user-jwt', emailConfigured: false });
  assertEquals(result.status, 501);
  assertEquals(result.rpcCalls, []);
  assertEquals(result.resendCalls, []);
});
