import { test, expect, SHELF_ID, type Page } from './fixtures';
import { apos } from './helpers/text';

const readerId = 'bbbbbbbb-0000-4000-8000-000000000002';
const parentId = 'aaaaaaaa-0000-4000-8000-000000000001';
const storyId = 'eeeeeeee-0000-4000-8000-000000000101';
const otherStoryId = 'eeeeeeee-0000-4000-8000-000000000102';

function hostedStories() {
  return [
    { id: storyId, bookshelf_id: SHELF_ID, created_by: readerId, story_type: 'personal', title: 'A Synthetic Story', author: null, prompt: null, created_at: '2026-09-03T12:00:00.000Z', media_paths: ['qa.webm'], media_provider: 'storage' },
    { id: otherStoryId, bookshelf_id: SHELF_ID, created_by: readerId, story_type: 'personal', title: 'Another Synthetic Story', author: null, prompt: null, created_at: '2026-09-02T12:00:00.000Z', media_paths: ['qa.webm'], media_provider: 'storage' },
  ];
}

type GotoApp = (path: string, variant?: 'local' | 'hosted-on' | 'hosted-off') => Promise<void>;

async function signInLocalReader(page: Page, gotoApp: GotoApp) {
  await gotoApp('/', 'local');
  await page.getByTestId('dev-login-reader').click();
}

async function openSampleReview(page: Page, gotoApp: GotoApp) {
  await signInLocalReader(page, gotoApp);
  await page.getByRole('link', { name: 'Record a Story' }).click();
  await page.getByTestId('choose-personal-story').click();
  await page.getByTestId('continue-personal-selection').click();
  await page.getByTestId('use-sample-clip').click();
  await expect(page.getByTestId('finish-story')).toBeVisible();
}

async function openLocalStory(page: Page, gotoApp: GotoApp, role: 'reader' | 'parent', storyPath: string) {
  await gotoApp('/', 'local');
  await page.getByTestId(`dev-login-${role}`).click();
  await page.locator('a[href="/bookshelf/bookshelf-bitsy"]').click();
  await page.locator(`a[href^="${storyPath}"]`).click();
}

test('PLY-01: playback reaches Up Next with next-Story actions', { tag: ['@PLY-01', '@layout'] }, async ({ page, gotoApp }) => {
  await openLocalStory(page, gotoApp, 'parent', '/story/story-peter-rabbit?bookshelfId=bookshelf-bitsy');
  await page.getByRole('button', { name: /Play .*read by Grandma/ }).click();
  const video = page.locator('video').first();
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).duration)).toBeGreaterThan(0);
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).paused)).toBe(false);
  await video.evaluate((element) => element.dispatchEvent(new Event('ended')));
  await expect(page.getByRole('heading', { name: 'Up Next' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Play Next Story: The Velveteen Rabbit, read by Aunt Sarah' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to Bookshelf' })).toBeVisible();
});

test('PLY-02: last Story reaches The End with replay actions', { tag: ['@PLY-02'] }, async ({ page, gotoApp }) => {
  await openLocalStory(page, gotoApp, 'parent', '/story/story-velveteen-rabbit?bookshelfId=bookshelf-bitsy');
  await page.getByRole('button', { name: /Play .*read by Aunt Sarah/ }).click();
  const video = page.locator('video').first();
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).duration)).toBeGreaterThan(0);
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).paused)).toBe(false);
  await video.evaluate((element) => element.dispatchEvent(new Event('ended')));
  await expect(page.getByRole('heading', { name: 'The End', exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Watch Again' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to Bookshelf' })).toBeVisible();
});

test('PLY-03: unavailable hosted media shows error and retry', { tag: ['@PLY-03'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = hostedStories();
  await loginAs('reader');
  await gotoApp(`/story/${storyId}?bookshelfId=${SHELF_ID}`);
  await expect(page.getByText(apos("We couldn't play this Story right now."))).toBeVisible();
  await expect(page.getByText('Check your connection and try again.')).toBeVisible();
  const signingCalls = () => mock.requests.filter((request) => request.url.endsWith('/storage/v1/object/sign/story-media')).length;
  const beforeRetry = signingCalls();
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect.poll(signingCalls).toBeGreaterThan(beforeRetry);
});

test('PLY-04: well-formed unknown hosted Story shows the not-found state', { tag: ['@PLY-04'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [];
  await loginAs('reader');
  await gotoApp(`/story/00000000-0000-4000-8000-000000000099?bookshelfId=${SHELF_ID}`);
  await expect(page.getByRole('heading', { name: apos("We couldn't find this Story.") })).toBeVisible();
  await expect(page.getByText('It may have been removed from this Bookshelf.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to Bookshelf' })).toBeVisible();
});

test('PLY-04 (spec flagged item F7): malformed Supabase Story ID shows not-found', { tag: ['@PLY-04'] }, async () => {
  test.fixme(true, "Vivi's PR: malformed Story ID on Supabase should show not-found.");
});

test('PLY-05: Play starts the Story; pause and resume keep the player in place', { tag: ['@PLY-05', '@layout'] }, async ({ page, gotoApp }) => {
  await openLocalStory(page, gotoApp, 'parent', '/story/story-when-grandma-was-little?bookshelfId=bookshelf-bitsy');
  const play = page.getByRole('button', { name: /Play .*read by Grandma/ });
  await expect(play).toBeVisible();
  await play.click();
  const video = page.locator('video').first();
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).paused)).toBe(false);
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).controls)).toBe(true);
  const timeAtPause = await video.evaluate((element) => {
    const player = element as HTMLVideoElement;
    player.pause();
    return player.currentTime;
  });
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).paused)).toBe(true);
  await expect(page.getByRole('button', { name: /Play .*read by Grandma/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Up Next' })).toHaveCount(0);
  await video.evaluate((element) => { void (element as HTMLVideoElement).play(); });
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).paused)).toBe(false);
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).currentTime)).toBeGreaterThanOrEqual(timeAtPause);
});

test('PLY-05 (spec flagged item F8): no-clip card has a body and one action', { tag: ['@PLY-05'] }, async () => {
  test.fixme(true, "Vivi's PR: no-clip card needs body copy and one action; assert presence only, no copy.");
});

test('TTL-01: draft review labels the optional Story title', { tag: ['@TTL-01'] }, async ({ page, gotoApp }) => {
  await openSampleReview(page, gotoApp);
  await expect(page.getByText('Story title (optional)')).toBeVisible();
  await expect(page.getByTestId('story-title-input')).toBeVisible();
});

test('TTL-02: Story title placeholder follows product copy', { tag: ['@TTL-02'] }, async ({ page, gotoApp }) => {
  await openSampleReview(page, gotoApp);
  await expect(page.getByTestId('story-title-input')).toHaveAttribute('placeholder', 'Give your Story a name');
});

test('TTL-03: title entry trims, caps length, and updates the counter', { tag: ['@TTL-03'] }, async ({ page, gotoApp }) => {
  await openSampleReview(page, gotoApp);
  const title = page.getByTestId('story-title-input');
  await title.fill('  ' + 'x'.repeat(70) + '  ');
  await expect(title).toHaveValue('  ' + 'x'.repeat(58));
  await expect(page.getByTestId('story-title-counter')).toHaveText('60/60');
  await title.fill('          ');
  await expect(title).toHaveValue('          ');
  await expect(page.getByTestId('story-title-counter')).toHaveText('10/60');
  await title.fill('  Trimmed Synthetic Title  ');
  const recipient = page.getByTestId('publish-bookshelf-picker').getByRole('checkbox').first();
  if (!(await recipient.isChecked())) await recipient.check();
  await page.getByTestId('finish-story').click();
  await expect(page.getByRole('heading', { name: 'Trimmed Synthetic Title' })).toBeVisible();
});

test('TTL-04: untitled Story uses Book, prompt, then fallback title', { tag: ['@TTL-04'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [
    { id: storyId, bookshelf_id: SHELF_ID, created_by: parentId, story_type: 'book-reading', title: null, book_title: 'A Synthetic Book', author: 'A. Writer', prompt: null, created_at: '2026-09-03T12:00:00.000Z' },
    { id: otherStoryId, bookshelf_id: SHELF_ID, created_by: parentId, story_type: 'personal', title: null, book_title: null, author: null, prompt: 'A Synthetic Prompt', created_at: '2026-09-02T12:00:00.000Z' },
    { id: 'eeeeeeee-0000-4000-8000-000000000103', bookshelf_id: SHELF_ID, created_by: parentId, story_type: 'personal', title: null, book_title: null, author: null, prompt: null, created_at: '2026-09-01T12:00:00.000Z' },
  ];
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByText('A Synthetic Book', { exact: true })).toBeVisible();
  await expect(page.getByText('A Synthetic Prompt', { exact: true })).toBeVisible();
  await expect(page.getByText('Untitled Story', { exact: true })).toBeVisible();
});

test('TTL-05: owning Reader can save and clear a published title', { tag: ['@TTL-05'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = hostedStories();
  await loginAs('reader');
  await gotoApp(`/story/${storyId}?bookshelfId=${SHELF_ID}`);
  const title = page.getByTestId('story-title-edit-input');
  await expect(title).toBeVisible();
  await title.fill('Changed Synthetic Story');
  await page.getByTestId('save-story-title').click();
  await expect.poll(() => mock.stories.find((story) => story.id === storyId)?.title).toBe('Changed Synthetic Story');
  // RN Web TextInput often ignores Playwright fill('') — select-all + Backspace clears the controlled value.
  await title.click({ clickCount: 3 });
  await page.keyboard.press('Backspace');
  await expect(title).toHaveValue('');
  await page.getByTestId('save-story-title').click();
  await expect.poll(() => mock.stories.find((story) => story.id === storyId)?.title).toBeNull();
});

test('TTL-06: published title editor is inline on the Story page', { tag: ['@TTL-06'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = hostedStories();
  await loginAs('reader');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByRole('button', { name: 'Edit title' })).toHaveCount(0);
  await page.getByRole('link', { name: /A Synthetic Story, read by Reader Synthetic/i }).click();
  const title = page.getByTestId('story-title-edit-input');
  await expect(title).toBeVisible();
  await title.fill('Edited Inline Synthetic Story');
  await page.getByTestId('save-story-title').click();
  await expect.poll(() => mock.stories.find((story) => story.id === storyId)?.title).toBe('Edited Inline Synthetic Story');
  await expect(page.getByRole('heading', { name: 'Edited Inline Synthetic Story' })).toBeVisible();
});

test('TTL-07: only the Reader who recorded a Story can edit its title', { tag: ['@TTL-07'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [
    { ...hostedStories()[0], created_by: readerId },
    { ...hostedStories()[1], id: otherStoryId, created_by: parentId, title: 'Parent Owned Synthetic Story' },
  ];
  await loginAs('parent');
  await gotoApp(`/story/${storyId}?bookshelfId=${SHELF_ID}`);
  await expect(page.getByTestId('story-title-edit-input')).toHaveCount(0);
  await gotoApp(`/story/${otherStoryId}?bookshelfId=${SHELF_ID}`);
  await expect(page.getByTestId('story-title-edit-input')).toBeVisible();
});

test('TTL-08: removed Reader loses Story access until re-invited', { tag: ['@TTL-08'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = hostedStories();
  await loginAs('reader');
  await gotoApp(`/story/${storyId}?bookshelfId=${SHELF_ID}`);
  await expect(page.getByTestId('story-title-edit-input')).toBeVisible();
  mock.readers = mock.readers.map((reader) => reader.reader_id === readerId ? { ...reader, status: 'removed' } : reader);
  await page.reload();
  await expect(page.getByRole('heading', { name: apos("We couldn't find this Story.") })).toBeVisible();
  await expect(page.getByTestId('story-title-edit-input')).toHaveCount(0);
  mock.readers = mock.readers.map((reader) => reader.reader_id === readerId ? { ...reader, status: 'active' } : reader);
  await page.reload();
  await expect(page.getByTestId('story-title-edit-input')).toBeVisible();
});
