import { test, expect, SHELF_ID } from './fixtures';
import { readersTestIds } from './helpers/readers-selectors';
import { apos } from './helpers/text';

const readersPath = `/bookshelf/${SHELF_ID}/readers`;
const invitePath = `${readersPath}/invite`;

async function openInvite(loginAs: (role: 'parent' | 'reader' | 'wrong') => Promise<void>, gotoApp: (path: string, variant?: 'local' | 'hosted-on' | 'hosted-off') => Promise<void>, page: import('@playwright/test').Page) {
  await loginAs('parent');
  await gotoApp(readersPath);
  await page.getByTestId(readersTestIds.invite).click();
  await expect(page.getByTestId(readersTestIds.readerEmail)).toBeVisible();
}

test('DB-06: active duplicate invitation shows the current server response', { tag: ['@DB-06', '@INV-03'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.scenario = 'activeDup';
  await openInvite(loginAs, gotoApp, page);
  await page.getByTestId(readersTestIds.readerEmail).fill('friend.qa@example.com');
  await page.getByTestId(readersTestIds.sendReaderInvitation).click();

  await expect(page.getByText('This email already has Reader access to one of the selected Bookshelves.')).toBeVisible();
  test.info().annotations.push({ type: 'doc-conflict', description: 'The current active-duplicate response is shown verbatim; the PRD describes the existing person by name.' });
});

test('INV-04: pending duplicate invitation offers resend or cancel', { tag: ['@INV-04'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.scenario = 'sendDup';
  await openInvite(loginAs, gotoApp, page);
  await page.getByTestId(readersTestIds.readerEmail).fill('friend.qa@example.com');
  await page.getByTestId(readersTestIds.sendReaderInvitation).click();

  await expect(page.getByText('An invitation is already waiting for this email. Resend it, or cancel it to send a corrected one.')).toBeVisible();
});

test('DB-07: legacy invitation cannot be resent', { tag: ['@DB-07', '@INV-07'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.scenario = 'legacy409';
  mock.readers = [{ id: 'legacy-pending', email: 'legacy.qa@example.com', display_name: 'Legacy Synthetic', status: 'pending', bookshelf_ids: [SHELF_ID] }];
  await loginAs('parent');
  await gotoApp(readersPath);
  await page.getByRole('button', { name: 'Resend invitation' }).click();

  await expect(page.getByText(apos("This invitation can't be resent. Cancel it and send a new invitation."))).toBeVisible();
  expect(mock.calls.some((call) => call.action === 'resend' && call.invitationId === 'legacy-pending')).toBe(true);
});

test('DB-14: invitee receives only the selected Bookshelves', { tag: ['@DB-14'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.readers = [];
  await openInvite(loginAs, gotoApp, page);
  const shelves = page.getByRole('checkbox');
  await expect(shelves).toHaveCount(3);
  await expect(shelves.nth(0)).toHaveAttribute('aria-checked', 'true');
  await shelves.nth(1).click();
  await expect(shelves.nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(shelves.nth(2)).toHaveAttribute('aria-checked', 'false');
  await page.getByTestId(readersTestIds.readerName).fill('Friend Synthetic');
  await page.getByTestId(readersTestIds.readerEmail).fill('reader.qa@example.com');
  await page.getByTestId(readersTestIds.sendReaderInvitation).click();

  await expect(page.getByRole('heading', { name: 'Invitation sent' })).toBeVisible();
  const sendCall = mock.calls.find((call) => call.action === 'send');
  expect(sendCall?.bookshelfIds).toEqual([SHELF_ID, 'cccccccc-0000-4000-8000-000000000012']);

  const invitationUrl = mock.emailPayloads.at(-1)?.invitationUrl;
  expect(invitationUrl).toBeDefined();
  const invitationToken = new URL(invitationUrl!).hash.slice('#token='.length);
  await loginAs('reader');
  await gotoApp(`/auth/callback#token=${invitationToken}`);
  await page.getByTestId('callback-accept').click();
  await expect(page.getByTestId('callback-ready-title')).toBeVisible();
  await page.getByTestId('callback-open-bookshelf').click();
  await expect(page.getByRole('heading', { name: apos("Test Child A's Bookshelf") })).toBeVisible();

  await gotoApp('/');
  await expect(page.getByRole('heading', { name: 'Your Library' })).toBeVisible();
  await expect(page.getByText(apos("Test Child A's Bookshelf", { exact: true }))).toBeVisible();
  await expect(page.getByText(apos("Test Child B's Bookshelf", { exact: true }))).toBeVisible();
  await expect(page.getByText(apos("Test Child C's Bookshelf", { exact: true }))).toHaveCount(0);
});

test('DB-16: Parent can cancel a pending invitation inline', { tag: ['@DB-16', '@INV-05'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.readers = [{ id: 'inv-cancel', email: 'pending.qa@example.com', display_name: 'Pending Synthetic', status: 'pending', bookshelf_ids: [SHELF_ID], expires_at: '2026-11-06T12:00:00.000Z' }];
  await loginAs('parent');
  await gotoApp(readersPath);

  await page.getByRole('button', { name: 'Cancel invitation' }).click();
  await expect(page.getByText(apos('Cancel the invitation for Pending Synthetic? They won’t be able to use this link.'))).toBeVisible();
  await page.getByTestId(readersTestIds.pendingKeep).click();
  await expect(page.getByText(apos('Cancel the invitation for Pending Synthetic? They won’t be able to use this link.'))).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel invitation' }).click();
  await page.getByTestId(readersTestIds.pendingConfirmCancel).click();

  await expect(page.getByText('No pending invitations.')).toBeVisible();
  expect(mock.calls.some((call) => call.action === 'cancel' && call.invitationId === 'inv-cancel')).toBe(true);
  expect(mock.emailPayloads).toHaveLength(0);
});

test('DB-17: resending issues a replacement invitation token', { tag: ['@DB-17', '@INV-06'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.readers = [{ id: 'inv-p1', email: 'reader.qa@example.com', display_name: 'Reader Synthetic', status: 'pending', bookshelf_ids: [SHELF_ID], expires_at: '2026-11-06T12:00:00.000Z' }];
  await loginAs('parent');
  await gotoApp(readersPath);
  await page.getByRole('button', { name: 'Resend invitation' }).click();

  await expect(page.getByText('Invitation sent again.')).toBeVisible();
  expect(mock.resendTokens).toHaveLength(1);
  expect(mock.resendTokens[0]).toMatch(/^qa-resend-\d+-synthetic-token$/);
  expect(mock.resendTokens[0]).not.toBe('a'.repeat(64));
});

test('DB-18: expired, declined, and removed rows prefill a new invitation', { tag: ['@DB-18', '@INV-08'] }, async ({ loginAs, gotoApp, page, mock }) => {
  await loginAs('parent');
  const cases: Array<{ id: string; reader_id?: string; email: string; name: string; status: string; action: string }> = [
    { id: 'expired-row', email: 'expired.qa@example.com', name: 'Expired Synthetic', status: 'expired', action: 'Send a new invitation' },
    { id: 'declined-row', email: 'declined.qa@example.com', name: 'Declined Synthetic', status: 'declined', action: 'Send a new invitation' },
    { id: 'removed-row', reader_id: 'bbbbbbbb-0000-4000-8000-000000000002', email: 'reader.qa@example.com', name: 'Reader Synthetic', status: 'removed', action: 'Invite again' },
  ];

  await gotoApp(readersPath);
  for (let index = 0; index < cases.length; index += 1) {
    const row = cases[index];
    mock.readers = [{ id: row.id, ...(row.reader_id ? { reader_id: row.reader_id } : {}), email: row.email, display_name: row.name, status: row.status, bookshelf_ids: [SHELF_ID] }];
    if (index > 0) await page.reload();
    await page.getByRole('button', { name: row.action }).click();
    await expect(page.getByTestId(readersTestIds.readerEmail)).toHaveValue(row.email);
    await expect(page.getByTestId(readersTestIds.readerName)).toHaveValue(row.name);
    await page.getByTestId(readersTestIds.inviteBack).click();
    await expect(page.getByRole('heading', { name: 'Readers' }).first()).toBeVisible();
  }
});

test('DB-19: Parent can keep or remove an active Reader', { tag: ['@DB-19', '@INV-16'] }, async ({ loginAs, gotoApp, page, mock }) => {
  await loginAs('parent');
  await gotoApp(readersPath);

  await page.getByRole('button', { name: 'Remove Reader' }).click();
  await expect(page.getByText('Remove Reader Synthetic? They will immediately lose access to this Bookshelf and their past Stories here.')).toBeVisible();
  await page.getByTestId(readersTestIds.activeKeep).click();
  await expect(page.getByText('Remove Reader Synthetic? They will immediately lose access to this Bookshelf and their past Stories here.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove Reader' }).click();
  await page.getByTestId(readersTestIds.activeConfirmRemove).click();

  await expect(page.getByText('Reader Synthetic', { exact: true }).locator('..')).toContainText('Removed');
  expect(mock.calls.some((call) => call.action === 'remove' && call.readerId === 'bbbbbbbb-0000-4000-8000-000000000002')).toBe(true);
  await loginAs('reader');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByText(apos('We couldn’t find this Bookshelf.', { exact: true, caseSensitive: true }))).toBeVisible();
  await expect(page.getByTestId('back-to-library')).toBeVisible();
  await expect(page.getByTestId('signed-out-bookshelf')).toHaveCount(0);
});

test('DB-20: re-inviting a removed Reader restores earlier Stories after acceptance', { tag: ['@DB-20'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.readers = [{ id: 'reader:bbbbbbbb-0000-4000-8000-000000000002', reader_id: 'bbbbbbbb-0000-4000-8000-000000000002', email: 'reader.qa@example.com', display_name: 'Reader Synthetic', status: 'active', bookshelf_ids: [SHELF_ID], story_count: 1 }];
  mock.stories = [{
    id: 'dddddddd-0000-4000-8000-000000000022',
    created_by: 'bbbbbbbb-0000-4000-8000-000000000002',
    story_type: 'book-reading',
    title: null,
    book_title: 'The Sample Book',
    author: 'Writer Synthetic',
    prompt: null,
    created_at: '2026-10-31T12:00:00.000Z',
    media_paths: null,
    bookshelf_id: SHELF_ID,
  }];
  await loginAs('parent');
  await gotoApp(readersPath);
  await page.getByRole('button', { name: 'Remove Reader' }).click();
  await page.getByTestId(readersTestIds.activeConfirmRemove).click();
  await expect(page.getByText('Removed', { exact: true })).toBeVisible();

  await loginAs('reader');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByText(apos('We couldn’t find this Bookshelf.', { exact: true, caseSensitive: true }))).toBeVisible();
  await expect(page.getByTestId('back-to-library')).toBeVisible();
  await expect(page.getByTestId('signed-out-bookshelf')).toHaveCount(0);
  await expect(page.getByText('The Sample Book')).toHaveCount(0);

  await loginAs('parent');
  await gotoApp(readersPath);
  await page.getByRole('button', { name: 'Invite again' }).click();
  await expect(page.getByTestId(readersTestIds.readerEmail)).toHaveValue('reader.qa@example.com');
  await page.getByTestId(readersTestIds.sendReaderInvitation).click();
  await expect(page.getByRole('heading', { name: 'Invitation sent' })).toBeVisible();
  const invitationUrl = mock.emailPayloads.at(-1)?.invitationUrl;
  expect(invitationUrl).toBeDefined();
  const token = new URL(invitationUrl!).hash.slice('#token='.length);

  await loginAs('reader');
  await gotoApp(`/auth/callback#token=${token}`);
  await page.getByTestId('callback-accept').click();
  await expect(page.getByTestId('callback-ready-title')).toHaveText(apos('You’re ready to read to Test Child A! ❤️', { exact: true, caseSensitive: true }));
  await page.getByTestId('callback-open-bookshelf').click();
  await expect(page.getByText('The Sample Book')).toBeVisible();
});

test('DB-21: Readers empty state and subline follow the current app copy', { tag: ['@DB-21', '@INV-12'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.scenario = 'empty';
  await loginAs('parent');
  await gotoApp(readersPath);

  await expect(page.getByText(apos('The people who can add Stories to Test Child A’s Bookshelf.'))).toBeVisible();
  await expect(page.getByText(apos('Who’s reading to Test Child A?'))).toBeVisible();
  await expect(page.getByText('Invite family and friends to add their own Stories.')).toBeVisible();
  await expect(page.getByText('No pending invitations.')).toBeVisible();
});

test('DB-23: invite screen shows its heading and form copy', { tag: ['@DB-23', '@INV-14'] }, async ({ loginAs, gotoApp, page }) => {
  await openInvite(loginAs, gotoApp, page);

  await expect(page.getByRole('heading', { name: 'Invite a loved one to read a Story to Test Child A' })).toBeVisible();
  await expect(page.getByText(apos('Add someone special to Test Child A’s Bookshelf.'))).toBeVisible();
  await expect(page.getByText('Name (optional)')).toBeVisible();
  await expect(page.getByLabel('Email address, required')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Which Bookshelves?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Select All' })).toBeVisible();
  await expect(page.getByTestId(readersTestIds.sendReaderInvitation)).toBeVisible();
});

test('INV-15: invite form exposes its fields and Select All action', { tag: ['@INV-15'] }, async ({ loginAs, gotoApp, page }) => {
  await openInvite(loginAs, gotoApp, page);
  await expect(page.getByTestId(readersTestIds.readerName)).toBeVisible();
  await expect(page.getByTestId(readersTestIds.readerEmail)).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(3);
  await page.getByRole('button', { name: 'Select All' }).click();
  for (const checkbox of await page.getByRole('checkbox').all()) {
    await expect(checkbox).toHaveAttribute('aria-checked', 'true');
  }
});

test('DB-24: current Bookshelf starts selected and none selected blocks sending', { tag: ['@DB-24'] }, async ({ loginAs, gotoApp, page, mock }) => {
  await openInvite(loginAs, gotoApp, page);
  const shelves = page.getByRole('checkbox');
  await expect(shelves.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(shelves.nth(1)).toHaveAttribute('aria-checked', 'false');
  await shelves.nth(0).click();
  await expect(shelves.nth(0)).toHaveAttribute('aria-checked', 'false');
  await page.getByTestId(readersTestIds.readerEmail).fill('friend.qa@example.com');
  await page.getByTestId(readersTestIds.sendReaderInvitation).click();

  await expect(page.getByTestId('reader-bookshelf-error')).toHaveText('Choose at least one Bookshelf.');
  expect(mock.calls.some((call) => call.action === 'send')).toBe(false);
});

test('DB-25: a new invitation shows its deterministic seven-day expiry', { tag: ['@DB-25', '@EXP-08'] }, async ({ loginAs, gotoApp, page, mock }) => {
  await page.clock.install({ time: new Date('2026-11-01T12:00:00.000Z') });
  mock.readers = [];
  await openInvite(loginAs, gotoApp, page);
  await page.getByTestId(readersTestIds.readerEmail).fill('friend.qa@example.com');
  await page.getByTestId(readersTestIds.sendReaderInvitation).click();
  await expect(page.getByRole('heading', { name: 'Invitation sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Readers' }).click();

  const expectedDate = await page.evaluate((date) => new Date(date).toLocaleDateString(), '2026-11-08T12:00:00.000Z');
  await expect(page.getByText(`Expires ${expectedDate}`).last()).toBeVisible();
  expect(mock.emailPayloads.at(-1)?.invitationUrl).toContain('#token=');
});

test('DB-31: self-invite error is shown from the synthetic server response', { tag: ['@DB-31'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.scenario = 'selfInvite';
  await openInvite(loginAs, gotoApp, page);
  await page.getByTestId(readersTestIds.readerEmail).fill('parent.qa@example.com');
  await page.getByTestId(readersTestIds.sendReaderInvitation).click();

  await expect(page.getByText('You already have Parent access to your own account')).toBeVisible();
  test.info().annotations.push({ type: 'doc-conflict', description: 'The self-invite response is server-only and its copy is currently undocumented (DRIFT-17).' });
});

test('DB-31 (final copy): self-invite explains how to correct the email', { tag: ['@DB-31'] }, async ({ loginAs, gotoApp, page, mock }) => {
  test.fixme(true, 'Needs server change: final self-invite copy is not returned by the server yet.');
  mock.scenario = 'selfInvite';
  await openInvite(loginAs, gotoApp, page);
  await page.getByTestId(readersTestIds.readerEmail).fill('parent.qa@example.com');
  await page.getByTestId(readersTestIds.sendReaderInvitation).click();
  await expect(page.getByText(apos("You can't invite yourself. Enter the email of the person you'd like to invite."))).toBeVisible();
});

test('DB-32: captured synthetic send payload has the expected subject, expiry copy, and callback link', {
  tag: ['@DB-32'],
  annotation: { type: 'web-limited', description: 'Checks the mock-captured email payload; no inbox or external mail delivery is used.' },
}, async ({ loginAs, gotoApp, page, mock }) => {
  await openInvite(loginAs, gotoApp, page);
  await page.getByTestId(readersTestIds.readerEmail).fill('friend.qa@example.com');
  await page.getByTestId(readersTestIds.sendReaderInvitation).click();
  await expect(page.getByRole('heading', { name: 'Invitation sent' })).toBeVisible();

  expect(mock.emailPayloads).toHaveLength(1);
  expect(mock.emailPayloads[0]).toMatchObject({
    to: 'friend.qa@example.com',
    text: 'This invitation expires in seven days.',
  });
  expect(mock.emailPayloads[0].subject).toMatch(apos('You’re invited to read a Story', { caseSensitive: true }));
  const invitationUrl = new URL(mock.emailPayloads[0].invitationUrl);
  expect(invitationUrl.hostname).toBe('127.0.0.1');
  expect(invitationUrl.pathname).toBe('/auth/callback');
  expect(invitationUrl.hash).toMatch(/^#token=qa-[\w-]+$/);
});

test('INV-20: Readers list errors hide empty states and support retry', { tag: ['@INV-20'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.scenario = 'listError';
  await loginAs('parent');
  await gotoApp(readersPath);
  await expect(page.getByText('Check your connection, then try again. No access was changed.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try Again' })).toBeEnabled();
  await expect(page.getByTestId(readersTestIds.invite)).toBeEnabled();
  await expect(page.getByText('No Readers yet')).toHaveCount(0);
  await expect(page.getByText(apos('Who’s reading to Test Child A?'))).toHaveCount(0);
  await expect(page.getByText('No pending invitations.')).toHaveCount(0);
  const listCallsBeforeRetry = mock.calls.filter((call) => call.action === 'list').length;

  mock.scenario = 'full';
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect(page.getByText('Reader Synthetic', { exact: true })).toBeVisible();
  expect(mock.calls.filter((call) => call.action === 'list')).toHaveLength(listCallsBeforeRetry + 1);
});
