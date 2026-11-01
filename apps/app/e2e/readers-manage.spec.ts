import { test, expect, READER_ROW_IDS, SHELF_ID } from './fixtures';
import { readersRowAction, readersRowPendingResend, viewReaderStories } from './helpers/readers-selectors';

const readersPath = `/bookshelf/${SHELF_ID}/readers`;

test('DB-22: active Reader row offers direct story and removal actions', { tag: ['@DB-22'] }, async ({ loginAs, gotoApp, page }) => {
  test.fixme(true, 'needs #79: sanitized Readers row testIDs');
  await loginAs('parent');
  await gotoApp(readersPath);

  await expect(page.getByTestId(viewReaderStories(READER_ROW_IDS.active))).toBeVisible();
  await expect(page.getByTestId(readersRowAction('active', READER_ROW_IDS.active))).toBeVisible();
  await page.getByTestId(viewReaderStories(READER_ROW_IDS.active)).click();
  await expect(page.getByRole('heading', { name: 'Stories from this Reader' })).toBeVisible();
});

test('INV-17: Reader rows display statuses, expiry, and story actions', { tag: ['@INV-17'] }, async ({ loginAs, gotoApp, page }) => {
  test.fixme(true, 'needs #79: sanitized Readers row testIDs');
  await loginAs('parent');
  await gotoApp(readersPath);

  await expect(page.getByTestId(readersRowAction('active', READER_ROW_IDS.active))).toBeVisible();
  await expect(page.getByTestId(viewReaderStories(READER_ROW_IDS.active))).toBeVisible();
  await expect(page.getByTestId(readersRowAction('pending', READER_ROW_IDS.pending))).toBeVisible();
  await expect(page.getByTestId(readersRowPendingResend(READER_ROW_IDS.pending))).toBeVisible();
  await expect(page.getByTestId(readersRowAction('expired', READER_ROW_IDS.expired))).toBeVisible();
  await expect(page.getByTestId(readersRowAction('declined', READER_ROW_IDS.declined))).toBeVisible();
  await expect(page.getByTestId(readersRowAction('removed', READER_ROW_IDS.removed))).toBeVisible();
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
