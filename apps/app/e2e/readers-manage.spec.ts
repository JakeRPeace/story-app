import { test, expect, SHELF_ID } from './fixtures';
import { readersRowAction, readersRowPendingResend, viewReaderStories } from './helpers/readers-selectors';

const readersPath = `/bookshelf/${SHELF_ID}/readers`;
const readerId = 'bbbbbbbb-0000-4000-8000-000000000002';
const activeRowId = `reader:${readerId}`;

test('DB-22: active Reader row offers direct story and removal actions', { tag: ['@DB-22'] }, async ({ loginAs, gotoApp, page }) => {
  test.fixme(true, 'needs #79: sanitized Readers row testIDs');
  await loginAs('parent');
  await gotoApp(readersPath);

  await expect(page.getByTestId(viewReaderStories(activeRowId))).toBeVisible();
  await expect(page.getByTestId(readersRowAction('active', activeRowId))).toBeVisible();
  await page.getByTestId(viewReaderStories(activeRowId)).click();
  await expect(page.getByRole('heading', { name: 'Stories from this Reader' })).toBeVisible();
});

test('INV-17: Reader rows display statuses, expiry, and story actions', { tag: ['@INV-17'] }, async ({ loginAs, gotoApp, page }) => {
  test.fixme(true, 'needs #79: sanitized Readers row testIDs');
  await loginAs('parent');
  await gotoApp(readersPath);

  await expect(page.getByTestId(readersRowAction('active', activeRowId))).toBeVisible();
  await expect(page.getByTestId(viewReaderStories(activeRowId))).toBeVisible();
  await expect(page.getByTestId(readersRowAction('pending', 'inv-p1'))).toBeVisible();
  await expect(page.getByTestId(readersRowPendingResend('inv-p1'))).toBeVisible();
  await expect(page.getByTestId(readersRowAction('expired', 'inv-x1'))).toBeVisible();
  await expect(page.getByTestId(readersRowAction('declined', 'inv-d1'))).toBeVisible();
  await expect(page.getByTestId(readersRowAction('removed', 'reader:bbbbbbbb-0000-4000-8000-000000000004'))).toBeVisible();
  await expect(page.getByText('Active', { exact: true })).toBeVisible();
  await expect(page.getByText('Pending', { exact: true })).toHaveCount(2);
  await expect(page.getByText('Expired', { exact: true })).toBeVisible();
  await expect(page.getByText('Declined', { exact: true })).toBeVisible();
  await expect(page.getByText('Removed', { exact: true })).toBeVisible();
  await expect(page.getByText(/^Expires /)).toHaveCount(2);
});

test('INV-13: Reader details screen is deferred from MVP', { tag: ['@INV-13'] }, async () => {
  test.skip(true, 'Not built: Reader details screen is deferred from MVP (DRIFT-05c).');
});
