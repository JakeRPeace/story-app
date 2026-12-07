import { test, expect, SHELF_ID, VALID_TOKEN } from './fixtures';
import { apos } from './helpers/text';
import { hostedOnBaseURL } from './ports';

test('DB-11: Supabase SIGNED_OUT clears a pending invitation started elsewhere', { tag: ['@DB-11'] }, async ({ loginAs, prepareInvitation, gotoApp, page }) => {
  await loginAs('reader');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp('/');
  await expect(page.getByText('Your Library', { exact: true })).toBeVisible();

  const otherTab = await page.context().newPage();
  await otherTab.goto(`${hostedOnBaseURL}/`);
  await expect(otherTab.getByTestId('library-account-button')).toBeVisible();
  await otherTab.evaluate(() => {
    const authEvents = new BroadcastChannel('sb-127-auth-token');
    authEvents.postMessage({ event: 'SIGNED_OUT', session: null });
    authEvents.close();
  });

  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).toBeNull();
  await otherTab.close();
});

test('DB-12: sign-out keeps the remote Bookshelf view hidden on Back', { tag: ['@DB-12'] }, async ({ loginAs, gotoApp, page, mock }) => {
  mock.stories = [{
    id: 'dddddddd-0000-4000-8000-000000000021',
    created_by: 'bbbbbbbb-0000-4000-8000-000000000002',
    story_type: 'personal',
    title: 'Private Sample Story',
    author: null,
    prompt: 'A little story',
    created_at: '2026-10-31T12:00:00.000Z',
    media_paths: null,
    bookshelf_id: SHELF_ID,
  }];
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByRole('heading', { name: apos("Test Child A's Bookshelf", { exact: true }) })).toBeVisible();
  await gotoApp('/settings');
  await page.getByTestId('account-sign-out').click();
  await expect(page.getByText('Stories from the people who love them.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log In' })).toBeVisible();

  await page.goBack();
  await expect(page.getByTestId('signed-out-bookshelf')).toBeVisible();
  await expect(page.getByText('Sign in to see this Bookshelf.')).toBeVisible();
  await expect(page.getByText('Your Stories will appear here after you sign in.')).toBeVisible();
  await expect(page.getByText('Private Sample Story')).toHaveCount(0);
});

test('INV-21: hosted sign-out clears the pending invitation and shows signed-out copy', { tag: ['@INV-21', '@layout'] }, async ({ loginAs, prepareInvitation, gotoApp, page }) => {
  await loginAs('parent');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp('/');
  await page.getByTestId('library-account-button').click();
  await page.getByTestId('account-sign-out').click();

  await expect(page.getByText('Stories from the people who love them.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create an Account' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log In' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).toBeNull();
});

test('INV-21 (spec flagged item F5#6): failed sign-out shows its own copy and clears pending invitation', { tag: ['@INV-21'] }, async ({ loginAs, prepareInvitation, gotoApp, page, mock }) => {
  test.fixme(true, "Vivi's PR: failed sign-out shows “We couldn’t sign you out. Try again.” and still clears the pending invitation.");
  mock.scenario = 'signOutFail';
  await loginAs('parent');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp('/settings');
  await page.getByTestId('account-sign-out').click();
  await expect(page.getByText(apos('We couldn’t sign you out. Try again.'))).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).toBeNull();
});

test('INV-22: local dev sign-out clears the pending invitation', { tag: ['@INV-22', '@layout'] }, async ({ gotoApp, page }) => {
  await gotoApp('/', 'local');
  await page.getByTestId('dev-login-parent').click();
  await expect(page.getByText(/Signed in as .+ \(parent\)/)).toBeVisible();
  await page.evaluate((token) => {
    localStorage.setItem('family-story.pending-invitation', JSON.stringify({ token, expiresAt: Date.now() + 30 * 60 * 1000 }));
  }, VALID_TOKEN);
  await page.getByRole('button', { name: 'Sign out' }).click();

  await expect(page.getByText('Sign in to see Your Library.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('family-story.pending-invitation'))).toBeNull();
});
