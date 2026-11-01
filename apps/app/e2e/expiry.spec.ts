import { test, expect, type Page } from './fixtures';

const startTime = new Date('2026-11-01T12:00:00.000Z');
const day = 24 * 60 * 60 * 1000;
const clockBoundaryMargin = 60 * 1000;
type GotoApp = (path: string, variant?: 'local' | 'hosted-on' | 'hosted-off') => Promise<void>;

async function signInLocal(page: Page, gotoApp: GotoApp, role: 'reader' | 'parent' = 'reader') {
  await gotoApp('/', 'local');
  await page.getByTestId(`dev-login-${role}`).click();
}

async function createLocalDraft(page: Page, gotoApp: GotoApp, role: 'reader' | 'parent' = 'reader', shelf = 'bookshelf-bitsy') {
  await signInLocal(page, gotoApp, role);
  if (shelf !== 'bookshelf-bitsy') {
    await page.locator(`a[href="/bookshelf/${shelf}"]`).click();
    await page.getByRole('link', { name: 'Record a Story' }).click();
  } else {
    await page.getByRole('link', { name: 'Record a Story' }).click();
  }
  await page.getByTestId('choose-personal-story').click();
  await page.getByTestId('continue-personal-selection').click();
  await page.getByTestId('use-sample-clip').click();
  await expect(page.getByTestId('finish-story')).toBeVisible();
  const createdAt = await page.evaluate(() => {
    const manifest = JSON.parse(localStorage.getItem('familystory.localStories.v1') || '{}') as { stories?: Array<{ state?: string; createdAt?: string }> };
    return manifest.stories?.find((story) => story.state === 'draft')?.createdAt;
  });
  if (!createdAt) throw new Error('Synthetic draft did not persist its creation timestamp.');
  return new Date(createdAt);
}

async function reopenLocalShelf(page: Page, gotoApp: GotoApp, shelf = 'bookshelf-bitsy', role: 'reader' | 'parent' = 'reader') {
  await gotoApp(`/bookshelf/${shelf}`, 'local');
  await page.getByTestId(`dev-login-${role}`).filter({ visible: true }).first().click();
}

test('EXP-01: unsent draft expires fourteen days after creation', { tag: ['@EXP-01'] }, async ({ page, gotoApp }) => {
  await page.clock.install({ time: startTime });
  const createdAt = await createLocalDraft(page, gotoApp);
  await page.clock.setSystemTime(new Date(createdAt.getTime() + 14 * day + clockBoundaryMargin));
  await page.reload();
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByTestId('draft-card')).toHaveCount(0);
});

test('EXP-02: expiry warning counts down, shows Finish Story, and opens the draft', { tag: ['@EXP-02'] }, async ({ page, gotoApp }) => {
  test.fixme(true, 'Pending PR #79: new draft expiry copy ("This draft will be deleted in {n} days. Finish your Story to keep it.", Finish Story button, "Deleted in {n} days" row label) is not on master yet.');
  await page.clock.install({ time: startTime });
  const createdAt = await createLocalDraft(page, gotoApp);
  await page.clock.setSystemTime(new Date(createdAt.getTime() + 11 * day + clockBoundaryMargin));
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByText('This draft will be deleted in 3 days. Finish your Story to keep it.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('draft-expiry-row')).toHaveText('Deleted in 3 days');
  await expect(page.getByRole('button', { name: 'Finish Story' })).toBeVisible();
  await page.clock.setSystemTime(new Date(createdAt.getTime() + 12 * day + clockBoundaryMargin));
  await page.reload();
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByText('This draft will be deleted in 2 days. Finish your Story to keep it.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('draft-expiry-row')).toHaveText('Deleted in 2 days');
  await expect(page.getByRole('button', { name: 'Finish Story' })).toBeVisible();
  await page.clock.setSystemTime(new Date(createdAt.getTime() + 13 * day + clockBoundaryMargin));
  await page.reload();
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByText('This draft will be deleted tomorrow. Finish your Story to keep it.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('draft-expiry-row')).toHaveText('Deleted tomorrow');
  await expect(page.getByRole('button', { name: 'Finish Story' })).toBeVisible();
  await page.getByRole('button', { name: 'Finish Story' }).click();
  await expect(page).toHaveURL(/\/record/);
});

test('EXP-04: day-seven reminder appears at the correct time with all actions', { tag: ['@EXP-04'] }, async ({ page, gotoApp }) => {
  await page.clock.install({ time: startTime });
  const createdAt = await createLocalDraft(page, gotoApp);
  await page.clock.setSystemTime(new Date(createdAt.getTime() + 6 * day + 22 * 60 * 60 * 1000 + clockBoundaryMargin));
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByTestId('draft-day-7-reminder')).toHaveCount(0);
  await page.clock.setSystemTime(new Date(createdAt.getTime() + 7 * day + clockBoundaryMargin));
  await page.reload();
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByText('You have a Story waiting to be added')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finish' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Discard' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dismiss' })).toBeVisible();
});

test('EXP-05: expiry warning replaces a dismissed reminder per draft', { tag: ['@EXP-05'] }, async ({ page, gotoApp }) => {
  test.fixme(true, 'Pending PR #79: new draft expiry copy ("This draft will be deleted in {n} days. Finish your Story to keep it.", Finish Story button, "Deleted in {n} days" row label) is not on master yet.');
  await page.clock.install({ time: startTime });
  const firstCreatedAt = await createLocalDraft(page, gotoApp);
  await createLocalDraft(page, gotoApp, 'reader', 'bookshelf-sample-b');

  await page.clock.setSystemTime(new Date(firstCreatedAt.getTime() + 8 * day + clockBoundaryMargin));
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByTestId('draft-day-7-reminder')).toBeVisible();
  await page.getByTestId('draft-reminder-dismiss').click();
  await expect(page.getByTestId('draft-day-7-reminder')).toHaveCount(0);
  await reopenLocalShelf(page, gotoApp, 'bookshelf-sample-b');
  await expect(page.getByTestId('draft-day-7-reminder')).toBeVisible();
  await page.clock.setSystemTime(new Date(firstCreatedAt.getTime() + 11 * day + clockBoundaryMargin));
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByText('This draft will be deleted in 3 days. Finish your Story to keep it.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('draft-expiry-row')).toHaveText('Deleted in 3 days');
  await expect(page.getByRole('button', { name: 'Finish Story' })).toBeVisible();
  await page.clock.setSystemTime(new Date(firstCreatedAt.getTime() + 12 * day + clockBoundaryMargin));
  await page.reload();
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByText('This draft will be deleted in 2 days. Finish your Story to keep it.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('draft-expiry-row')).toHaveText('Deleted in 2 days');
  await expect(page.getByRole('button', { name: 'Finish Story' })).toBeVisible();
  await page.clock.setSystemTime(new Date(firstCreatedAt.getTime() + 13 * day + clockBoundaryMargin));
  await page.reload();
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByText('This draft will be deleted tomorrow. Finish your Story to keep it.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('draft-expiry-row')).toHaveText('Deleted tomorrow');
  await expect(page.getByRole('button', { name: 'Finish Story' })).toBeVisible();
});

test('EXP-06: Parent-owned drafts expire on day fourteen without a warning', { tag: ['@EXP-06'] }, async ({ page }) => {
  await page.clock.install({ time: startTime });
  test.fixme(true, "Awaiting Jake: a Parent's drafts expire on day 14 with no warning.");
});

test('EXP-07: restored draft does not auto-expire', { tag: ['@EXP-07'] }, async ({ page, gotoApp }) => {
  await page.clock.install({ time: startTime });
  const createdAt = await createLocalDraft(page, gotoApp);
  await page.evaluate(() => {
    const key = 'familystory.localStories.v1';
    const manifest = JSON.parse(localStorage.getItem(key) || '{}') as { stories?: Array<Record<string, unknown>> };
    const draft = manifest.stories?.find((item) => item.state === 'draft');
    if (!draft) throw new Error('Synthetic draft fixture was not saved.');
    draft.restoredAt = new Date('2026-11-01T12:00:00.000Z').toISOString();
    localStorage.setItem(key, JSON.stringify(manifest));
  });
  await page.clock.setSystemTime(new Date(createdAt.getTime() + 15 * day + clockBoundaryMargin));
  await page.reload();
  await reopenLocalShelf(page, gotoApp);
  await expect(page.getByTestId('draft-finish')).toBeVisible();
  await expect(page.getByTestId('draft-expiry-notice')).toHaveCount(0);
});
