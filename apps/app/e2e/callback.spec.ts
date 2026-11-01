import { test, expect, EXPIRED_TOKEN, VALID_TOKEN } from './fixtures';

function invitationLink(): string {
  return '/auth/callback?token_hash=qa-synthetic-auth-hash&type=invite';
}

test('DB-01: hosted callback hides family details before acceptance', { tag: ['@DB-01', '@INV-01', '@layout'] }, async ({ loginAs, prepareInvitation, gotoApp, page }) => {
  await loginAs('reader');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp(invitationLink());

  await expect(page.getByTestId('callback-invited-title')).toHaveText('You’ve been invited to be a Reader! ❤️');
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
