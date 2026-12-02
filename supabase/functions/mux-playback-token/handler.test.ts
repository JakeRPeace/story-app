import { createMuxPlaybackTokenHandler } from './handler.ts';

function assert(condition: unknown, message = 'Assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}
function assertEquals(actual: unknown, expected: unknown, message = ''): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(message || 'Expected ' + JSON.stringify(expected) + ', received ' + JSON.stringify(actual));
  }
}
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
function base64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function pem(bytes: Uint8Array): string {
  const encoded = base64(bytes).match(/.{1,64}/g)?.join('\n') ?? '';
  return `-----BEGIN PRIVATE KEY-----\n${encoded}\n-----END PRIVATE KEY-----`;
}
function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(normalized), (char) => char.charCodeAt(0));
}
function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

const storyId = '20000000-0000-4000-8000-000000000020';
const readerId = '20000000-0000-4000-8000-000000000002';
const playbackId = 'synthetic-playback-id';
const request = (story = storyId, authorization = 'Bearer synthetic-reader-jwt') => new Request(
  'https://edge.example.test/mux-playback-token', {
    method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body: JSON.stringify({ storyId: story }),
  },
);

Deno.test('Mux playback tokens require RLS Story access and return a short-lived signed HLS URL', async () => {
  const keyPair = await crypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256',
  }, true, ['sign', 'verify']);
  const privateDer = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey));
  const publicDer = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  const now = 1_800_000_000_000;
  const environment = {
    SUPABASE_URL: 'http://127.0.0.1:54321',
    SUPABASE_PUBLISHABLE_KEY: 'synthetic-public-key',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key',
    MUX_SIGNING_KEY_ID: 'synthetic-key-id',
    MUX_SIGNING_PRIVATE_KEY: btoa(pem(privateDer)),
  };
  const calls: URL[] = [];
  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push(url);
    const headers = new Headers(init.headers);
    if (url.pathname === '/auth/v1/user') {
      assertEquals(headers.get('authorization'), 'Bearer synthetic-reader-jwt');
      assertEquals(headers.get('apikey'), 'synthetic-public-key');
      return jsonResponse({ id: readerId });
    }
    if (url.pathname === '/rest/v1/stories') {
      assertEquals(url.searchParams.get('id'), `eq.${storyId}`);
      assertEquals(url.searchParams.get('select'), 'id,media_provider');
      assertEquals(headers.get('authorization'), 'Bearer synthetic-reader-jwt', 'Story visibility is checked under caller RLS');
      return jsonResponse([{ id: storyId, media_provider: 'mux' }]);
    }
    if (url.pathname === '/rest/v1/recordings') {
      assertEquals(url.searchParams.get('story_id'), `eq.${storyId}`);
      assertEquals(headers.get('authorization'), 'Bearer synthetic-service-role-key', 'Playback IDs stay server-side');
      return jsonResponse([{ mux_playback_id: playbackId }]);
    }
    throw new Error('Unexpected request');
  };
  const response = await createMuxPlaybackTokenHandler(environment, fetcher, () => now)(request());
  assertEquals(response.status, 200);
  const result = await response.json();
  const source = new URL(result.source);
  assertEquals(source.origin, 'https://stream.mux.com');
  assertEquals(source.pathname, `/${playbackId}.m3u8`);
  assertEquals(source.searchParams.size, 1);
  const token = source.searchParams.get('token');
  assert(token);
  const [headerPart, payloadPart, signaturePart] = token.split('.');
  const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(headerPart)));
  const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(payloadPart)));
  assertEquals(header, { alg: 'RS256', typ: 'JWT' });
  assertEquals(claims, { sub: playbackId, aud: 'v', exp: Math.floor(now / 1000) + 45 * 60, kid: 'synthetic-key-id' });
  const verifyKey = await crypto.subtle.importKey('spki', publicDer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  assert(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', verifyKey,
    arrayBuffer(decodeBase64Url(signaturePart)), new TextEncoder().encode(headerPart + '.' + payloadPart)));
  assertEquals(result.expiresAt, (Math.floor(now / 1000) + 45 * 60) * 1000);
  assertEquals(response.headers.get('cache-control'), 'no-store');
  assertEquals(calls.length, 3);
});

Deno.test('Mux playback token fails closed for inaccessible or non-Mux Stories', async () => {
  const keyPair = await crypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256',
  }, true, ['sign', 'verify']);
  const environment = {
    SUPABASE_URL: 'http://127.0.0.1:54321',
    SUPABASE_PUBLISHABLE_KEY: 'synthetic-public-key',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key',
    MUX_SIGNING_KEY_ID: 'synthetic-key-id',
    MUX_SIGNING_PRIVATE_KEY: btoa(pem(new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey)))),
  };
  let recordingsRequested = false;
  const response = await createMuxPlaybackTokenHandler(environment, async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/auth/v1/user') return jsonResponse({ id: readerId });
    if (url.pathname === '/rest/v1/stories') return jsonResponse([{ id: storyId, media_provider: 'storage' }]);
    if (url.pathname === '/rest/v1/recordings') recordingsRequested = true;
    return jsonResponse([]);
  })(request());
  assertEquals(response.status, 404);
  assertEquals(await response.json(), { error: 'Story unavailable' });
  assertEquals(recordingsRequested, false);

  const denied = await createMuxPlaybackTokenHandler(environment, async (input) =>
    new URL(String(input)).pathname === '/auth/v1/user'
      ? jsonResponse({ id: readerId }) : jsonResponse([]))(request());
  assertEquals(denied.status, 404);
});

Deno.test('Mux playback token refuses a tombstoned Story hidden by caller RLS', async () => {
  const keyPair = await crypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256',
  }, true, ['sign', 'verify']);
  const environment = {
    SUPABASE_URL: 'http://127.0.0.1:54321',
    SUPABASE_PUBLISHABLE_KEY: 'synthetic-public-key',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key',
    MUX_SIGNING_KEY_ID: 'synthetic-key-id',
    MUX_SIGNING_PRIVATE_KEY: btoa(pem(new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey)))),
  };
  let recordingsRequested = false;
  const response = await createMuxPlaybackTokenHandler(environment, async (input) => {
    const path = new URL(String(input)).pathname;
    if (path === '/auth/v1/user') return jsonResponse({ id: readerId });
    if (path === '/rest/v1/stories') return jsonResponse([]);
    if (path === '/rest/v1/recordings') recordingsRequested = true;
    return jsonResponse([]);
  })(request());
  assertEquals(response.status, 404);
  assertEquals(await response.json(), { error: 'Story unavailable' });
  assertEquals(recordingsRequested, false);
});

Deno.test('Mux playback token hides missing signing configuration and signing errors', async () => {
  const missing = await createMuxPlaybackTokenHandler({})(request());
  assertEquals(missing.status, 501);
  assertEquals(await missing.json(), { error: 'Playback is unavailable' });

  const invalid = await createMuxPlaybackTokenHandler({
    SUPABASE_URL: 'http://127.0.0.1:54321',
    SUPABASE_PUBLISHABLE_KEY: 'synthetic-public-key',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key',
    MUX_SIGNING_KEY_ID: 'synthetic-key-id',
    MUX_SIGNING_PRIVATE_KEY: 'not-a-private-key',
  }, async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/auth/v1/user') return jsonResponse({ id: readerId });
    if (url.pathname === '/rest/v1/stories') return jsonResponse([{ id: storyId, media_provider: 'mux' }]);
    return jsonResponse([{ mux_playback_id: playbackId }]);
  })(request());
  assertEquals(invalid.status, 502);
  assertEquals(await invalid.json(), { error: 'Playback is unavailable' });
});

Deno.test('Mux playback token can use an exact local development origin', async () => {
  const handler = createMuxPlaybackTokenHandler({ MUX_UPLOAD_ALLOWED_ORIGIN: 'http://localhost:8082' });
  const allowed = await handler(new Request('https://edge.example.test/mux-playback-token', {
    method: 'OPTIONS', headers: { origin: 'http://localhost:8082' },
  }));
  assertEquals(allowed.status, 204);
  assertEquals(allowed.headers.get('access-control-allow-origin'), 'http://localhost:8082');
  const denied = await handler(new Request('https://edge.example.test/mux-playback-token', {
    method: 'OPTIONS', headers: { origin: 'http://localhost:8081' },
  }));
  assertEquals(denied.status, 403);
});

Deno.test('Mux playback token honours the configured origin and still rejects others', async () => {
  const handler = createMuxPlaybackTokenHandler({ MUX_UPLOAD_ALLOWED_ORIGIN: 'https://app.example.test' });
  const allowed = await handler(new Request('https://edge.example.test/token', {
    method: 'OPTIONS', headers: { origin: 'https://app.example.test' },
  }));
  assertEquals(allowed.status, 204);
  assertEquals(allowed.headers.get('access-control-allow-origin'), 'https://app.example.test');
  const other = await handler(new Request('https://edge.example.test/token', {
    method: 'OPTIONS', headers: { origin: 'https://story.peaces.lol' },
  }));
  assertEquals(other.status, 403);
});
