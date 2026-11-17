import { test, expect, SHELF_ID, VALID_TOKEN } from './fixtures';
import { apos } from './helpers/text';

const readersPath = `/bookshelf/${SHELF_ID}/readers`;

test('DB-13: Readers availability follows the flag and hosted provider', { tag: ['@DB-13', '@INV-19', '@layout'] }, async ({ loginAs, gotoApp, page }) => {
  await loginAs('parent');
  await gotoApp(readersPath, 'hosted-on');
  await expect(page.getByRole('button', { name: 'Invite a Reader' })).toBeVisible();

  await gotoApp(readersPath, 'hosted-off');
  await expect(page.getByText(apos("Readers aren't available yet."))).toBeVisible();

  await gotoApp('/', 'local');
  await page.getByTestId('dev-login-parent').click();
  await page.getByRole('link').filter({ hasText: /Bookshelf/ }).first().click();
  await page.getByTestId('bookshelf-readers').click();
  await expect(page.getByText('Readers need the hosted preview. In local mode, invitations are not available.')).toBeVisible();
});

test('DB-29: non-Parent cannot manage Readers from a direct route', { tag: ['@DB-29'] }, async ({ loginAs, gotoApp, page }) => {
  await loginAs('reader');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByTestId('bookshelf-readers')).toHaveCount(0);
  await gotoApp(readersPath);

  await expect(page.getByText('Only the Parent for this Bookshelf can view Readers or invitation options.')).toBeVisible();
  // Header and body both expose "Back to Bookshelf"; assert the in-content action (not header-back-button).
  await expect(page.getByRole('button', { name: 'Back to Bookshelf' }).filter({ hasText: 'Back to Bookshelf' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Invite a Reader' })).toHaveCount(0);
});

test('DB-30: local mode explains that Readers require the hosted preview', { tag: ['@DB-30'] }, async ({ gotoApp, page, mock }) => {
  await gotoApp('/', 'local');
  await page.getByTestId('dev-login-parent').click();
  await page.getByRole('link').filter({ hasText: /Bookshelf/ }).first().click();
  await page.getByTestId('bookshelf-readers').click();

  await expect(page.getByText('Readers need the hosted preview. In local mode, invitations are not available.')).toBeVisible();
  expect(mock.calls.filter((call) => call.action === 'list')).toHaveLength(0);
});

test('INV-23: flag-off callback clears unavailable pending invitations', { tag: ['@INV-23'] }, async ({ gotoApp, page, mock }) => {
  await gotoApp('/', 'hosted-off');
  await page.evaluate((token) => {
    localStorage.setItem('family-story.pending-invitation', JSON.stringify({ token, expiresAt: Date.now() + 30 * 60 * 1000 }));
  }, VALID_TOKEN);
  await gotoApp('/auth/callback?code=qa-synthetic-code', 'hosted-off');

  await expect(page.getByText(apos("Readers aren't available yet."))).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go to Your Library' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).toBeNull();
  expect(mock.calls.filter((call) => call.action !== undefined)).toHaveLength(0);

  await gotoApp(`/auth/callback#token=${VALID_TOKEN}`, 'hosted-off');
  await expect(page.getByText(apos("Readers aren't available yet."))).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).toBeNull();
  expect(mock.calls.filter((call) => call.action !== undefined)).toHaveLength(0);
});

test('INV-23 (spec flagged item F6): stale pending invitation lifetime on a plain slash load', { tag: ['@INV-23'] }, async ({ gotoApp, page }) => {
  test.fixme(true, "Freya's call: stale pending invite lifetime on plain '/' load.");
  await gotoApp('/', 'hosted-off');
  await page.evaluate((token) => {
    localStorage.setItem('family-story.pending-invitation', JSON.stringify({ token, expiresAt: Date.now() + 30 * 60 * 1000 }));
  }, VALID_TOKEN);
  await gotoApp('/', 'hosted-off');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).toBeNull();
});
