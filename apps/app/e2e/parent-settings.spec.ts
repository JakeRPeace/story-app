import { test, expect, SHELF_ID } from './fixtures';

test('Parent settings edits a child, saves a private photo, and shares an invite link', async ({ page, loginAs, gotoApp, mock }) => {
  await loginAs('parent');
  await gotoApp('/', 'hosted-on');
  await page.getByTestId('library-account-button').click();
  await expect(page.getByRole('heading', { name: 'Account & Settings' })).toBeVisible();
  await page.getByTestId('settings-add-child').click();
  await expect(page.getByRole('heading', { name: 'Who is this Bookshelf for?' })).toBeVisible();
  await page.goBack();
  await page.getByTestId(`settings-child-${SHELF_ID}`).click();
  await page.getByTestId('child-settings-name').fill('Synthetic Child');
  await page.getByTestId('child-settings-save').click();
  await expect(page.getByRole('heading', { name: 'Server Renamed Child' })).toBeVisible();

  await page.getByTestId('child-photo-file').setInputFiles('e2e/synthetic-child.png');
  await expect(page.getByTestId('child-settings-message')).toHaveText('Photo saved.');
  expect(mock.childPhotoUploads.some((path) => path.endsWith('.jpg') && !path.includes('..'))).toBe(true);

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: () => Promise.resolve(),
    });
  });
  await page.getByTestId('child-settings-share-link').click();
  await expect(page.getByTestId('child-settings-message')).toHaveText('Invite link ready.');
  await expect(page.getByRole('button', { name: 'Revoke' }).first()).toBeVisible();
  const created = mock.calls.find((call) => call.action === 'create_link');
  expect(created?.bookshelfId).toBe(SHELF_ID);
  expect(JSON.stringify(created)).not.toContain('Server Renamed Child');

  // Direct 1-tap child settings gear from the owned Bookshelf header.
  await gotoApp(`/bookshelf/${SHELF_ID}`, 'hosted-on');
  await page.getByTestId('bookshelf-settings').click();
  await expect(page.getByTestId('child-settings-name')).toBeVisible();

  // Invited contributors do not see the child-settings gear on someone else's Bookshelf,
  // but they DO have universal Account & Settings access for their own profile and + Add a Child.
  await loginAs('reader');
  await gotoApp(`/bookshelf/${SHELF_ID}`, 'hosted-on');
  await expect(page.getByTestId('bookshelf-settings')).toHaveCount(0);
  await gotoApp('/', 'hosted-on');
  await page.getByTestId('library-account-button').click();
  await expect(page.getByRole('heading', { name: 'Account & Settings' })).toBeVisible();
  await expect(page.getByTestId('settings-edit-profile')).toBeVisible();
  await expect(page.getByTestId('settings-add-child')).toBeVisible();
});
