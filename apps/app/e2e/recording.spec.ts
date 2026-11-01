import { test, expect, SHELF_ID, type Page } from './fixtures';
import { apos } from './helpers/text';

async function personalSelection(page: Page) {
  await page.getByTestId('choose-personal-story').click();
}

async function sampleReview(page: Page) {
  await personalSelection(page);
  await page.getByTestId('continue-personal-selection').click();
  await page.getByTestId('use-sample-clip').click();
  await expect(page.getByTestId('finish-story')).toBeVisible();
}

test.beforeEach(async ({ page, gotoApp }) => {
  await gotoApp('/', 'local');
  await page.getByTestId('dev-login-parent').click();
  await page.getByTestId('library-record-story').click();
});

test('REC-01: record flow offers book or personal Story', { tag: ['@REC-01', '@layout'] }, async ({ page }) => {
  await expect(page.getByText('What would you like to share?')).toBeVisible();
  await expect(page.getByTestId('choose-book-reading')).toBeVisible();
  await expect(page.getByTestId('choose-personal-story')).toBeVisible();
});

test('REC-02: book search and manual entry have the required actions', { tag: ['@REC-02'] }, async ({ page }) => {
  await page.getByTestId('choose-book-reading').click();
  await expect(page.getByText('Find your book')).toBeVisible();
  await expect(page.getByText(apos("Can't find your public-domain book?"))).toBeVisible();
  await page.getByTestId('open-manual-book-entry').click();
  await expect(page.getByText('What book are you reading?')).toBeVisible();
  const next = page.getByTestId('continue-manual-book');
  await expect(next).toBeDisabled();
  await page.getByTestId('manual-book-title').fill('A Synthetic Book');
  await expect(next).toBeDisabled();
  await page.getByTestId('manual-book-public-domain-confirmation').click();
  await expect(next).toBeEnabled();
});

test('REC-03: Open Library book search', { tag: ['@REC-03'] }, async () => {
  test.skip(true, 'Not built: Open Library search is deferred from MVP (DRIFT-13).');
});

test('REC-03a: curated in-app public-domain search filters results', { tag: ['@REC-03a'] }, async ({ page }) => {
  await page.getByTestId('choose-book-reading').click();
  const search = page.getByTestId('public-domain-book-search');
  await expect(search).toBeVisible();
  await expect(page.getByText('The Tale of Peter Rabbit', { exact: true })).toBeVisible();
  await expect(page.getByText('The Velveteen Rabbit', { exact: true })).toBeVisible();

  await search.fill('Peter Rabbit');
  await expect(page.getByText('The Tale of Peter Rabbit', { exact: true })).toBeVisible();
  await expect(page.getByText('The Velveteen Rabbit', { exact: true })).toHaveCount(0);

  await search.fill('no curated match');
  await expect(page.getByTestId('book-search-empty')).toHaveText('No matching books in the public-domain collection.');
  await expect(page.getByText('The Tale of Peter Rabbit', { exact: true })).toHaveCount(0);
  await expect(page.getByText('The Velveteen Rabbit', { exact: true })).toHaveCount(0);
});

test('REC-04: personal prompts use the selected child’s name', { tag: ['@REC-04'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp(`/record?bookshelfId=${SHELF_ID}`, 'hosted-on');
  await personalSelection(page);
  await expect(page.getByText('A favorite memory with Test Child A')).toBeVisible();
  await expect(page.getByText(/Bitsy/)).toHaveCount(0);
});

test('REC-05: personal Story has no title field before recording', { tag: ['@REC-05'] }, async ({ page }) => {
  await personalSelection(page);
  await expect(page.getByText('A Story title is optional and can be added after recording.')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByTestId('continue-personal-selection').click();
  await page.getByTestId('use-sample-clip').click();
  await expect(page.getByTestId('story-title-input')).toHaveValue('');
});

test('REC-06: record review keeps at least one recipient Bookshelf selected', { tag: ['@REC-06'] }, async ({ page }) => {
  await sampleReview(page);
  await expect(page.getByText('Which Bookshelves should this Story go to?')).toBeVisible();
  await expect(page.getByText('Choose at least one Bookshelf.')).toBeVisible();
  const picker = page.getByTestId('publish-bookshelf-picker');
  await picker.getByRole('checkbox').first().check();
  await expect(page.getByTestId('finish-story')).toBeEnabled();
  const checked = page.getByTestId('publish-bookshelf-picker').getByRole('checkbox', { checked: true });
  while (await checked.count()) await checked.first().click();
  await expect(page.getByTestId('finish-story')).toBeDisabled();
});

test('REC-07: Add to action reflects the selected Bookshelf count', { tag: ['@REC-07'] }, async ({ page }) => {
  await sampleReview(page);
  const picker = page.getByTestId('publish-bookshelf-picker');
  await picker.getByRole('checkbox').first().check();
  const selected = picker.getByRole('checkbox', { checked: true });
  await expect(selected).toHaveCount(1);
  await expect(page.getByTestId('finish-story')).toHaveText(/^Add to .+Bookshelf$/);
  await picker.getByRole('checkbox', { checked: false }).first().click();
  await expect(page.getByTestId('finish-story')).toHaveText('Add to 2 Bookshelves');
});

test('REC-08: native recording setup instructions', { tag: ['@REC-08'] }, async () => {
  test.skip(true, 'Web-limited: the native camera setup is not mounted on web.');
});
test('REC-09: native recording tips', { tag: ['@REC-09'] }, async () => {
  test.skip(true, 'Web-limited: recording tips require native camera setup.');
});
test('REC-10: recording countdown and indicator', { tag: ['@REC-10'] }, async () => {
  test.skip(true, 'Web-limited: countdown and capture indicator require native recording.');
});
test('REC-11: stop recording confirmation', { tag: ['@REC-11'] }, async () => {
  test.skip(true, 'Web-limited: stop confirmation requires an active native take.');
});
test('REC-12: leave recording confirmation', { tag: ['@REC-12'] }, async () => {
  test.skip(true, 'Web-limited: leave confirmation requires an active native take.');
});

test('REC-13: sample review can discard with the web confirmation', { tag: ['@REC-13'] }, async ({ page }) => {
  await sampleReview(page);
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toBe('Discard this Story?');
    await dialog.accept();
  });
  await page.getByTestId('discard-story').click();
  await expect(page.getByTestId('finish-story')).toHaveCount(0);
});

test('REC-14: sample review shows the current save state and actions', {
  tag: ['@REC-14', '@layout'],
  annotation: { type: 'web-limited', description: 'The sample web review exposes its ready state and actions, but expo-video renders no browser video element; inline preview playback needs device QA.' },
}, async ({ page }) => {
  await sampleReview(page);
  await expect(page.getByText('Your sample Story is ready to finish.')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Review your recorded Story' })).toBeVisible();
  await expect(page.getByTestId('finish-story')).toBeVisible();
  await expect(page.getByTestId('record-again')).toBeVisible();
  await expect(page.getByTestId('discard-story')).toBeVisible();
});

test('REC-15: web confirmation copy and sample-take reuse', { tag: ['@REC-15'], annotation: { type: 'web-limited', description: 'Keep last take is native-only; web checks the confirmation and sample reuse.' } }, async ({ page }) => {
  await sampleReview(page);
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toBe('Record again? Your last take is kept until you save a new one.');
    await dialog.accept();
  });
  await page.getByTestId('record-again').click();
  await page.getByTestId('use-sample-clip').click();
  await expect(page.getByText('Your sample Story is ready to finish.')).toBeVisible();
});

test('REC-16: upload progress and rotating lines', { tag: ['@REC-16'] }, async () => {
  test.skip(true, 'Not built: upload progress is deferred from MVP (DRIFT-08).');
});

test('REC-17: failed publish keeps the review available for retry', { tag: ['@REC-17'] }, async () => {
  test.skip(true, 'Web-limited: the hosted export omits the __DEV__ sample clip needed to create a publishable recording, so this failed-publish path cannot be reached.');
});

test('REC-18: success screen and Done action', { tag: ['@REC-18'] }, async () => {
  test.skip(true, 'Not built: success screen is deferred from MVP (DRIFT-08).');
});

test('REC-18a: successful add opens the Story Player on the selected Bookshelf', { tag: ['@REC-18a'] }, async ({ page }) => {
  await sampleReview(page);
  const storyTitle = 'Synthetic Published Story';
  await page.getByTestId('story-title-input').fill(storyTitle);
  await page.getByTestId('publish-bookshelf-picker').getByRole('checkbox').first().check();
  await page.getByTestId('finish-story').click();
  await expect(page).toHaveURL(/\/story\//);
  await expect(page.getByRole('heading', { name: storyTitle, exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: new RegExp(`^${storyTitle}, read by `) })).toBeVisible();
});

test('REC-19: durable draft remains available after reload', { tag: ['@REC-19'] }, async ({ page, gotoApp }) => {
  await sampleReview(page);
  await page.reload();
  await gotoApp('/bookshelf/bookshelf-bitsy', 'local');
  await page.getByTestId('dev-login-parent').filter({ visible: true }).first().click();
  await expect(page.getByText('Your Story is still here.')).toBeVisible();
  await expect(page.getByTestId('draft-finish')).toBeVisible();
});

test('REC-20: note label, length limit, save, and error copy are covered', { tag: ['@REC-20'] }, async ({ page, failLocalStoryNoteSave }) => {
  await sampleReview(page);

  const recipients = page.getByTestId('publish-bookshelf-picker').getByRole('checkbox');
  await recipients.first().check();
  await expect(page.getByText(apos('Note to Bitsy (optional)'))).toBeVisible();

  const extraRecipient = recipients.nth(1);
  await extraRecipient.check();
  await expect(page.getByText(apos('Note to your listener (optional)'))).toBeVisible();
  await extraRecipient.uncheck();

  const draftNote = page.getByTestId('story-note-input');
  await draftNote.fill('n'.repeat(281));
  await expect(draftNote).toHaveValue('n'.repeat(280));
  await expect(page.getByTestId('story-note-counter')).toHaveText('280/280');
  await page.getByTestId('finish-story').click();
  await expect(page).toHaveURL(/\/story\//);

  const noteInput = page.getByTestId('story-note-edit-input');
  await expect(noteInput).toBeVisible();
  await expect(page.getByText(apos('Note to your listener (optional)'))).toBeVisible();
  await noteInput.fill('Saved synthetic note');
  await page.getByTestId('save-story-note').click();
  await expect(page.getByText('Note saved')).toBeVisible();

  const failingNote = 'Synthetic note save failure';
  await failLocalStoryNoteSave(failingNote);
  await noteInput.fill(failingNote);
  await page.getByTestId('save-story-note').click();
  await expect(page.getByText(apos("We couldn't save this note. Try again."))).toBeVisible();
});

test('REC-21: non-owner cannot change a Story note', { tag: ['@REC-21'] }, async () => {
  test.fixme(true, "Vivi's PR: non-owner note feedback is not surfaced as specified.");
});

test('REC-22: hosted owner edits a published note', { tag: ['@REC-22'] }, async () => {
  test.skip(true, 'Not built: hosted published-note editing is not implemented.');
});
