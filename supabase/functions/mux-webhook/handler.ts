type Environment = Partial<Record<
  'MUX_WEBHOOK_SIGNING_SECRET' | 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY', string
>>;

// Passthrough is the bare Story id (single asset, the original shape) or
// `<storyId>:<segmentIndex>` for one segment of a multi-segment Story.
const passthroughPattern = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?::(\d{1,2}))?$/i;
const MUX_TIMESTAMP_TOLERANCE_SECONDS = 5 * 60;

type MuxWebhookEvent = {
  id?: unknown;
  type?: unknown;
  data?: unknown;
};

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  let difference = left.length ^ right.length;
  for (let index = 0, length = Math.max(left.length, right.length); index < length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

function hexBytes(value: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/i.test(value)) return null;
  const bytes = new Uint8Array(32);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

async function verifySignature(rawBody: string, signatureHeader: string | null, secret: string, now: number): Promise<boolean> {
  if (!signatureHeader) return false;
  const values = new Map<string, string>();
  for (const part of signatureHeader.split(',')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (!values.has(name)) values.set(name, value);
  }
  const timestamp = values.get('t');
  const suppliedSignature = values.get('v1');
  if (!timestamp || !/^\d{1,12}$/.test(timestamp) || !suppliedSignature) return false;
  const time = Number(timestamp);
  if (!Number.isSafeInteger(time) || Math.abs(Math.floor(now / 1000) - time) > MUX_TIMESTAMP_TOLERANCE_SECONDS) return false;
  const signatureBytes = hexBytes(suppliedSignature);
  if (!signatureBytes) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expected = new Uint8Array(await crypto.subtle.sign(
    'HMAC', key, new TextEncoder().encode(timestamp + '.' + rawBody),
  ));
  return constantTimeEqual(expected, signatureBytes);
}

function parsePassthrough(value: unknown): { storyId: string; segmentIndex: number | null } | null {
  if (typeof value !== 'string') return null;
  const match = passthroughPattern.exec(value);
  if (!match) return null;
  if (match[2] === undefined) return { storyId: match[1], segmentIndex: null };
  const segmentIndex = Number(match[2]);
  return segmentIndex >= 0 && segmentIndex <= 19 && String(segmentIndex) === match[2]
    ? { storyId: match[1], segmentIndex }
    : null;
}

function parseReadyEvent(event: MuxWebhookEvent): {
  eventId: string;
  uploadId: string;
  assetId: string;
  playbackId: string;
  storyId: string;
  segmentIndex: number | null;
  durationSeconds: number;
} | null {
  const data = event.data && typeof event.data === 'object' && !Array.isArray(event.data)
    ? event.data as Record<string, unknown>
    : null;
  if (!data || typeof event.id !== 'string' || !event.id || event.id.length > 255 ||
    typeof data.id !== 'string' || !data.id || data.id.length > 255 ||
    typeof data.upload_id !== 'string' || !data.upload_id || data.upload_id.length > 255 ||
    !parsePassthrough(data.passthrough) ||
    data.status !== 'ready' || typeof data.duration !== 'number' || !Number.isFinite(data.duration) ||
    data.duration <= 0 || data.duration > 30 * 60 || !Array.isArray(data.playback_ids)) return null;
  const playback = data.playback_ids.find((value) => value && typeof value === 'object' &&
    (value as { policy?: unknown }).policy === 'signed' &&
    typeof (value as { id?: unknown }).id === 'string' &&
    /^[A-Za-z0-9_-]{1,255}$/.test((value as { id: string }).id));
  if (!playback || typeof (playback as { id?: unknown }).id !== 'string') return null;
  const passthrough = parsePassthrough(data.passthrough)!;
  return {
    eventId: event.id,
    uploadId: data.upload_id,
    assetId: data.id,
    playbackId: (playback as { id: string }).id,
    storyId: passthrough.storyId,
    segmentIndex: passthrough.segmentIndex,
    durationSeconds: data.duration as number,
  };
}

function isOverlongReadyEvent(event: MuxWebhookEvent): boolean {
  const data = event.data && typeof event.data === 'object' && !Array.isArray(event.data)
    ? event.data as Record<string, unknown>
    : null;
  return !!data && data.status === 'ready' && typeof data.duration === 'number' &&
    Number.isFinite(data.duration) && data.duration > 30 * 60;
}

function parseErroredEvent(event: MuxWebhookEvent): {
  eventId: string;
  uploadId: string;
  assetId: string;
  storyId: string;
  segmentIndex: number | null;
} | null {
  const data = event.data && typeof event.data === 'object' && !Array.isArray(event.data)
    ? event.data as Record<string, unknown>
    : null;
  if (!data || typeof event.id !== 'string' || !event.id || event.id.length > 255 ||
    typeof data.id !== 'string' || !data.id || data.id.length > 255 ||
    typeof data.upload_id !== 'string' || !data.upload_id || data.upload_id.length > 255) return null;
  const passthrough = parsePassthrough(data.passthrough);
  if (!passthrough) return null;
  return {
    eventId: event.id, uploadId: data.upload_id, assetId: data.id,
    storyId: passthrough.storyId, segmentIndex: passthrough.segmentIndex,
  };
}

/** Accepts only signed Mux readiness events. Do not log request bodies or signatures. */
export function createMuxWebhookHandler(
  env: Environment,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
) {
  return async (request: Request): Promise<Response> => {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Webhook unavailable' });

    const secret = env.MUX_WEBHOOK_SIGNING_SECRET;
    const supabaseUrl = env.SUPABASE_URL;
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secret || !supabaseUrl || !serviceKey) return reply(503, { error: 'Webhook unavailable' });

    let baseUrl: URL;
    try {
      baseUrl = new URL(supabaseUrl);
      if (baseUrl.protocol !== 'https:' || baseUrl.hostname !== `${baseUrl.hostname.split('.')[0]}.supabase.co`) throw new Error();
    } catch {
      return reply(503, { error: 'Webhook unavailable' });
    }

    let rawBody: string;
    try { rawBody = await request.text(); }
    catch { return reply(400, { error: 'Webhook unavailable' }); }
    if (!(await verifySignature(rawBody, request.headers.get('mux-signature'), secret, now()))) {
      return reply(401, { error: 'Webhook signature required' });
    }

    let event: MuxWebhookEvent;
    try {
      const value: unknown = JSON.parse(rawBody);
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
      event = value as MuxWebhookEvent;
    } catch {
      return reply(400, { error: 'Webhook unavailable' });
    }

    const serviceHeaders = {
      apikey: serviceKey,
      Authorization: 'Bearer ' + serviceKey,
      'Content-Type': 'application/json',
    };
    let rpcName: string;
    let rpcBody: object;
    if (event.type === 'video.asset.ready') {
      const parsed = parseReadyEvent(event);
      if (parsed) {
        rpcName = 'finalize_mux_story_upload';
        rpcBody = {
          target_event_id: parsed.eventId,
          target_upload_id: parsed.uploadId,
          target_asset_id: parsed.assetId,
          target_playback_id: parsed.playbackId,
          target_story_id: parsed.storyId,
          // Only segment events carry the new fields, so a bare passthrough keeps
          // the original call shape and works before migration 0020.
          ...(parsed.segmentIndex === null ? {} : {
            target_segment_index: parsed.segmentIndex,
            target_duration_seconds: parsed.durationSeconds,
          }),
        };
      } else if (isOverlongReadyEvent(event)) {
        // Over the 30 minute limit: mark the upload errored (as for
        // video.asset.errored) and acknowledge so Mux stops retrying.
        const failed = parseErroredEvent(event);
        if (!failed) return reply(400, { error: 'Webhook unavailable' });
        rpcName = 'fail_mux_story_upload';
        rpcBody = {
          target_event_id: failed.eventId,
          target_upload_id: failed.uploadId,
          target_asset_id: failed.assetId,
          target_story_id: failed.storyId,
          ...(failed.segmentIndex === null ? {} : { target_segment_index: failed.segmentIndex }),
        };
      } else {
        return reply(400, { error: 'Webhook unavailable' });
      }
    } else if (event.type === 'video.asset.errored') {
      const parsed = parseErroredEvent(event);
      if (!parsed) return reply(400, { error: 'Webhook unavailable' });
      rpcName = 'fail_mux_story_upload';
      rpcBody = {
        target_event_id: parsed.eventId,
        target_upload_id: parsed.uploadId,
        target_asset_id: parsed.assetId,
        target_story_id: parsed.storyId,
        ...(parsed.segmentIndex === null ? {} : { target_segment_index: parsed.segmentIndex }),
      };
    } else {
      // Other Mux events are expected at this endpoint and need no retry.
      return reply(200, { received: true });
    }

    try {
      const response = await fetcher(new URL('/rest/v1/rpc/' + rpcName, baseUrl), {
        method: 'POST',
        headers: serviceHeaders,
        body: JSON.stringify(rpcBody),
      });
      if (!response.ok) return reply(503, { error: 'Webhook processing unavailable' });
      return reply(200, { received: true });
    } catch {
      return reply(503, { error: 'Webhook processing unavailable' });
    }
  };
}
