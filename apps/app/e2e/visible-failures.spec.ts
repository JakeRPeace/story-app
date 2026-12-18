import { test, expect } from './fixtures';

test('Library shows safe details, retains failure during retry, then recovers', async ({ page, mock, loginAs, gotoApp }) => {
  await loginAs('parent');
  mock.shelfStoryFailureCount = 6;
  await gotoApp('/');
  await expect(page.getByText('The service denied access. Check your account access and try again.')).toBeVisible();
  await expect(page.getByText(/Operation: listStoriesForShelf/)).toBeVisible();
  await expect(page.getByText(/Code: 42501/)).toBeVisible();
  await expect(page.getByText(/HTTP status: 403/)).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss error' }).click();
  await expect(page.getByText('We couldn’t open Your Library.')).toBeVisible();
  await page.getByTestId('retry-library').click();
  await expect(page.getByText('The service denied access. Check your account access and try again.')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss error' }).click();
  await expect(page.getByText('We couldn’t open Your Library.')).toBeVisible();
  await page.getByTestId('retry-library').click();
  await expect(page.getByTestId('library-bookshelves')).toBeVisible();
  await expect(page.getByText('We couldn’t open Your Library.')).toHaveCount(0);
});

test('A local save failure remains visible until dismissed and the draft can be retried', async ({ page, gotoApp, failLocalStoryNoteSave }) => {
  await gotoApp('/', 'local');
  await page.getByTestId('dev-login-parent').click();
  await page.getByTestId('library-record-story').click();
  await page.getByTestId('choose-personal-story').click();
  await page.getByTestId('continue-personal-selection').click();
  await page.getByTestId('use-sample-clip').click();
  await page.getByTestId('publish-bookshelf-picker').getByRole('checkbox').first().check();
  await page.getByTestId('finish-story').click();
  const note = page.getByTestId('story-note-edit-input');
  await expect(note).toBeVisible();
  await failLocalStoryNoteSave('Synthetic local failure');
  await note.fill('Synthetic local failure');
  await page.getByTestId('save-story-note').click();
  await expect(page.getByText(/Source: library.local/)).toBeVisible();
  await expect(page.getByText(/Operation: saveNote/)).toBeVisible();
  await expect(page.getByText('Synthetic QA note save failure')).toHaveCount(0);
  await page.getByRole('button', { name: 'Dismiss error' }).click();
  await expect(note).toHaveValue('Synthetic local failure');
  await page.getByTestId('save-story-note').click();
  await expect(page.getByText('Note saved')).toBeVisible();
});
