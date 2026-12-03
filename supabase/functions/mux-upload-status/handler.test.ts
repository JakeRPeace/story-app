import { createMuxUploadStatusHandler } from './handler.ts';

function assertEquals(actual: unknown, expected: unknown, message = ''): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(message || 'Expected ' + JSON.stringify(expected) + ', received ' + JSON.stringify(actual));
  }
}
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const storyId = '20000000-0000-4000-8000-000000000020';
const readerId = '20000000-0000-4000-8000-000000000002';
const shelfId = '20000000-0000-4000-8000-000000000010';
const environment = {
  SUPABASE_URL: 'https://rpnvfmdaceodbcvysdra.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'synthetic-public-key',
};
const request = (story = storyId, authorization = 'Bearer synthetic-reader-jwt') => new Request(
  'https://edge.example.test/mux-upload-status', {
    method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body: JSON.stringify({ storyId: story }),
  },
);

Deno.test('Mux upload status is scoped to the signed-in Reader reservation', async () => {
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
    if (url.pathname === '/rest/v1/story_uploads') {
      assertEquals(url.searchParams.get('id'), `eq.${storyId}`);
      assertEquals(url.searchParams.get('reader_id'), `eq.${readerId}`);
      assertEquals(url.searchParams.get('select'), 'id,reader_id,mux_status');
      return jsonResponse([{ id: storyId, reader_id: readerId, mux_status: 'ready' }]);
    }
    if (url.pathname === '/rest/v1/story_bookshelves') {
      assertEquals(url.searchParams.get('story_id'), `eq.${storyId}`);
      assertEquals(url.searchParams.get('removed_at'), 'is.null');
      return jsonResponse([{ bookshelf_id: shelfId }]);
    }
    throw new Error('Unexpected request');
  };
  const response = await createMuxUploadStatusHandler(environment, fetcher)(request());
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { status: 'ready', storyId, linkedBookshelfIds: [shelfId] });
  assertEquals(calls.length, 3);
});

Deno.test('Mux upload status reports in-progress states without publishing metadata', async () => {
  for (const status of ['waiting', 'processing', 'errored']) {
    let calls = 0;
    const response = await createMuxUploadStatusHandler(environment, async (input) => {
      calls += 1;
      const url = new URL(String(input));
      return url.pathname === '/auth/v1/user'
        ? jsonResponse({ id: readerId })
        : jsonResponse([{ id: storyId, reader_id: readerId, mux_status: status }]);
    })(request());
    assertEquals(response.status, 200);
    assertEquals(await response.json(), { status });
    assertEquals(calls, 2);
  }
});

Deno.test('Mux upload status does not authorize another Reader or a Story with no active links', async () => {
  const noReservation = await createMuxUploadStatusHandler(environment, async (input) => {
    return new URL(String(input)).pathname === '/auth/v1/user'
      ? jsonResponse({ id: readerId }) : jsonResponse([]);
  })(request());
  assertEquals(noReservation.status, 404);

  const noLinks = await createMuxUploadStatusHandler(environment, async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/auth/v1/user') return jsonResponse({ id: readerId });
    if (url.pathname === '/rest/v1/story_uploads') return jsonResponse([{ id: storyId, reader_id: readerId, mux_status: 'ready' }]);
    return jsonResponse([]);
  })(request());
  assertEquals(noLinks.status, 409);
  assertEquals(await noLinks.json(), { error: 'Upload unavailable' });
});

Deno.test('Mux upload status can use an exact local development origin', async () => {
  const handler = createMuxUploadStatusHandler({ ...environment, MUX_UPLOAD_ALLOWED_ORIGIN: 'http://localhost:8082' });
  const allowed = await handler(new Request('https://edge.example.test/mux-upload-status', {
    method: 'OPTIONS', headers: { origin: 'http://localhost:8082' },
  }));
  assertEquals(allowed.status, 204);
  assertEquals(allowed.headers.get('access-control-allow-origin'), 'http://localhost:8082');
  const denied = await handler(new Request('https://edge.example.test/mux-upload-status', {
    method: 'OPTIONS', headers: { origin: 'http://localhost:8081' },
  }));
  assertEquals(denied.status, 403);
});

Deno.test('Mux upload status honours the configured origin and still rejects others', async () => {
  const handler = createMuxUploadStatusHandler({ ...environment, MUX_UPLOAD_ALLOWED_ORIGIN: 'https://app.example.test' });
  const allowed = await handler(new Request('https://edge.example.test/status', {
    method: 'OPTIONS', headers: { origin: 'https://app.example.test' },
  }));
  assertEquals(allowed.status, 204);
  assertEquals(allowed.headers.get('access-control-allow-origin'), 'https://app.example.test');
  const defaultOrigin = await handler(new Request('https://edge.example.test/status', {
    method: 'OPTIONS', headers: { origin: 'https://story.peaces.lol' },
  }));
  assertEquals(defaultOrigin.status, 403);
});

Deno.test('Mux upload status reports the aggregate state of a multi-segment upload and links only when published', async () => {
  for (const status of ['waiting', 'processing', 'errored']) {
    const response = await createMuxUploadStatusHandler(environment, async (input) => {
      const url = new URL(String(input));
      if (url.pathname === '/auth/v1/user') return jsonResponse({ id: readerId });
      if (url.pathname === '/rest/v1/story_uploads') return jsonResponse([{ id: storyId, reader_id: readerId, mux_status: status }]);
      throw new Error('A partially ready multi-segment upload must not read Bookshelf links');
    })(request());
    assertEquals(await response.json(), { status });
  }
});
