import { test, expect } from './fixtures';

test('LIB-01: signed-out welcome offers account actions', { tag: ['@LIB-01', '@layout'] }, async ({ page, gotoApp }) => {
  await gotoApp('/', 'hosted-on');

  await expect(page.getByText('Stories from the people who love them.')).toBeVisible();
  await expect(page.getByText('Fill a Bookshelf with Stories from family and friends, wherever they are.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create an Account' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log In' })).toBeVisible();
});

test('LIB-02: local dev build shows Your Library and its tagline', { tag: ['@LIB-02', '@layout'] }, async ({ page, gotoApp }) => {
  await gotoApp('/', 'local');
  await page.getByTestId('dev-login-parent').click();

  await expect(page.getByText('Your Library', { exact: true })).toBeVisible();
  await expect(page.getByText('Stories from loved ones', { exact: true })).toBeVisible();
});

test('LIB-03: Parent Bookshelf rows show Story and Reader counts', { tag: ['@LIB-03'] }, async ({ page, gotoApp }) => {
  await gotoApp('/', 'local');
  await page.getByTestId('dev-login-parent').click();

  await expect(page.getByText(/^\d+ Stor(?:y|ies) · \d+ Readers?$/).first()).toBeVisible();
});
