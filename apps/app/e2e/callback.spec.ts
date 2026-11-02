import { test, expect, EXPIRED_TOKEN, SHELF_ID, VALID_TOKEN } from './fixtures';
import { apos } from './helpers/text';
import { hostedOnBaseURL } from './ports';

function invitationLink(): string {
  return '/auth/callback?token_hash=qa-synthetic-auth-hash&type=invite';
}

test('DB-01: hosted callback hides family details before acceptance', { tag: ['@DB-01', '@INV-01', '@layout'] }, async ({ loginAs, prepareInvitation, gotoApp, page }) => {
  await loginAs('reader');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp(invitationLink());

  await expect(page.getByTestId('callback-invited-title')).toHaveText(apos('You’ve been invited to be a Reader! ❤️', { exact: true, caseSensitive: true }));
  await expect(page.getByTestId('callback-accept')).toBeVisible();
  const renderedContent = await page.evaluate(() => [
    document.body.innerText,
    document.title,
    ...Array.from(document.querySelectorAll('*')).flatMap((element) =>
      ['aria-label', 'title', 'alt', 'content'].map((attribute) => element.getAttribute(attribute) || ''),
    ),
  ].join(' '));
  expect(renderedContent).not.toMatch(/Test Child [ABC]|Parent Synthetic|parent\.qa@example\.com/);
});

test('DB-05: expired invitation displays recovery instructions', { tag: ['@DB-05', '@INV-09'] }, async ({ loginAs, prepareInvitation, gotoApp, page }) => {
  await loginAs('reader');
  await prepareInvitation(EXPIRED_TOKEN);
  await gotoApp(invitationLink());
  await page.getByTestId('callback-accept').click();

  await expect(page.getByText('This invitation expired or is no longer available. Ask the Parent to send a new invitation.')).toBeVisible();
  await expect(page.getByTestId('callback-back-to-library')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go to Your Library' })).toBeVisible();
});

test('DB-08: invitation fragment is removed from the callback URL and history', { tag: ['@DB-08', '@INV-18'] }, async ({ gotoApp, page, tokenLeakGuard }) => {
  await gotoApp('/');
  await gotoApp(`/auth/callback#token=${VALID_TOKEN}`);
  await expect(page.getByText('Enter the email address that received this invitation.')).toBeVisible();
  await tokenLeakGuard(VALID_TOKEN);

  expect(page.url()).not.toContain(VALID_TOKEN);
  await page.goBack();
  expect(page.url()).not.toContain(VALID_TOKEN);
  await page.goForward();
  expect(page.url()).not.toContain(VALID_TOKEN);
});

test('DB-08: query token is ignored and stripped', { tag: ['@DB-08', '@INV-18'] }, async ({ gotoApp, page, mock }) => {
  await gotoApp(`/auth/callback?token=${VALID_TOKEN}`);

  await expect(page.getByTestId('callback-invited-title')).toHaveCount(0);
  expect(page.url()).not.toContain(VALID_TOKEN);
  expect(mock.calls.filter((call) => call.action === 'accept')).toHaveLength(0);
});

test('DB-02: accepted Reader opens the invited Bookshelf', { tag: ['@DB-02', '@DB-15', '@INV-02', '@layout'] }, async ({ loginAs, prepareInvitation, gotoApp, page }) => {
  await loginAs('reader');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp(invitationLink());

  await page.getByTestId('callback-accept').click();
  await expect(page.getByTestId('callback-ready-title')).toHaveText(apos('You’re ready to read to Test Child A! ❤️', { exact: true, caseSensitive: true }));
  await expect(page.getByTestId('callback-record-story')).toBeVisible();
  await page.getByTestId('callback-open-bookshelf').click();
  await expect(page.getByRole('heading', { name: apos("Test Child A's Bookshelf", { exact: true }) })).toBeVisible();
});

test('DB-03: an unconfirmed invited email cannot accept', { tag: ['@DB-03', '@INV-11'] }, async ({ loginAs, prepareInvitation, gotoApp, page, mock }) => {
  mock.emailConfirmed = false;
  await loginAs('reader');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp(invitationLink());

  await page.getByTestId('callback-accept').click();
  await expect(page.getByText('This invitation could not be accepted with the signed-in account. Use the invited email address and try again.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use the invited email' })).toBeVisible();
  await expect(page.getByTestId('callback-ready-title')).toHaveCount(0);
});

test('DB-04: invitee confirms before declining and receives no Bookshelf access', { tag: ['@DB-04', '@DB-26', '@INV-10'] }, async ({ loginAs, prepareInvitation, gotoApp, page, mock }) => {
  mock.readers = [{ id: 'inv-decline', email: 'reader.qa@example.com', display_name: 'Reader Synthetic', status: 'pending', bookshelf_ids: [SHELF_ID] }];
  mock.invitationAssignments.set(VALID_TOKEN, { invitationId: 'inv-decline', email: 'reader.qa@example.com', bookshelfIds: [SHELF_ID] });
  await loginAs('reader');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp(invitationLink());

  await page.getByRole('button', { name: 'Decline Invitation' }).click();
  await expect(page.getByRole('heading', { name: 'Are you sure you want to decline this invitation?' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Are you sure you want to decline this invitation?' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Decline Invitation' }).click();
  await page.getByRole('button', { name: 'Confirm decline' }).click();

  await expect(page.getByText('You declined this invitation. You have no access to the Bookshelf. The Parent can send a new invitation if you change your mind.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go to Your Library' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Return to Bookshelf' })).toHaveCount(0);
  expect(mock.calls.some((call) => call.action === 'decline')).toBe(true);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).toBeNull();
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByText(apos('We couldn’t find this Bookshelf.', { exact: true, caseSensitive: true }))).toBeVisible();
  await expect(page.getByTestId('back-to-library')).toBeVisible();
  await expect(page.getByTestId('signed-out-bookshelf')).toHaveCount(0);
});

test('DB-09: invitation token stays out of logs and unrelated requests', { tag: ['@DB-09'] }, async ({ loginAs, prepareInvitation, gotoApp, page, mock, tokenLeakGuard }) => {
  const consoleMessages: string[] = [];
  page.on('console', (message) => consoleMessages.push(message.text()));
  await loginAs('reader');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp(`/auth/callback#token=${VALID_TOKEN}`);
  await page.getByTestId('callback-accept').click();

  await expect(page.getByTestId('callback-ready-title')).toBeVisible();
  await tokenLeakGuard(VALID_TOKEN);
  expect(consoleMessages.join('\n')).not.toContain(VALID_TOKEN);
  expect(mock.requests.some((request) => new URL(request.url).pathname === '/functions/v1/reader-invitations' && request.body.includes(VALID_TOKEN))).toBe(true);
});

test('DB-10: pending invitation survives a new tab and reload, then expires after one hour', { tag: ['@DB-10', '@INV-18'] }, async ({ page, gotoApp }) => {
  const issuedAt = new Date();
  await page.clock.install({ time: issuedAt });
  await gotoApp('/');
  await page.evaluate(({ token, expiresAt }) => {
    localStorage.setItem('family-story.pending-invitation', JSON.stringify({ token, expiresAt }));
  }, { token: VALID_TOKEN, expiresAt: issuedAt.getTime() + 60 * 60 * 1000 });

  await gotoApp('/auth/callback');
  await expect(page.getByText(apos('Enter the email address that received this invitation. We’ll send a sign-in link so you can accept it.'))).toBeVisible();
  const newTab = await page.context().newPage();
  await newTab.clock.install({ time: issuedAt });
  await newTab.goto(`${hostedOnBaseURL}/`);
  await expect.poll(() => newTab.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).not.toBeNull();
  await newTab.goto(`${hostedOnBaseURL}/auth/callback`);
  await expect(newTab.getByText(apos('Enter the email address that received this invitation. We’ll send a sign-in link so you can accept it.'))).toBeVisible();
  await newTab.close();

  await page.reload();
  await expect(page.getByText(apos('Enter the email address that received this invitation. We’ll send a sign-in link so you can accept it.'))).toBeVisible();
  await page.clock.fastForward('01:01:00');
  await page.reload();
  await expect(page.getByText(apos('We couldn’t complete this sign-in link. Request a new link and try again.'))).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).toBeNull();
});

test('DB-17a: the old invitation link expires after resend', { tag: ['@DB-17a', '@INV-06'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.readers = [{ id: 'inv-p1', email: 'reader.qa@example.com', display_name: 'Reader Synthetic', status: 'pending', bookshelf_ids: [SHELF_ID], expires_at: '2026-11-06T12:00:00.000Z' }];
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}/readers`);
  await page.getByRole('button', { name: 'Resend invitation' }).click();
  await expect(page.getByText('Invitation sent again.')).toBeVisible();
  expect(mock.resendTokens).toHaveLength(1);

  await loginAs('reader');
  await gotoApp(`/auth/callback#token=${VALID_TOKEN}`);
  await page.getByTestId('callback-accept').click();
  await expect(page.getByText('This invitation expired or is no longer available. Ask the Parent to send a new invitation.')).toBeVisible();
});

test('DB-27: a different signed-in email cannot accept the invitation', { tag: ['@DB-27', '@INV-11'] }, async ({ loginAs, prepareInvitation, gotoApp, page, mock }) => {
  mock.readers = [];
  await loginAs('wrong');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp(invitationLink());

  await page.getByTestId('callback-accept').click();
  await expect(page.getByText('This invitation could not be accepted with the signed-in account. Use the invited email address and try again.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use the invited email' })).toBeVisible();
  await expect(page.getByTestId('callback-ready-title')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).toBeNull();
});

test('DB-28: a signed-out invitee can request a sign-in link', { tag: ['@DB-28', '@layout'] }, async ({ prepareInvitation, gotoApp, page, mock }) => {
  await prepareInvitation(VALID_TOKEN);
  await gotoApp('/auth/callback');
  await expect(page.getByText(apos('Enter the email address that received this invitation. We’ll send a sign-in link so you can accept it.'))).toBeVisible();
  await page.getByLabel('Invited email address').fill('reader.qa@example.com');
  await page.getByRole('button', { name: 'Send sign-in link' }).click();

  await expect(page.getByText('Check reader.qa@example.com for a sign-in link. The invitation remains valid for seven days.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send another link' })).toBeVisible();
  expect(mock.requests.some((request) => new URL(request.url).pathname === '/auth/v1/otp' && JSON.parse(request.body).email === 'reader.qa@example.com')).toBe(true);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).not.toBeNull();
});
