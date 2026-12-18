import { test as base, expect, type Page, type Route } from '@playwright/test';
import { checkA11y, type A11yOptions } from './helpers/a11y';
import { hostedOffBaseURL, hostedOffPort, hostedOnBaseURL, hostedOnPort, localBaseURL, localPort, mockBaseURL, mockPort } from './ports';

export { expect };

export const SHELF_ID = 'cccccccc-0000-4000-8000-000000000011';
export const VALID_TOKEN = 'a'.repeat(64);
export const EXPIRED_TOKEN = 'e'.repeat(64);

const MOCK_NOW = Date.parse('2026-11-01T12:00:00.000Z');
const parentId = 'aaaaaaaa-0000-4000-8000-000000000001';
const readerId = 'bbbbbbbb-0000-4000-8000-000000000002';
export const READER_ROW_IDS = {
  active: `reader:${readerId}`,
  pending: 'inv-p1',
  pending2: 'inv-p2',
  expired: 'inv-x1',
  declined: 'inv-d1',
  removed: 'reader:r4',
} as const;
const users = {
  parent: { id: parentId, email: 'parent.qa@example.com', name: 'Parent Synthetic' },
  reader: { id: readerId, email: 'reader.qa@example.com', name: 'Reader Synthetic' },
  wrong: { id: 'bbbbbbbb-0000-4000-8000-0000000000ff', email: 'other.qa@example.com', name: 'Other Synthetic' },
};

export type MockRole = keyof typeof users;
export type BuildVariant = 'local' | 'hosted-on' | 'hosted-off';
type MockRow = Record<string, unknown>;
type MockDeletedStory = {
  story_id: string;
  title: string;
  requested_at: string;
  restore_until: string;
  story: MockRow;
};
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
  | 'actionFail'
  | 'signOutFail';

type RequestRecord = { url: string; method: string; body: string; referer: string; headers: Record<string, string> };
type EmailPayload = { to: string; subject: string; text: string; invitationUrl: string };
type InvitationAssignment = { invitationId?: string; email: string; bookshelfIds: string[] };

function encoded(value: object): string {
  return btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function makeSession(role: MockRole, emailConfirmed = true) {
  const me = users[role];
  // Wall-clock expiry — not MOCK_NOW. MOCK_NOW is only for invitation fixture dates;
  // tying JWT exp to it made hosted loginAs hang in a refresh loop once that day passed
  // (Supabase keeps refreshing; the mock re-issues the same expired session).
  const expiresIn = 7 * 86_400;
  const expiresAt = Math.floor(Date.now() / 1000) + expiresIn;
  const user = {
    id: me.id,
    email: me.email,
    aud: 'authenticated',
    role: 'authenticated',
    email_confirmed_at: emailConfirmed ? '2026-01-01T00:00:00Z' : null,
    user_metadata: { display_name: me.name },
    app_metadata: {},
  };
  return {
    access_token: `${encoded({ alg: 'HS256', typ: 'JWT' })}.${encoded({ sub: me.id, email: me.email, exp: expiresAt, role: 'authenticated', aud: 'authenticated' })}.qa-fake-signature`,
    token_type: 'bearer',
    expires_in: expiresIn,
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
    { id: READER_ROW_IDS.active, reader_id: readerId, email: users.reader.email, display_name: 'Reader Synthetic', status: 'active', bookshelf_ids: [SHELF_ID], story_count: 3 },
    { id: READER_ROW_IDS.pending, email: 'pending.qa@example.com', display_name: 'Pending Synthetic', status: 'pending', bookshelf_ids: [SHELF_ID], expires_at: expiry(5) },
    { id: READER_ROW_IDS.pending2, email: 'second.qa@example.com', display_name: 'Second Synthetic', status: 'pending', bookshelf_ids: [SHELF_ID], expires_at: expiry(7) },
    { id: READER_ROW_IDS.expired, email: 'expired.qa@example.com', display_name: 'Expired Synthetic', status: 'expired', bookshelf_ids: [SHELF_ID], expires_at: expiry(-1) },
    { id: READER_ROW_IDS.declined, email: 'declined.qa@example.com', display_name: 'Declined Synthetic', status: 'declined', bookshelf_ids: [SHELF_ID] },
    { id: READER_ROW_IDS.removed, reader_id: 'bbbbbbbb-0000-4000-8000-000000000004', email: 'removed.qa@example.com', display_name: 'Removed Synthetic', status: 'removed', bookshelf_ids: [SHELF_ID] },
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
  emailConfirmed = true;
  resendTokens: string[] = [];
  readonly validInvitationTokens = new Set([VALID_TOKEN, 'b'.repeat(64)]);
  readonly invitationAssignments = new Map<string, InvitationAssignment>([
    [VALID_TOKEN, { invitationId: 'inv-p1', email: users.reader.email, bookshelfIds: [SHELF_ID] }],
    ['b'.repeat(64), { invitationId: 'inv-p1', email: users.reader.email, bookshelfIds: [SHELF_ID] }],
  ]);
  shelves = makeShelves();
  stories: MockRow[] = [];
  deletedStories: MockDeletedStory[] = [];
  deletedListFailureCount = 0;
  shelfStoryFailureCount = 0;
  storyDeleteDelayMs = 0;
  readers = makeReaders();
  childPhotoUploads: string[] = [];
}

type Fixtures = {
  mock: MockBackend;
  loginAs: (role: MockRole) => Promise<void>;
  prepareInvitation: (token: string) => Promise<void>;
  gotoApp: (path: string, variant?: BuildVariant) => Promise<void>;
  failLocalStoryNoteSave: (note: string) => Promise<void>;
  checkA11y: (options?: A11yOptions) => Promise<void>;
  tokenLeakGuard: (token: string) => Promise<void>;
};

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
      const headers = request.headers();
      mock.requests.push({ url: request.url(), method: request.method(), body, referer: headers.referer || '', headers });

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
          await reply(200, makeSession(mock.role, mock.emailConfirmed).user);
        return;
      }
      if (url.pathname === '/auth/v1/token') {
        await reply(mock.scenario === 'exchangeFail' ? 400 : 200, mock.scenario === 'exchangeFail'
          ? { error: 'invalid_grant', error_description: 'QA mock exchange failure' }
          : makeSession(mock.role, mock.emailConfirmed));
        return;
      }
      if (url.pathname === '/auth/v1/verify') {
        await reply(mock.scenario === 'exchangeFail' ? 400 : 200, mock.scenario === 'exchangeFail'
          ? { error: 'invalid_grant', error_description: 'QA mock verification failure' }
          : makeSession(mock.role, mock.emailConfirmed));
        return;
      }
      if (url.pathname === '/auth/v1/otp') {
        await reply(200, { user: null, session: null });
        return;
      }
      if (url.pathname === '/auth/v1/logout') {
        await reply(mock.scenario === 'signOutFail' ? 500 : 204, mock.scenario === 'signOutFail' ? { message: 'QA mock sign-out failure' } : undefined);
        return;
      }
      if (url.pathname.startsWith('/auth/v1/')) {
        await reply(200, {});
        return;
      }

      if (url.pathname.startsWith('/storage/v1/')) {
        if (url.pathname.startsWith('/storage/v1/object/child-photos/') && request.method() === 'POST') {
          mock.childPhotoUploads.push(decodeURIComponent(url.pathname.slice('/storage/v1/object/child-photos/'.length)));
          await reply(200, { Key: url.pathname });
          return;
        }
        if (url.pathname.startsWith('/storage/v1/object/sign/child-photos/') && request.method() === 'POST') {
          await reply(200, { signedURL: `${mockBaseURL}/mock/child-photo.jpg` });
          return;
        }
        if (url.pathname === '/storage/v1/object/sign/story-media' && request.method() === 'POST') {
          const paths = parseRecord(body).paths;
          const requestedPaths = Array.isArray(paths) ? paths : [];
          await reply(200, requestedPaths.map((item) => ({ error: null, path: item, signedURL: `${mockBaseURL}/mock/story-media/qa-synthetic.webm` })));
          return;
        }
        await reply(404, { message: 'Synthetic media unavailable' });
        return;
      }

      if (url.pathname === '/functions/v1/story-cleanup' && request.method() === 'POST') {
        const call = parseRecord(body);
        if (call.action !== 'delete' || typeof call.storyId !== 'string') {
          await reply(400, { error: 'Synthetic deletion action unavailable' });
          return;
        }
        const story = mock.stories.find((item) => item.id === call.storyId);
        if (!story) {
          await reply(404, { error: 'Story unavailable' });
          return;
        }
        if (mock.storyDeleteDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, mock.storyDeleteDelayMs));
        const requestedAt = new Date().toISOString();
        const restoreUntil = new Date(Date.now() + 30 * 86_400_000).toISOString();
        mock.stories = mock.stories.filter((item) => item !== story);
        mock.deletedStories.push({
          story_id: String(story.id),
          title: typeof story.title === 'string' && story.title.trim() ? story.title.trim() : 'Untitled Story',
          requested_at: requestedAt,
          restore_until: restoreUntil,
          story,
        });
        await reply(200, { status: 'scheduled', purgeAfter: restoreUntil });
        return;
      }

      if (url.pathname.startsWith('/rest/v1/')) {
        if (url.pathname === '/rest/v1/rpc/update_child_bookshelf' && request.method() === 'POST') {
          const input = parseRecord(body);
          const shelf = mock.shelves.find((item) => item.id === input.target_bookshelf_id);
          if (!shelf || mock.role !== 'parent') {
            await reply(403, { message: 'Child unavailable' });
            return;
          }
          const child: MockRow = shelf.child && typeof shelf.child === 'object' && !Array.isArray(shelf.child)
            ? shelf.child as MockRow
            : {};
          shelf.child_name = 'Server Renamed Child';
          child.name = 'Server Renamed Child';
          child.avatar_key = input.target_avatar_key ?? null;
          shelf.child = child;
          await reply(200, [{
            bookshelf_id: shelf.id,
            child_id: child.id,
            child_name: 'Server Renamed Child',
            avatar_key: child.avatar_key,
            photo_path: child.photo_path ?? null,
          }]);
          return;
        }
        if (url.pathname === '/rest/v1/rpc/set_child_profile_photo' && request.method() === 'POST') {
          const input = parseRecord(body);
          const shelf = mock.shelves.find((item) => item.id === input.target_bookshelf_id);
          const child: MockRow | undefined = shelf?.child && typeof shelf.child === 'object' && !Array.isArray(shelf.child)
            ? shelf.child as MockRow
            : undefined;
          if (!shelf || !child || mock.role !== 'parent') {
            await reply(403, { message: 'Child unavailable' });
            return;
          }
          const previous = child.photo_path ?? null;
          child.photo_path = input.target_photo_path;
          await reply(200, [{ photo_path: child.photo_path, previous_photo_path: previous }]);
          return;
        }
        if (url.pathname === '/rest/v1/rpc/create_child_bookshelf' && request.method() === 'POST') {
          // Keep the persisted mock name independent of the request so UI assertions cannot pass by echoing it.
          const childName = 'Server Created Child';
          const input = parseRecord(body);
          const avatarKey = typeof input.target_avatar_key === 'string' ? input.target_avatar_key : 'initials';
          const shelfIndex = mock.shelves.length + 1;
          const shelfId = `cccccccc-0000-4000-8000-${String(shelfIndex).padStart(12, '0')}`;
          const childId = `dddddddd-0000-4000-8000-${String(shelfIndex).padStart(12, '0')}`;
          mock.shelves.push({
            id: shelfId,
            child_name: childName,
            owner_id: parentId,
            child: { id: childId, name: childName, avatar_key: avatarKey },
          });
          await reply(200, [{ bookshelf_id: shelfId, child_id: childId }]);
          return;
        }
        if (url.pathname === '/rest/v1/rpc/list_my_story_deletions' && request.method() === 'POST') {
          if (mock.deletedListFailureCount > 0) {
            mock.deletedListFailureCount -= 1;
            await reply(500, { message: 'Synthetic Recently Deleted list failure' });
          } else {
            await reply(200, mock.deletedStories.map(({ story_id, title, requested_at, restore_until }) => ({
              story_id, title, requested_at, restore_until,
            })));
          }
          return;
        }
        if (url.pathname === '/rest/v1/rpc/restore_story_deletion' && request.method() === 'POST') {
          const storyId = parseRecord(body).target_story_id;
          const index = mock.deletedStories.findIndex((item) => item.story_id === storyId);
          if (index < 0) {
            await reply(403, { code: '42501', message: 'Story unavailable' });
            return;
          }
          const [deleted] = mock.deletedStories.splice(index, 1);
          mock.stories.push(deleted.story);
          await reply(200, {});
          return;
        }
        const table = url.pathname.slice('/rest/v1/'.length);
        if (table === 'story_bookshelves' && url.searchParams.has('bookshelf_id') && mock.shelfStoryFailureCount > 0) {
          mock.shelfStoryFailureCount -= 1;
          await reply(403, { code: '42501', message: 'permission denied' });
          return;
        }
        const hostedShelves = mock.role === 'parent' ? mock.shelves : mock.shelves.filter((shelf) =>
          mock.readers.some((reader) => reader.status === 'active' && reader.reader_id === me.id &&
            Array.isArray(reader.bookshelf_ids) && reader.bookshelf_ids.includes(String(shelf.id))));
        const visibleStories = mock.role === 'parent'
          ? mock.stories
          : mock.stories.filter((story) => story.created_by === me.id);
        let rows: MockRow[] = [];
        if (table === 'bookshelves') rows = hostedShelves;
        if (table === 'bookshelf_members') {
          rows = hostedShelves.flatMap((shelf) => {
            if (mock.role === 'parent') return [
              { bookshelf_id: shelf.id, user_id: me.id, role: 'parent', status: 'active' },
              ...mock.readers
                .filter((reader) => reader.status === 'active' && typeof reader.reader_id === 'string' && Array.isArray(reader.bookshelf_ids) && reader.bookshelf_ids.includes(String(shelf.id)))
                .map((reader) => ({ bookshelf_id: shelf.id, user_id: reader.reader_id, role: 'reader', status: 'active' })),
            ];
            const activeReader = mock.readers.some((reader) => reader.status === 'active' && reader.reader_id === me.id &&
              Array.isArray(reader.bookshelf_ids) && reader.bookshelf_ids.includes(shelf.id));
            return activeReader ? [{ bookshelf_id: shelf.id, user_id: me.id, role: 'reader', status: 'active' }] : [];
          });
        }
        if (table === 'profiles') rows = [{ user_id: me.id, display_name: me.name, avatar_key: 'flower' }];
        if (table === 'stories') rows = visibleStories;
        if (table === 'story_bookshelves') {
          rows = visibleStories.map((story) => ({ story_id: story.id, bookshelf_id: story.bookshelf_id || SHELF_ID, stories: story }));
        }
        if (request.method() === 'POST') {
          const inserted: MockRow[] = parseRows(body).map((row, index) => ({ ...row, id: row.id || `eeeeeeee-0000-4000-8000-${String(mock.stories.length + index + 1).padStart(12, '0')}` }));
          if (table === 'stories') mock.stories.push(...inserted);
          if (table === 'story_bookshelves') rows.push(...inserted);
          if (table === 'bookshelves') {
            mock.shelves.push(...inserted.map((row, index) => {
              const childName = typeof row.child_name === 'string' ? row.child_name : `Test Child ${String.fromCharCode(68 + index)}`;
              return {
                ...row,
                child_name: childName,
                child: { id: `dddddddd-0000-4000-8000-${String(mock.shelves.length + index + 1).padStart(12, '0')}`, name: childName, avatar_key: row.avatar_key ?? 'initials' },
              };
            }));
          }
          const representation = request.headers()['prefer']?.includes('return=representation');
          await reply(representation ? 201 : 201, representation ? inserted : null);
          return;
        }
        rows = requestRows(rows, url);
        if (request.method() === 'PATCH') {
          const updates = parseRecord(body);
          const updateTargets = table === 'stories'
            ? mock.stories.filter((story) => rows.some((row) => row.id === story.id))
            : rows;
          for (const row of updateTargets) {
            Object.assign(row, updates);
            const nestedStory = row.stories;
            if (nestedStory && typeof nestedStory === 'object' && !Array.isArray(nestedStory)) Object.assign(nestedStory, updates);
          }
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

        if (action === 'create_link') {
          const bookshelfId = typeof call.bookshelfId === 'string' ? call.bookshelfId : '';
          const token = `c${'a'.repeat(63)}`;
          mock.readers.push({
            id: `inv-link-${mock.calls.length}`,
            email: '',
            display_name: 'Invite link',
            status: 'pending',
            bookshelf_ids: [bookshelfId],
            expires_at: expiry(7),
          });
          await reply(200, {
            ok: true,
            invitationId: `inv-link-${mock.calls.length}`,
            inviteUrl: `${hostedOnBaseURL}/auth/callback#token=${token}`,
            expiresAt: expiry(7),
          });
          return;
        }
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
            await fail(409, 'You can’t invite yourself. Enter the email of the person you’d like to invite.');
            return;
          }
          const token = `qa-${String(mock.calls.length).padStart(4, '0')}-synthetic-invitation-token`;
          const bookshelfIds = Array.isArray(call.bookshelfIds) ? call.bookshelfIds.filter((id): id is string => typeof id === 'string') : [];
          const existing = mock.readers.find((reader) => reader.email === email && reader.status === 'removed');
          const invitationId = typeof existing?.id === 'string' ? existing.id : `inv-new-${mock.calls.length}`;
          const pendingRow = {
            ...(existing ?? {}),
            id: invitationId,
            email,
            display_name: call.displayName ?? existing?.display_name,
            status: 'pending',
            bookshelf_ids: bookshelfIds,
            expires_at: expiry(7),
          };
          if (existing) mock.readers = mock.readers.map((reader) => reader === existing ? pendingRow : reader);
          else mock.readers.push(pendingRow);
          mock.validInvitationTokens.add(token);
          mock.invitationAssignments.set(token, {
            invitationId,
            email,
            bookshelfIds,
          });
          mock.emailPayloads.push({
            to: email,
            subject: 'You’re invited to read a Story',
            text: 'This invitation expires in seven days.',
            invitationUrl: `${hostedOnBaseURL}/auth/callback#token=${token}`,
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
          const token = `qa-resend-${mock.calls.length}-synthetic-token`;
          mock.resendTokens.push(token);
          mock.validInvitationTokens.add(token);
          const invitation = mock.readers.find((reader) => reader.id === call.invitationId);
          mock.invitationAssignments.set(token, {
            invitationId: typeof call.invitationId === 'string' ? call.invitationId : undefined,
            email: typeof invitation?.email === 'string' ? invitation.email : users.reader.email,
            bookshelfIds: Array.isArray(invitation?.bookshelf_ids) ? invitation.bookshelf_ids.filter((id): id is string => typeof id === 'string') : [SHELF_ID],
          });
          await reply(200, { ok: true, expiresAt: expiry(7), token });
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
          if (token === EXPIRED_TOKEN || (token === VALID_TOKEN && mock.oldTokenInvalidated) || !mock.validInvitationTokens.has(token)) {
            await fail(403, 'This invitation expired or is no longer available.', 'INVITATION_UNAVAILABLE');
            return;
          }
          if (mock.scenario === 'wrongEmail' || !mock.emailConfirmed || me.email !== (mock.invitationAssignments.get(token)?.email ?? users.reader.email)) {
            await fail(403, 'Sign in with the invited email address.', 'EMAIL_MISMATCH');
            return;
          }
          const assignment = mock.invitationAssignments.get(token);
          if (action === 'decline') {
            if (assignment?.invitationId) {
              mock.readers = mock.readers.map((reader) => reader.id === assignment.invitationId ? { ...reader, status: 'declined' } : reader);
            }
            await reply(200, { ok: true });
            return;
          }
          if (assignment?.invitationId) {
            mock.readers = mock.readers.map((reader) => reader.id === assignment.invitationId
              ? { ...reader, id: `reader:${me.id}`, reader_id: me.id, status: 'active' }
              : reader);
          }
          const acceptedShelfId = mock.scenario === 'acceptNoShelf' ? undefined : assignment?.bookshelfIds[0] ?? SHELF_ID;
          const acceptedShelf = acceptedShelfId ? mock.shelves.find((shelf) => shelf.id === acceptedShelfId) : undefined;
          await reply(200, {
            ok: true,
            ...(acceptedShelfId ? { bookshelfId: acceptedShelfId } : {}),
            childName: mock.scenario === 'acceptLong' ? 'X'.repeat(61) : acceptedShelf?.child_name,
          });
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
  loginAs: async ({ mock, page }, use) => {
    await use(async (role) => {
      mock.role = role;
      await page.goto(`${hostedOnBaseURL}/`);
      await page.evaluate((session) => {
        localStorage.setItem('sb-127-auth-token', JSON.stringify(session));
      }, makeSession(role, mock.emailConfirmed));
    });
  },
  prepareInvitation: async ({ page }, use) => {
    await use(async (token) => {
      await page.goto(`${hostedOnBaseURL}/`);
      await page.evaluate((pendingToken) => {
        localStorage.setItem('family-story.pending-invitation', JSON.stringify({ token: pendingToken, expiresAt: Date.now() + 30 * 60 * 1000 }));
      }, token);
    });
  },
  gotoApp: async ({ page }, use) => {
    await use(async (path, variant = 'hosted-on') => {
      const baseURLs: Record<BuildVariant, string> = {
        local: localBaseURL,
        'hosted-on': hostedOnBaseURL,
        'hosted-off': hostedOffBaseURL,
      };
      await page.goto(`${baseURLs[variant]}${path}`);
    });
  },
  failLocalStoryNoteSave: async ({ page }, use) => {
    await use(async (note) => {
      await page.evaluate((noteToFail) => {
        const storage = Storage.prototype;
        const originalSetItem = storage.setItem;
        storage.setItem = function (key, value) {
          let shouldFail = false;
          if (key === 'familystory.localStories.v1') {
            try {
              const manifest = JSON.parse(value) as { stories?: Array<{ note?: unknown }> };
              shouldFail = manifest.stories?.some((story) => story.note === noteToFail) ?? false;
            } catch { /* Leave unrelated or malformed storage writes alone. */ }
          }
          if (shouldFail) {
            storage.setItem = originalSetItem;
            throw new Error('Synthetic QA note save failure');
          }
          originalSetItem.call(this, key, value);
        };
      }, note);
    });
  },
  checkA11y: async ({ page }, use) => {
    await use(async (options) => checkA11y(page, options));
  },
  tokenLeakGuard: async ({ page, mock }, use) => {
    await use(async (token) => {
      expect(page.url()).not.toContain(token);
      const historyEntries = await page.evaluate(() => (window as unknown as { qaHistoryEntries: string[] }).qaHistoryEntries || []);
      expect(historyEntries.join('\n')).not.toContain(token);
      for (const request of mock.requests) {
        expect(request.url).not.toContain(token);
        expect(request.referer).not.toContain(token);
        for (const [name, value] of Object.entries(request.headers)) {
          expect(value, `Invitation token leaked in request header "${name}" for ${request.url}`).not.toContain(token);
        }
        if (!new URL(request.url).pathname.startsWith('/functions/v1/reader-invitations')) {
          expect(request.body).not.toContain(token);
        }
      }
    });
  },
});

export type { Page };
