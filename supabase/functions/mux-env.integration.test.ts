import { createMuxUploadHandler } from './mux-upload/handler.ts';
import { createStoryCleanupHandler } from './story-cleanup/handler.ts';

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

const storyId = '50000000-0000-4000-8000-000000000020';
const deletionId = '50000000-0000-4000-8000-000000000030';
const readerId = '50000000-0000-4000-8000-000000000002';
const bookshelfId = '50000000-0000-4000-8000-000000000010';
const uploadId = 'synthetic-mux-upload';
const assetId = 'synthetic-mux-passthrough-asset';
const serviceKey = 'synthetic-service-role-key';
const anonKey = 'synthetic-publishable-key';
const muxTokenId = 'synthetic-mux-token-id';
const muxTokenSecret = 'synthetic-mux-token-secret';
const cronSecret = 'synthetic-cron-secret';
const supabaseUrl = 'https://your-project-ref.supabase.co';

type SharedEnvironment = {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  MUX_TOKEN_ID: string;
  MUX_TOKEN_SECRET: string;
  STORY_CLEANUP_CRON_SECRET: string;
  MUX_UPLOAD_ENABLED?: string;
};

async function runCase(flag: 'on' | 'off', inheritedPassthrough?: string): Promise<string> {
  const env: SharedEnvironment = {
    SUPABASE_URL: supabaseUrl,
    SUPABASE_ANON_KEY: anonKey,
    SUPABASE_PUBLISHABLE_KEY: anonKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    MUX_TOKEN_ID: muxTokenId,
    MUX_TOKEN_SECRET: muxTokenSecret,
    STORY_CLEANUP_CRON_SECRET: cronSecret,
    MUX_UPLOAD_ENABLED: flag,
  };
  const state: {
    reservation: { id: string; reader_id: string; bookshelf_id: string; expires_at: string; mux_upload_id: string | null; mux_asset_id: string | null; mux_status: string } | null;
    muxPassthrough: string | null;
    muxAsset: { id: string; passthrough: string } | null;
    muxDeletes: string[];
    calls: Array<{ url: URL; method: string }>;
  } = {
    reservation: {
      id: storyId,
      reader_id: readerId,
      bookshelf_id: bookshelfId,
      expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      mux_upload_id: null,
      mux_asset_id: null,
      mux_status: 'waiting',
    },
    muxPassthrough: null,
    muxAsset: null,
    muxDeletes: [],
    calls: [],
  };

  const fetcher: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const headers = new Headers(init.headers);
    state.calls.push({ url, method });

    if (url.hostname === 'api.mux.com') {
      assertEquals(headers.get('authorization'), 'Basic ' + btoa(muxTokenId + ':' + muxTokenSecret));
      if (url.pathname === '/video/v1/uploads' && method === 'POST') {
        const body = JSON.parse(String(init.body ?? '{}'));
        state.muxPassthrough = body.new_asset_settings?.passthrough ?? null;
        assertEquals(state.muxPassthrough, storyId, 'mux-upload sends the Story id as the Mux passthrough');
        return jsonResponse({ data: { id: uploadId, url: 'https://upload.example.test/synthetic' } });
      }
      if (url.pathname === '/video/v1/assets' && method === 'GET') {
        return jsonResponse({ data: state.muxAsset ? [state.muxAsset] : [] });
      }
      if (url.pathname.startsWith('/video/v1/assets/') && method === 'DELETE') {
        const id = decodeURIComponent(url.pathname.slice('/video/v1/assets/'.length));
        state.muxDeletes.push(id);
        if (state.muxAsset?.id === id) state.muxAsset = null;
        return new Response(null, { status: 204 });
      }
      throw new Error('Unexpected synthetic Mux request ' + method + ' ' + url.pathname);
    }

    if (url.pathname === '/auth/v1/user') return jsonResponse({ id: readerId });
    if (url.pathname === '/rest/v1/story_uploads') {
      if (method === 'PATCH') {
        const patch = JSON.parse(String(init.body ?? '{}'));
        if (!state.reservation) return jsonResponse([]);
        if (typeof patch.mux_upload_id === 'string') state.reservation.mux_upload_id = patch.mux_upload_id;
        if (typeof patch.mux_asset_id === 'string') state.reservation.mux_asset_id = patch.mux_asset_id;
        if (typeof patch.mux_status === 'string') state.reservation.mux_status = patch.mux_status;
        return jsonResponse([{
          id: state.reservation.id,
          reader_id: state.reservation.reader_id,
          mux_upload_id: state.reservation.mux_upload_id,
          mux_asset_id: state.reservation.mux_asset_id,
          mux_status: state.reservation.mux_status,
        }]);
      }
      const select = url.searchParams.get('select');
      if (select === 'id,reader_id,mux_upload_id,mux_asset_id,mux_status') {
        if (!state.reservation) return jsonResponse([]);
        return jsonResponse([{
          id: state.reservation.id,
          reader_id: state.reservation.reader_id,
          mux_upload_id: state.reservation.mux_upload_id,
          mux_asset_id: state.reservation.mux_asset_id,
          mux_status: state.reservation.mux_status,
        }]);
      }
      if (select === 'id,reader_id,bookshelf_id,expires_at') {
        return jsonResponse(state.reservation ? [state.reservation] : []);
      }
      if (select === 'bookshelf_id,mux_upload_id,mux_asset_id,mux_segment_count') {
        // Simulate a reservation that disappeared before cleanup, leaving only
        // the passthrough on the Mux asset for the tombstone search to find.
        return jsonResponse([]);
      }
      throw new Error('Unexpected synthetic story_uploads select ' + select);
    }
    if (url.pathname === '/rest/v1/stories') return jsonResponse([]);
    if (url.pathname === '/storage/v1/object/list/story-media') return jsonResponse([]);
    if (url.pathname === '/storage/v1/object/story-media' && method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.split('/').at(-1);
      if (name === 'enqueue_expired_story_uploads') return jsonResponse(0);
      if (name === 'abandon_exhausted_story_deletions') return jsonResponse([]);
      if (name === 'claim_story_deletions') return jsonResponse([{
        id: deletionId,
        story_id: storyId,
        bookshelf_id: bookshelfId,
        media_bookshelf_ids: [bookshelfId],
        status: 'pending',
        media_paths: [],
        mux_asset_id: null,
        mux_upload_id: null,
        mux_search_page: null,
        requested_at: '2026-10-01T00:00:00.000Z',
        claimed_at: null,
        lease_until: null,
      }]);
      if (name === 'shared_story_media_paths') return jsonResponse([]);
      if (name === 'purge_story_deletions') return jsonResponse(0);
      if (name === 'mark_story_deletion_failed') return jsonResponse(false);
      return new Response(null, { status: 204 });
    }
    throw new Error('Unexpected synthetic request ' + method + ' ' + url.pathname);
  };

  const uploadHandler = createMuxUploadHandler(env, fetcher, () => {}, ['your-project-ref']);
  const uploadResponse = await uploadHandler(new Request('https://edge.example.test/mux-upload', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer synthetic-reader-jwt' },
    body: JSON.stringify({ bookshelfId, storyId }),
  }));

  if (flag === 'on') {
    assertEquals(uploadResponse.status, 201);
    assertEquals(state.reservation?.mux_upload_id, uploadId, 'mux-upload binds the direct upload id');
    // Model the asset that Mux creates later from the passthrough captured in
    // the upload request. Cleanup receives neither the upload nor asset id.
    state.muxAsset = { id: assetId, passthrough: state.muxPassthrough! };
  } else {
    assertEquals(uploadResponse.status, 501, 'uploads stay disabled when the switch is off');
    assert(inheritedPassthrough, 'the off case reuses a passthrough created by mux-upload in the on case');
    state.muxPassthrough = inheritedPassthrough;
    state.muxAsset = { id: assetId, passthrough: inheritedPassthrough };
  }

  // The row is gone and the deletion tombstone contains no provider ids. This
  // forces cleanup to find the synthetic upload asset through its passthrough.
  state.reservation = null;
  const cleanupHandler = createStoryCleanupHandler(env, fetcher, () => {});
  const cleanupResponse = await cleanupHandler(new Request('https://edge.example.test/story-cleanup', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-story-cleanup-cron-secret': cronSecret },
    body: JSON.stringify({ action: 'sweep' }),
  }));
  assertEquals(await cleanupResponse.json(), { status: 'swept', deleted: 1, pending: 0, abandoned: 0, purged: 0 });
  assertEquals(state.muxDeletes, [assetId], 'cleanup finds and deletes the never-recorded passthrough asset');
  return state.muxPassthrough!;
}

Deno.test('Mux cleanup env semantics stay token based when uploads are on or off', async () => {
  const passthrough = await runCase('on');
  await runCase('off', passthrough);
});
