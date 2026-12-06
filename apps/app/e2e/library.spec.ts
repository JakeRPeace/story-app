import { test, expect, SHELF_ID } from './fixtures';
import { apos } from './helpers/text';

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

test('LIB-03: Parent Bookshelf rows show Story and Reader counts', { tag: ['@LIB-03'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp('/', 'hosted-on');

  const bookshelfRow = page.getByRole('link', { name: apos("Test Child A's Bookshelf, 0 Stories, 1 Reader", { exact: true }) });
  await expect(bookshelfRow).toBeVisible();
  await expect(bookshelfRow.getByText('0 Stories · 1 Reader', { exact: true })).toBeVisible();
});

test('LIB-04: Parent can open Add a Child from Your Library', { tag: ['@LIB-04', '@layout'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp('/');
  await page.getByTestId('library-add-child').click();
  await expect(page.getByRole('heading', { name: 'Who is this Bookshelf for?' })).toBeVisible();
});

test('LIB-05: child name is required and avatar can be skipped', { tag: ['@LIB-05', '@layout'] }, async ({ page, loginAs, gotoApp, mock }) => {
  await loginAs('parent');
  await gotoApp('/child/new');
  const create = page.getByTestId('create-child-bookshelf');
  await expect(page.getByRole('heading', { name: 'Who is this Bookshelf for?' })).toBeVisible();
  await expect(page.getByText('You can skip this and use initials.')).toBeVisible();
  await expect(create).toBeDisabled();
  await page.getByTestId('new-child-name').fill('Test Child C');
  await expect(create).toBeEnabled();
  await create.click();
  await expect(page.getByRole('heading', { name: apos("Test Child C's Bookshelf is ready. ❤️", { exact: true }) })).toBeVisible();
  const createRequest = mock.requests.find((request) => new URL(request.url).pathname === '/rest/v1/rpc/create_child_bookshelf');
  expect(createRequest).toBeDefined();
  expect(JSON.parse(createRequest!.body)).toMatchObject({ target_child_name: 'Test Child C', target_avatar_key: null });
  const doThisLater = page.getByTestId('defer-child-setup');
  await expect(doThisLater).toBeEnabled();
  await doThisLater.click();
  const serverCreatedChildRow = page.getByRole('link', {
    name: /^Server Created Child’s Bookshelf, \d+ Stor(?:y|ies), \d+ Readers?$/,
  });
  await expect(serverCreatedChildRow).toHaveCount(1);
  await expect(serverCreatedChildRow).toBeVisible();
});

test('LIB-06: Bookshelf header shows the child name and selected tagline', { tag: ['@LIB-06', '@layout'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByRole('heading', { name: apos("Test Child A's Bookshelf", { exact: true }) })).toBeVisible();
  await expect(page.getByText('Stories from loved ones', { exact: true }).filter({ visible: true }).first()).toBeVisible();
});

test('LIB-06 (spec flagged item F7): signed-in unknown Bookshelf shows not-found', { tag: ['@LIB-06'] }, async () => {
  test.fixme(true, "Vivi's PR: unknown Bookshelf while signed in should show not-found.");
});

test('LIB-07: Parent sees the Readers entry as a link; Reader does not', { tag: ['@LIB-07'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  const readersLink = page.getByRole('link', { name: 'Readers', exact: true });
  await expect(readersLink).toBeVisible();
  await expect(readersLink).toHaveAttribute('href', `/bookshelf/${SHELF_ID}/readers`);
  await loginAs('reader');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByRole('link', { name: 'Readers', exact: true })).toHaveCount(0);
});

test('LIB-08: Story cards show title, reader, date, and newest-first order', { tag: ['@LIB-08', '@layout'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [
    { id: 'eeeeeeee-0000-4000-8000-000000000081', bookshelf_id: SHELF_ID, created_by: 'aaaaaaaa-0000-4000-8000-000000000001', story_type: 'personal', title: 'Older Synthetic Story', author: null, prompt: null, created_at: '2026-09-01T12:00:00.000Z' },
    { id: 'eeeeeeee-0000-4000-8000-000000000082', bookshelf_id: SHELF_ID, created_by: 'aaaaaaaa-0000-4000-8000-000000000001', story_type: 'personal', title: 'Newest Synthetic Story', author: null, prompt: null, created_at: '2026-09-03T12:00:00.000Z' },
    { id: 'eeeeeeee-0000-4000-8000-000000000083', bookshelf_id: SHELF_ID, created_by: 'aaaaaaaa-0000-4000-8000-000000000001', story_type: 'personal', title: 'Middle Synthetic Story', author: null, prompt: null, created_at: '2026-09-02T12:00:00.000Z' },
  ];
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  const cards = page.getByRole('link', { name: /Synthetic Story, read by Parent Synthetic/i });
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toContainText('Newest Synthetic Story');
  await expect(cards.nth(0)).toContainText('2026');
  await expect(cards.nth(1)).toContainText('Middle Synthetic Story');
  await expect(cards.nth(2)).toContainText('Older Synthetic Story');
});

test('LIB-09: Parent and Reader see their Bookshelf-specific Story actions', { tag: ['@LIB-09'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [
    { id: 'eeeeeeee-0000-4000-8000-000000000089', bookshelf_id: SHELF_ID, created_by: 'aaaaaaaa-0000-4000-8000-000000000001', story_type: 'personal', title: 'Parent Synthetic Story', author: null, prompt: null, created_at: '2026-09-03T12:00:00.000Z' },
  ];
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByRole('link', { name: '+ Add a Story' })).toBeVisible();
  mock.stories = [];
  mock.stories = mock.stories.map((story) => ({ ...story, created_by: 'bbbbbbbb-0000-4000-8000-000000000002' }));
  await loginAs('reader');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByRole('button', { name: 'Record a Story' })).toBeVisible();
});

test('LIB-10: Reader sees only Stories they created', { tag: ['@LIB-10'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [
    { id: 'eeeeeeee-0000-4000-8000-000000000091', bookshelf_id: SHELF_ID, created_by: 'bbbbbbbb-0000-4000-8000-000000000002', story_type: 'personal', title: 'Reader Synthetic Story', author: null, prompt: null, created_at: '2026-09-02T12:00:00.000Z' },
    { id: 'eeeeeeee-0000-4000-8000-000000000092', bookshelf_id: SHELF_ID, created_by: 'aaaaaaaa-0000-4000-8000-000000000001', story_type: 'personal', title: 'Parent Synthetic Story', author: null, prompt: null, created_at: '2026-09-01T12:00:00.000Z' },
  ];
  await loginAs('reader');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByRole('heading', { name: 'Stories for Test Child A', exact: true })).toBeVisible();
  await expect(page.getByText('Your Stories')).toHaveCount(0);
  await expect(page.getByText('Stories from loved ones', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Reader Synthetic Story', { exact: true })).toBeVisible();
  await expect(page.getByText('Parent Synthetic Story', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Read by /i)).toHaveCount(0);
});

test('LIB-10a: Reader Library groups Stories by child without Read by', { tag: ['@LIB-10a', '@layout'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [
    { id: 'eeeeeeee-0000-4000-8000-000000000093', bookshelf_id: SHELF_ID, created_by: 'bbbbbbbb-0000-4000-8000-000000000002', story_type: 'personal', title: 'Reader Library Synthetic Story', author: null, prompt: null, created_at: '2026-09-04T12:00:00.000Z' },
  ];
  await loginAs('reader');
  await gotoApp('/');
  await expect(page.getByTestId('reader-library-by-child')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Stories for Test Child A', exact: true })).toBeVisible();
  await expect(page.getByText('Stories from loved ones', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Reader Library Synthetic Story', { exact: true })).toBeVisible();
  await expect(page.getByText(/Read by /i)).toHaveCount(0);
  await expect(page.getByTestId('library-record-story')).toBeVisible();
});

test('LIB-10a (local): demo Reader Library keeps a heading per child', { tag: ['@LIB-10a', '@layout'] }, async ({ page, gotoApp }) => {
  await gotoApp('/', 'local');
  await page.getByTestId('dev-login-reader').click();
  await expect(page.getByTestId('reader-library-by-child')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Stories for Bitsy', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Stories for Sample Child B', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Stories for Wren', exact: true })).toBeVisible();
  await expect(page.getByText('Stories from loved ones', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Read by /i)).toHaveCount(0);
  await expect(page.getByTestId('library-record-story')).toBeVisible();
});

test('LIB-10b: Parent Bookshelf still shows Read by on Story cards', { tag: ['@LIB-10b'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [
    { id: 'eeeeeeee-0000-4000-8000-000000000094', bookshelf_id: SHELF_ID, created_by: 'aaaaaaaa-0000-4000-8000-000000000001', story_type: 'personal', title: 'Parent Attribution Synthetic Story', author: null, prompt: null, created_at: '2026-09-05T12:00:00.000Z' },
  ];
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByRole('heading', { name: apos("Test Child A's Bookshelf", { exact: true }) })).toBeVisible();
  await expect(page.getByText('Stories from loved ones', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Parent Attribution Synthetic Story, read by Parent Synthetic/i })).toBeVisible();
});

test('LIB-11: Parent empty Bookshelf shows first-Story and invite actions', { tag: ['@LIB-11'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [];
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByText(apos("Test Child A's Bookshelf is waiting for its first Story. ❤️", { exact: true }))).toBeVisible();
  await expect(page.getByText('Start with a Story of your own, or invite someone special to read to Test Child A.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Your First Story' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Invite Someone to Read to Test Child A' })).toBeVisible();
});

test('LIB-12: Reader empty Bookshelf offers its own Story action', { tag: ['@LIB-12'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [];
  await loginAs('reader');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByText('A Story from you would make this Bookshelf even more special. ❤️')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record a Story' }).first()).toBeVisible();
});

test('LIB-13: hosted Parent restore timing and local restore error', { tag: ['@LIB-13'] }, async () => {
  test.fixme(true, 'Awaiting Jake: restore is offered only immediately after removal despite the 30-day copy, and restore errors in local mode.');
});

test('LIB-13: owner Parent gets Delete for their own Story', { tag: ['@LIB-13'] }, async ({ mock, page, loginAs, gotoApp }) => {
  const storyId = 'eeeeeeee-0000-4000-8000-000000000139';
  mock.stories = [{
    id: storyId,
    bookshelf_id: SHELF_ID,
    created_by: 'aaaaaaaa-0000-4000-8000-000000000001',
    story_type: 'personal',
    title: 'Parent-created Synthetic Story',
    author: null,
    prompt: null,
    created_at: '2026-09-03T12:00:00.000Z',
  }];
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await page.getByText('Parent-created Synthetic Story', { exact: true }).click();

  const deleteButton = page.getByTestId('remove-story');
  await expect(deleteButton).toHaveText('Delete Story');
  await expect(deleteButton).toHaveAttribute('aria-label', 'Delete Parent-created Synthetic Story');
  await deleteButton.click();
  await expect(page.getByRole('heading', { name: 'Delete “Parent-created Synthetic Story”?', exact: true })).toBeVisible();
  await expect(page.getByTestId('story-delete-confirm-delete')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove from this Bookshelf' })).toHaveCount(0);
});

test('LIB-14: Reader Recently Deleted list and restore', { tag: ['@LIB-14'] }, async ({ mock, page, loginAs, gotoApp }) => {
  const storyId = 'eeeeeeee-0000-4000-8000-000000000140';
  const title = 'Reader-owned Synthetic Story';
  mock.stories = [{
    id: storyId,
    bookshelf_id: SHELF_ID,
    created_by: 'bbbbbbbb-0000-4000-8000-000000000002',
    story_type: 'personal',
    title,
    author: null,
    prompt: null,
    created_at: '2026-09-03T12:00:00.000Z',
    media_paths: ['qa-synthetic.webm'],
    media_provider: 'storage',
  }];
  mock.deletedListFailureCount = 1;
  mock.storyDeleteDelayMs = 150;
  await loginAs('reader');
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await page.getByText(title, { exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();

  await page.getByTestId('remove-story').click();
  await expect(page.getByRole('heading', { name: `Delete “${title}”?`, exact: true })).toBeVisible();
  await page.getByTestId('story-delete-confirm-cancel').click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await expect(page.getByTestId('story-delete-confirm-delete')).toHaveCount(0);

  await page.getByTestId('remove-story').click();
  await page.getByTestId('story-delete-confirm-delete').click();
  await expect(page.getByTestId('remove-story')).toHaveText('Deleting…');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('We couldn’t load Recently Deleted Stories.', { exact: true })).toBeVisible();
  const retry = page.getByTestId('library-recently-deleted-retry');
  await expect(retry).toHaveText('Try Again');
  await retry.click();

  await expect(page.getByText('Recently Deleted', { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(page.getByText(title, { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(page.getByText('30 days left', { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: `Restore ${title}, 30 days left`, exact: true })).toBeVisible();
  const restoreId = `library-recently-deleted-restore-${storyId}`;
  await expect(page.getByTestId(restoreId)).toHaveText('Restore');
  await page.getByTestId(restoreId).click();
  await expect(page.getByText('Recently Deleted', { exact: true }).filter({ visible: true })).toHaveCount(0);

  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});

test('LIB-14a: hosted Reader restore timing after deletion', { tag: ['@LIB-14a'] }, async () => {
  test.fixme(true, 'Post-#79 follow-up: the hosted 30-day restore cutoff still needs a clocked e2e assertion.');
});

test('LIB-15: Parent notification offers read and tap-through actions', { tag: ['@LIB-15'] }, async () => {
  test.skip(true, 'Not built: Parent notifications are deferred from MVP (DRIFT-13).');
});

test('LIB-16: unknown route shows curly-apostrophe not-found copy', { tag: ['@LIB-16'] }, async ({ page, gotoApp }) => {
  await gotoApp('/no-such-route');
  await expect(page.getByRole('heading', { name: apos("We couldn't find this page.") })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to Your Library' })).toHaveAttribute('href', '/');
});
