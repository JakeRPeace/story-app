import { createMuxWebhookHandler } from './handler.ts';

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
function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
async function signature(body: string, secret: string, timestamp: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key,
    new TextEncoder().encode(timestamp + '.' + body)));
  return `t=${timestamp},v1=${toHex(digest)}`;
}

const storyId = '20000000-0000-4000-8000-000000000020';
const environment = {
  MUX_WEBHOOK_SIGNING_SECRET: 'synthetic-webhook-secret',
  SUPABASE_URL: 'https://rpnvfmdaceodbcvysdra.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key',
};
const readyEvent = {
  id: 'evt_synthetic_ready',
  type: 'video.asset.ready',
  data: {
    id: 'synthetic-asset-id', upload_id: 'synthetic-upload-id', passthrough: storyId,
    status: 'ready', duration: 9.5,
    playback_ids: [{ id: 'synthetic-playback-id', policy: 'signed' }],
  },
};

Deno.test('Mux webhook verifies the raw-body signature and finalizes only signed, ready assets', async () => {
  const now = 1_800_000_000_000;
  const rawBody = JSON.stringify(readyEvent);
  const muxSignature = await signature(rawBody, environment.MUX_WEBHOOK_SIGNING_SECRET, String(Math.floor(now / 1000)));
  const calls: Array<{ url: URL; body: unknown }> = [];
  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url, body: JSON.parse(String(init.body)) });
    assertEquals(new Headers(init.headers).get('authorization'), 'Bearer synthetic-service-role-key');
    return jsonResponse([]);
  };
  const handler = createMuxWebhookHandler(environment, fetcher, () => now);
  const response = await handler(new Request('https://edge.example.test/mux-webhook', {
    method: 'POST', headers: { 'mux-signature': muxSignature, 'content-type': 'application/json' }, body: rawBody,
  }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { received: true });
  assertEquals(calls, [{
    url: new URL('https://rpnvfmdaceodbcvysdra.supabase.co/rest/v1/rpc/finalize_mux_story_upload'),
    body: {
      target_event_id: 'evt_synthetic_ready', target_upload_id: 'synthetic-upload-id',
      target_asset_id: 'synthetic-asset-id', target_playback_id: 'synthetic-playback-id', target_story_id: storyId,
    },
  }]);
});

Deno.test('Mux webhook rejects invalid and stale signatures before any database request', async () => {
  const now = 1_800_000_000_000;
  let calls = 0;
  const fetcher: typeof fetch = async () => { calls += 1; return jsonResponse([]); };
  const handler = createMuxWebhookHandler(environment, fetcher, () => now);
  const rawBody = JSON.stringify(readyEvent);
  const valid = await signature(rawBody, environment.MUX_WEBHOOK_SIGNING_SECRET, String(Math.floor(now / 1000)));
  const stale = await signature(rawBody, environment.MUX_WEBHOOK_SIGNING_SECRET, String(Math.floor(now / 1000) - 301));
  for (const header of [null, 't=bad,v1=123', valid.replace(/.$/, '0'), stale]) {
    const response = await handler(new Request('https://edge.example.test/mux-webhook', {
      method: 'POST', headers: header ? { 'mux-signature': header } : {}, body: rawBody,
    }));
    assertEquals(response.status, 401);
  }
  assertEquals(calls, 0);
});

Deno.test('Mux webhook ignores unrelated valid events and rejects readiness without a signed playback id', async () => {
  const now = 1_800_000_000_000;
  let calls = 0;
  const handler = createMuxWebhookHandler(environment, async () => {
    calls += 1;
    return jsonResponse([]);
  }, () => now);
  const ignored = JSON.stringify({ id: 'evt_other', type: 'video.upload.asset_created', data: {} });
  const ignoredResponse = await handler(new Request('https://edge.example.test/mux-webhook', {
    method: 'POST', headers: { 'mux-signature': await signature(ignored, environment.MUX_WEBHOOK_SIGNING_SECRET, String(Math.floor(now / 1000))) }, body: ignored,
  }));
  assertEquals(ignoredResponse.status, 200);
  const invalidEvent = JSON.stringify({ ...readyEvent, data: { ...readyEvent.data, playback_ids: [{ id: 'public-id', policy: 'public' }] } });
  const invalidResponse = await handler(new Request('https://edge.example.test/mux-webhook', {
    method: 'POST', headers: { 'mux-signature': await signature(invalidEvent, environment.MUX_WEBHOOK_SIGNING_SECRET, String(Math.floor(now / 1000))) }, body: invalidEvent,
  }));
  assertEquals(invalidResponse.status, 400);
  assertEquals(calls, 0);
});

Deno.test('Mux asset errors use the service-only failure RPC and do not reveal provider details', async () => {
  const now = 1_800_000_000_000;
  const event = { id: 'evt_synthetic_errored', type: 'video.asset.errored', data: {
    id: 'synthetic-asset-id', upload_id: 'synthetic-upload-id', passthrough: storyId,
  } };
  const body = JSON.stringify(event);
  let call: { url: URL; body: unknown } | undefined;
  const handler = createMuxWebhookHandler(environment, async (input, init = {}) => {
    call = { url: new URL(String(input)), body: JSON.parse(String(init.body)) };
    return jsonResponse(null, 200);
  }, () => now);
  const response = await handler(new Request('https://edge.example.test/mux-webhook', {
    method: 'POST', headers: { 'mux-signature': await signature(body, environment.MUX_WEBHOOK_SIGNING_SECRET, String(Math.floor(now / 1000))) }, body,
  }));
  assertEquals(response.status, 200);
  assertEquals(call?.url.pathname, '/rest/v1/rpc/fail_mux_story_upload');
  assertEquals(call?.body, {
    target_event_id: 'evt_synthetic_errored', target_upload_id: 'synthetic-upload-id',
    target_asset_id: 'synthetic-asset-id', target_story_id: storyId,
  });
});

Deno.test('Mux webhook retries when the finalization transaction fails', async () => {
  const now = 1_800_000_000_000;
  const body = JSON.stringify(readyEvent);
  const handler = createMuxWebhookHandler(environment, async () => new Response('private detail', { status: 503 }), () => now);
  const response = await handler(new Request('https://edge.example.test/mux-webhook', {
    method: 'POST', headers: { 'mux-signature': await signature(body, environment.MUX_WEBHOOK_SIGNING_SECRET, String(Math.floor(now / 1000))) }, body,
  }));
  assertEquals(response.status, 503);
  assertEquals(await response.json(), { error: 'Webhook processing unavailable' });
});

Deno.test('Mux webhook marks an over-long ready asset errored through the failure RPC and acknowledges it', async () => {
  const now = 1_800_000_000_000;
  const body = JSON.stringify({ ...readyEvent, id: 'evt_synthetic_overlong', data: { ...readyEvent.data, duration: 30 * 60 + 1 } });
  const calls: Array<{ url: URL; body: unknown }> = [];
  const handler = createMuxWebhookHandler(environment, async (input, init = {}) => {
    calls.push({ url: new URL(String(input)), body: JSON.parse(String(init.body)) });
    return jsonResponse(null, 200);
  }, () => now);
  const response = await handler(new Request('https://edge.example.test/mux-webhook', {
    method: 'POST', headers: { 'mux-signature': await signature(body, environment.MUX_WEBHOOK_SIGNING_SECRET, String(Math.floor(now / 1000))) }, body,
  }));
  assertEquals(response.status, 200);
  assertEquals(calls.length, 1);
  assertEquals(calls[0].url.pathname, '/rest/v1/rpc/fail_mux_story_upload');
  assertEquals(calls[0].body, {
    target_event_id: 'evt_synthetic_overlong', target_upload_id: 'synthetic-upload-id',
    target_asset_id: 'synthetic-asset-id', target_story_id: storyId,
  });
});

async function deliver(event: unknown, now = 1_800_000_000_000) {
  const body = JSON.stringify(event);
  const calls: Array<{ url: URL; body: unknown }> = [];
  const handler = createMuxWebhookHandler(environment, async (input, init = {}) => {
    calls.push({ url: new URL(String(input)), body: JSON.parse(String(init.body)) });
    return jsonResponse(null, 200);
  }, () => now);
  const response = await handler(new Request('https://edge.example.test/mux-webhook', {
    method: 'POST',
    headers: { 'mux-signature': await signature(body, environment.MUX_WEBHOOK_SIGNING_SECRET, String(Math.floor(now / 1000))) },
    body,
  }));
  return { response, calls };
}

Deno.test('Mux webhook finalizes a segment from the <storyId>:<index> passthrough with its duration', async () => {
  const { response, calls } = await deliver({
    ...readyEvent, id: 'evt_synthetic_segment_ready',
    data: { ...readyEvent.data, passthrough: `${storyId}:2`, duration: 123.5 },
  });
  assertEquals(response.status, 200);
  assertEquals(calls.length, 1);
  assertEquals(calls[0].url.pathname, '/rest/v1/rpc/finalize_mux_story_upload');
  assertEquals(calls[0].body, {
    target_event_id: 'evt_synthetic_segment_ready', target_upload_id: 'synthetic-upload-id',
    target_asset_id: 'synthetic-asset-id', target_playback_id: 'synthetic-playback-id', target_story_id: storyId,
    target_segment_index: 2, target_duration_seconds: 123.5,
  });
});

Deno.test('Mux webhook keeps the original call shape for the old bare passthrough', async () => {
  const { response, calls } = await deliver({ ...readyEvent, id: 'evt_synthetic_bare' });
  assertEquals(response.status, 200);
  assertEquals(Object.keys(calls[0].body as object).sort(), [
    'target_asset_id', 'target_event_id', 'target_playback_id', 'target_story_id', 'target_upload_id',
  ]);
});

Deno.test('Mux webhook fails a segment (errored and over-long) through the failure RPC with its index', async () => {
  const errored = await deliver({ id: 'evt_synthetic_segment_errored', type: 'video.asset.errored', data: {
    id: 'synthetic-asset-id', upload_id: 'synthetic-upload-id', passthrough: `${storyId}:19`,
  } });
  assertEquals(errored.response.status, 200);
  assertEquals(errored.calls[0].url.pathname, '/rest/v1/rpc/fail_mux_story_upload');
  assertEquals(errored.calls[0].body, {
    target_event_id: 'evt_synthetic_segment_errored', target_upload_id: 'synthetic-upload-id',
    target_asset_id: 'synthetic-asset-id', target_story_id: storyId, target_segment_index: 19,
  });
  const overlong = await deliver({
    ...readyEvent, id: 'evt_synthetic_segment_overlong',
    data: { ...readyEvent.data, passthrough: `${storyId}:1`, duration: 30 * 60 + 1 },
  });
  assertEquals(overlong.response.status, 200);
  assertEquals(overlong.calls[0].url.pathname, '/rest/v1/rpc/fail_mux_story_upload');
  assertEquals((overlong.calls[0].body as { target_segment_index: number }).target_segment_index, 1);
});

Deno.test('Mux webhook rejects malformed segment passthrough values without a database call', async () => {
  for (const passthrough of [`${storyId}:20`, `${storyId}:-1`, `${storyId}:01`, `${storyId}:`, `${storyId}:1:2`, `${storyId}:a`, `x:${storyId}`]) {
    const { response, calls } = await deliver({
      ...readyEvent, id: 'evt_synthetic_bad_passthrough', data: { ...readyEvent.data, passthrough },
    });
    assertEquals(response.status, 400, passthrough);
    assertEquals(calls.length, 0);
  }
});
