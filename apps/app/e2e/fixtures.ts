import { test as base, expect, type Page, type Route } from '@playwright/test';
import { checkA11y } from './helpers/a11y';

export { expect };

export const SHELF_ID = 'cccccccc-0000-4000-8000-000000000011';
export const VALID_TOKEN = 'a'.repeat(64);
export const EXPIRED_TOKEN = 'e'.repeat(64);

const MOCK_NOW = Date.parse('2026-11-01T12:00:00.000Z');
const parentId = 'aaaaaaaa-0000-4000-8000-000000000001';
const readerId = 'bbbbbbbb-0000-4000-8000-000000000002';
const users = {
  parent: { id: parentId, email: 'parent.qa@example.com', name: 'Parent Synthetic' },
  reader: { id: readerId, email: 'reader.qa@example.com', name: 'Reader Synthetic' },
  wrong: { id: 'bbbbbbbb-0000-4000-8000-0000000000ff', email: 'other.qa@example.com', name: 'Other Synthetic' },
};

export type MockRole = keyof typeof users;
export type BuildVariant = 'local' | 'hosted-on' | 'hosted-off';
type MockRow = Record<string, unknown>;
type MockScenario =
  | 'full'
  | 'empty'
  | 'listError'
  | 'sendDup'
  | 'activeDup'
  | 'legacy409'
  | 'selfInvite'
  | 'acceptNoShelf'
  | 'acceptLong'
  | 'wrongEmail'
  | 'exchangeFail'
  | 'actionFail';

type RequestRecord = { url: string; method: string; body: string; referer: string };
type EmailPayload = { to: string; subject: string; text: string; invitationUrl: string };

function encoded(value: object): string {
  return btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function makeSession(role: MockRole) {
  const me = users[role];
  const expiresAt = Math.floor(MOCK_NOW / 1000) + 86_400;
  const user = {
    id: me.id,
    email: me.email,
    aud: 'authenticated',
    role: 'authenticated',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    user_metadata: { display_name: me.name },
    app_metadata: {},
  };
  return {
    access_token: `${encoded({ alg: 'HS256', typ: 'JWT' })}.${encoded({ sub: me.id, email: me.email, exp: expiresAt, role: 'authenticated', aud: 'authenticated' })}.qa-fake-signature`,
    token_type: 'bearer',
    expires_in: 86_400,
    expires_at: expiresAt,
    refresh_token: 'qa-fake-refresh',
    user,
  };
}

function expiry(days: number): string {
  return new Date(MOCK_NOW + days * 86_400_000).toISOString();
}

function makeShelves(): MockRow[] {
  return ['A', 'B', 'C'].map((letter, index) => ({
    id: index === 0 ? SHELF_ID : `cccccccc-0000-4000-8000-00000000001${index + 1}`,
    child_name: `Test Child ${letter}`,
    owner_id: parentId,
    child: { id: `dddddddd-0000-4000-8000-00000000000${index + 1}`, name: `Test Child ${letter}`, avatar_key: 'leaf' },
  }));
}

function makeReaders(): MockRow[] {
  return [
    { id: `reader:${readerId}`, reader_id: readerId, email: users.reader.email, display_name: 'Reader Synthetic', status: 'active', bookshelf_ids: [SHELF_ID], story_count: 3 },
    { id: 'inv-p1', email: 'pending.qa@example.com', display_name: 'Pending Synthetic', status: 'pending', bookshelf_ids: [SHELF_ID], expires_at: expiry(5) },
    { id: 'inv-p2', email: 'second.qa@example.com', display_name: 'Second Synthetic', status: 'pending', bookshelf_ids: [SHELF_ID], expires_at: expiry(7) },
    { id: 'inv-x1', email: 'expired.qa@example.com', display_name: 'Expired Synthetic', status: 'expired', bookshelf_ids: [SHELF_ID], expires_at: expiry(-1) },
    { id: 'inv-d1', email: 'declined.qa@example.com', display_name: 'Declined Synthetic', status: 'declined', bookshelf_ids: [SHELF_ID] },
    { id: 'reader:r4', reader_id: 'bbbbbbbb-0000-4000-8000-000000000004', email: 'removed.qa@example.com', display_name: 'Removed Synthetic', status: 'removed', bookshelf_ids: [SHELF_ID] },
  ];
}

function parseRecord(value: string): MockRow {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as MockRow : {};
  } catch {
    return {};
  }
}

function parseRows(value: string): MockRow[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter((item): item is MockRow => !!item && typeof item === 'object' && !Array.isArray(item));
    return parsed && typeof parsed === 'object' ? [parsed as MockRow] : [];
  } catch {
    return [];
  }
}

export class MockBackend {
  scenario: MockScenario = 'full';
  role: MockRole = 'parent';
  calls: MockRow[] = [];
  requests: RequestRecord[] = [];
  emailPayloads: EmailPayload[] = [];
  oldTokenInvalidated = false;
  shelves = makeShelves();
  stories: MockRow[] = [];
  readers = makeReaders();
}

type Fixtures = {
  mock: MockBackend;
  loginAs: (role: MockRole) => Promise<void>;
  prepareInvitation: (token: string) => Promise<void>;
  gotoApp: (path: string, variant?: BuildVariant) => Promise<void>;
  checkA11y: () => Promise<void>;
  tokenLeakGuard: (token: string) => Promise<void>;
};

const localPort = Number(process.env.E2E_LOCAL_PORT || 4391);
const hostedOnPort = Number(process.env.E2E_HOSTED_ON_PORT || 4392);
const hostedOffPort = Number(process.env.E2E_HOSTED_OFF_PORT || 4393);
const mockPort = Number(process.env.E2E_MOCK_PORT || 4394);
const staticPorts = new Set([String(localPort), String(hostedOnPort), String(hostedOffPort)]);

function requestRows(rows: MockRow[], url: URL): MockRow[] {
  const filtered = rows.filter((row) => {
    for (const key of ['id', 'story_id', 'bookshelf_id', 'owner_id', 'created_by', 'user_id']) {
      const filter = url.searchParams.get(key);
      if (filter?.startsWith('eq.') && row[key] !== filter.slice(3)) return false;
    }
    return true;
  });
  return url.searchParams.get('select') === 'id'
    ? filtered.map((row) => ({ id: row.id }))
    : filtered;
}

async function fulfillJson(route: Route, status: number, data?: unknown): Promise<void> {
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'access-control-expose-headers': '*',
  };
  await route.fulfill({
    status,
    headers,
    contentType: 'application/json',
    body: data === undefined ? '' : JSON.stringify(data),
  });
}

export const test = base.extend<Fixtures>({
  mock: [async ({ context }, use) => {
    const mock = new MockBackend();
    await context.addInitScript(() => {
      const entries: string[] = [];
      Object.assign(window, { qaHistoryEntries: entries });
      for (const method of ['pushState', 'replaceState'] as const) {
        const original = history[method].bind(history);
        history[method] = (...args) => {
          if (args[2] != null) entries.push(new URL(String(args[2]), location.href).href);
          return original(...args);
        };
      }
    });
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const body = request.postData() || '';
      mock.requests.push({ url: request.url(), method: request.method(), body, referer: request.headers().referer || '' });

      if (url.hostname === '127.0.0.1' && staticPorts.has(url.port)) {
        if (url.pathname === '/__qa/calls') {
          await fulfillJson(route, 200, { calls: mock.calls, requests: mock.requests, emailPayloads: mock.emailPayloads });
          return;
        }
        await route.continue();
        return;
      }
      if (url.hostname !== '127.0.0.1' || url.port !== String(mockPort)) {
        await route.abort();
        return;
      }

      const reply = async (status: number, data?: unknown) => fulfillJson(route, status, data);
      if (request.method() === 'OPTIONS') {
        await reply(204);
        return;
      }

      const me = users[mock.role];
      if (url.pathname === '/__qa/calls') {
        await reply(200, { calls: mock.calls, requests: mock.requests, emailPayloads: mock.emailPayloads });
        return;
      }
      if (url.pathname === '/auth/v1/user') {
        await reply(200, makeSession(mock.role).user);
        return;
      }
      if (url.pathname === '/auth/v1/token') {
        await reply(mock.scenario === 'exchangeFail' ? 400 : 200, mock.scenario === 'exchangeFail'
          ? { error: 'invalid_grant', error_description: 'QA mock exchange failure' }
          : makeSession(mock.role));
        return;
      }
      if (url.pathname === '/auth/v1/verify') {
        await reply(mock.scenario === 'exchangeFail' ? 400 : 200, mock.scenario === 'exchangeFail'
          ? { error: 'invalid_grant', error_description: 'QA mock verification failure' }
          : makeSession(mock.role));
        return;
      }
      if (url.pathname === '/auth/v1/otp') {
        await reply(200, { user: null, session: null });
        return;
      }
      if (url.pathname === '/auth/v1/logout') {
        await reply(204);
        return;
      }
      if (url.pathname.startsWith('/auth/v1/')) {
        await reply(200, {});
        return;
      }

      if (url.pathname.startsWith('/storage/v1/')) {
        if (url.pathname === '/storage/v1/object/sign/story-media' && request.method() === 'POST') {
          const paths = parseRecord(body).paths;
          const requestedPaths = Array.isArray(paths) ? paths : [];
          await reply(200, requestedPaths.map((item) => ({ error: null, path: item, signedURL: `http://127.0.0.1:${mockPort}/mock/story-media/qa-synthetic.webm` })));
          return;
        }
        await reply(404, { message: 'Synthetic media unavailable' });
        return;
      }

      if (url.pathname.startsWith('/rest/v1/')) {
        const table = url.pathname.slice('/rest/v1/'.length);
        const hostedShelves = mock.role === 'parent' ? mock.shelves : mock.shelves.slice(0, 1);
        const visibleStories = mock.role === 'parent'
          ? mock.stories
          : mock.stories.filter((story) => story.created_by === me.id);
        let rows: MockRow[] = [];
        if (table === 'bookshelves') rows = hostedShelves;
        if (table === 'bookshelf_members') {
          rows = hostedShelves.map((shelf) => ({ bookshelf_id: shelf.id, user_id: me.id, role: mock.role === 'parent' ? 'parent' : 'reader', status: 'active' }));
        }
        if (table === 'profiles') rows = [{ user_id: me.id, display_name: me.name, avatar_key: 'flower' }];
        if (table === 'stories') rows = visibleStories;
        if (table === 'story_bookshelves') {
          rows = visibleStories.map((story) => ({ story_id: story.id, bookshelf_id: story.bookshelf_id || SHELF_ID, stories: story }));
        }
        if (request.method() === 'POST') {
          const inserted = parseRows(body).map((row, index) => ({ ...row, id: row.id || `eeeeeeee-0000-4000-8000-${String(mock.stories.length + index + 1).padStart(12, '0')}` }));
          if (table === 'stories') mock.stories.push(...inserted);
          if (table === 'story_bookshelves') rows.push(...inserted);
          const representation = request.headers()['prefer']?.includes('return=representation');
          await reply(representation ? 201 : 201, representation ? inserted : null);
          return;
        }
        rows = requestRows(rows, url);
        if (request.method() === 'PATCH') {
          const updates = parseRecord(body);
          for (const row of rows) Object.assign(row, updates);
          await reply(200, request.headers()['prefer']?.includes('return=representation') ? rows : null);
          return;
        }
        if (request.method() === 'DELETE') {
          if (table === 'stories') mock.stories = mock.stories.filter((story) => !rows.includes(story));
          await reply(204);
          return;
        }
        const objectAccept = request.headers().accept?.includes('vnd.pgrst.object');
        await reply(200, objectAccept ? rows[0] ?? null : rows);
        return;
      }

      if (url.pathname === '/functions/v1/reader-invitations') {
        const call = parseRecord(body);
        mock.calls.push(call);
        const action = call.action;
        const fail = async (status: number, error: string, code?: string) => reply(status, { error, ...(code ? { code } : {}) });

        if (action === 'list') {
          await (mock.scenario === 'listError'
            ? fail(403, 'Readers unavailable')
            : reply(200, { readers: mock.scenario === 'empty' ? [] : mock.readers }));
          return;
        }
        if (action === 'send') {
          const email = typeof call.email === 'string' ? call.email : '';
          if (!/^[a-z0-9._-]+\.qa@example\.com$/i.test(email)) {
            await fail(400, 'Synthetic QA addresses only.');
            return;
          }
          if (mock.scenario === 'sendDup') {
            await fail(409, 'An invitation is already waiting for this email. Resend it, or cancel it to send a corrected one.');
            return;
          }
          if (mock.scenario === 'activeDup') {
            await fail(409, 'This email already has Reader access to one of the selected Bookshelves.');
            return;
          }
          if (mock.scenario === 'selfInvite') {
            await fail(409, 'You already have Parent access to your own account');
            return;
          }
          const token = `qa-${String(mock.calls.length).padStart(4, '0')}-synthetic-invitation-token`;
          mock.readers.push({ id: `inv-new-${mock.calls.length}`, email, display_name: call.displayName, status: 'pending', bookshelf_ids: call.bookshelfIds, expires_at: expiry(7) });
          mock.emailPayloads.push({
            to: email,
            subject: 'You’re invited to read a Story',
            text: 'This invitation expires in seven days.',
            invitationUrl: `http://127.0.0.1:${hostedOnPort}/auth/callback#token=${token}`,
          });
          await reply(200, { ok: true });
          return;
        }
        if (action === 'resend') {
          if (mock.scenario === 'legacy409') {
            await fail(409, "This invitation can't be resent. Cancel it and send a new invitation.");
            return;
          }
          if (mock.scenario === 'actionFail') {
            await fail(502, "Couldn't resend the email. The earlier invite link still works.");
            return;
          }
          if (call.invitationId === 'inv-p1') mock.oldTokenInvalidated = true;
          await reply(200, { ok: true, expiresAt: expiry(7), token: `qa-resend-${mock.calls.length}-synthetic-token` });
          return;
        }
        if (action === 'cancel') {
          if (mock.scenario === 'actionFail') {
            await fail(500, 'Cancel failed (QA mock)');
            return;
          }
          mock.readers = mock.readers.filter((reader) => reader.id !== call.invitationId);
          await reply(200, { ok: true });
          return;
        }
        if (action === 'remove') {
          if (mock.scenario === 'actionFail') {
            await fail(500, 'Remove failed (QA mock)');
            return;
          }
          mock.readers = mock.readers.map((reader) => reader.reader_id === call.readerId ? { ...reader, status: 'removed' } : reader);
          await reply(200, { ok: true });
          return;
        }
        if (action === 'accept' || action === 'decline') {
          const token = typeof call.token === 'string' ? call.token : '';
          if (token === EXPIRED_TOKEN || (token === VALID_TOKEN && mock.oldTokenInvalidated) || (token !== VALID_TOKEN && token !== 'b'.repeat(64))) {
            await fail(403, 'This invitation expired or is no longer available.', 'INVITATION_UNAVAILABLE');
            return;
          }
          if (mock.scenario === 'wrongEmail' || me.email !== users.reader.email) {
            await fail(403, 'Sign in with the invited email address.', 'EMAIL_MISMATCH');
            return;
          }
          if (action === 'decline' || mock.scenario === 'acceptNoShelf') {
            await reply(200, { ok: true });
            return;
          }
          await reply(200, { ok: true, bookshelfId: SHELF_ID, childName: mock.scenario === 'acceptLong' ? 'X'.repeat(61) : 'Test Child A' });
          return;
        }
        await fail(400, 'Invitation action unavailable');
        return;
      }

      if (url.pathname === '/mock/story-media/qa-synthetic.webm') {
        await reply(404, { message: 'Synthetic media unavailable' });
        return;
      }
      await reply(404, { message: 'No synthetic QA route' });
    });
    await use(mock);
  }, { auto: true }],
  loginAs: async ({ mock }, use) => {
    await use(async (role) => {
      mock.role = role;
    });
  },
  prepareInvitation: async ({ page }, use) => {
    await use(async (token) => {
      await page.goto(`http://127.0.0.1:${hostedOnPort}/`);
      await page.evaluate((pendingToken) => {
        localStorage.setItem('family-story.pending-invitation', JSON.stringify({ token: pendingToken, expiresAt: Date.now() + 30 * 60 * 1000 }));
      }, token);
    });
  },
  gotoApp: async ({ page }, use) => {
    await use(async (path, variant = 'hosted-on') => {
      const ports: Record<BuildVariant, number> = { local: localPort, 'hosted-on': hostedOnPort, 'hosted-off': hostedOffPort };
      await page.goto(`http://127.0.0.1:${ports[variant]}${path}`);
    });
  },
  checkA11y: async ({ page }, use) => {
    await use(async () => checkA11y(page));
  },
  tokenLeakGuard: async ({ page, mock }, use) => {
    await use(async (token) => {
      expect(page.url()).not.toContain(token);
      const historyEntries = await page.evaluate(() => (window as unknown as { qaHistoryEntries: string[] }).qaHistoryEntries || []);
      expect(historyEntries.join('\n')).not.toContain(token);
      for (const request of mock.requests) {
        expect(request.url).not.toContain(token);
        expect(request.referer).not.toContain(token);
        if (!new URL(request.url).pathname.startsWith('/functions/v1/reader-invitations')) {
          expect(request.body).not.toContain(token);
        }
      }
    });
  },
});

export type { Page };
