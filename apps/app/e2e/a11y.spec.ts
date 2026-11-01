import { test, expect, SHELF_ID, VALID_TOKEN } from './fixtures';
import { focusPrimaryAction } from './helpers/a11y';
import { readersTestIds } from './helpers/readers-selectors';

const parentId = 'aaaaaaaa-0000-4000-8000-000000000001';
const storyId = 'eeeeeeee-0000-4000-8000-000000000131';
const readersPath = `/bookshelf/${SHELF_ID}/readers`;

async function assertVisibleControlsHaveNames(page: import('@playwright/test').Page) {
  const controls = [
    page.getByRole('button'),
    page.getByRole('link'),
    page.getByRole('textbox'),
    page.getByRole('checkbox'),
    page.getByRole('radio'),
  ];
  for (const group of controls) {
    for (const control of await group.all()) {
      if (await control.isVisible()) await expect(control).toHaveAccessibleName(/\S/);
    }
  }
}

test('A11Y-01: interactive controls and the Story video have accessible names and roles', { tag: ['@A11Y-01', '@layout'] }, async ({ mock, page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp(`${readersPath}/invite`);
  await assertVisibleControlsHaveNames(page);
  await expect(page.getByRole('textbox', { name: /email/i })).toBeVisible();

  mock.stories = [{ id: storyId, bookshelf_id: SHELF_ID, created_by: parentId, story_type: 'personal', title: 'A Synthetic Story', author: null, prompt: null, created_at: '2026-09-03T12:00:00.000Z', media_paths: ['qa.webm'], media_provider: 'storage' }];
  await gotoApp(`/story/${storyId}?bookshelfId=${SHELF_ID}`);
  await assertVisibleControlsHaveNames(page);
  await expect(page.getByRole('group', { name: 'A Synthetic Story, read by Parent Synthetic' })).toBeVisible();
});

test('A11Y-02: visible tap targets meet forty-four CSS pixels', {
  tag: ['@A11Y-02', '@layout'],
  annotation: { type: 'app-bug', description: 'The default native-stack Readers and Invite header Back button is 30×30 CSS pixels.' },
}, async ({ page, loginAs, gotoApp, checkA11y }) => {
  await loginAs('parent');
  await gotoApp(`${readersPath}/invite`);
  const back = page.getByRole('button', { name: /back/i }).first();
  await expect(back).toBeVisible();
  const box = await back.boundingBox();
  expect(box).not.toBeNull();
  test.fail(box?.width === 30 && box.height === 30, 'Known app bug: the default native-stack header Back button on Readers and Invite is 30×30 CSS pixels.');
  await checkA11y({ excludeAccessibleNames: [/back/i] });
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
});

test('A11Y-03: key screens have no horizontal overflow at each viewport', { tag: ['@A11Y-03', '@layout'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  for (const path of ['/', `/bookshelf/${SHELF_ID}`, readersPath, `${readersPath}/invite`, `/record?bookshelfId=${SHELF_ID}`]) {
    await gotoApp(path);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test('A11Y-04: keyboard reaches primary actions and cannot focus covered video', { tag: ['@A11Y-04', '@layout'] }, async ({ page, loginAs, prepareInvitation, gotoApp }) => {
  await loginAs('parent');
  await gotoApp(`${readersPath}/invite`);
  await page.getByTestId(readersTestIds.readerEmail).fill('friend.qa@example.com');
  const send = page.getByTestId(readersTestIds.sendReaderInvitation);
  await focusPrimaryAction(page, send);
  await expect(send).toBeFocused();

  await loginAs('reader');
  await prepareInvitation(VALID_TOKEN);
  await gotoApp(`/auth/callback#token=${VALID_TOKEN}`);
  const accept = page.getByRole('button', { name: 'Accept Invitation' });
  await expect(accept).toBeVisible();
  await focusPrimaryAction(page, accept);
  await expect(accept).toBeFocused();

  await gotoApp('/', 'local');
  await page.getByTestId('dev-login-parent').filter({ visible: true }).first().click();
  await page.locator('a[href="/bookshelf/bookshelf-bitsy"]').click();
  await page.locator('a[href^="/story/story-when-grandma-was-little"]').click();
  const play = page.getByRole('button', { name: /Play .*read by Grandma/ });
  await focusPrimaryAction(page, play);
  await expect(play).toBeFocused();
  const video = page.locator('video').first();
  await expect.poll(() => video.getAttribute('tabindex')).toBe('-1');
  await page.keyboard.press('Tab');
  await expect(video).not.toBeFocused();
});

test('ORI-01: Bookshelf is usable in portrait and landscape layouts', { tag: ['@ORI-01', '@layout'] }, async ({ page, gotoApp }) => {
  await gotoApp('/bookshelf/bookshelf-bitsy', 'local');
  await page.getByTestId('dev-login-parent').filter({ visible: true }).first().click();
  await expect(page.getByText('Stories from loved ones', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  expect(viewport!.width === 844 ? viewport!.width > viewport!.height : viewport!.height > viewport!.width).toBe(true);
});

test('ORI-02: active native recording locks orientation, then unlocks', { tag: ['@ORI-02'] }, async () => {
  test.skip(true, 'Web-limited: orientation lock requires an active native camera take; web never mounts the recorder.');
});

test('ORI-03: portrait Book Reading shows a dismissible landscape tip', { tag: ['@ORI-03'] }, async () => {
  test.skip(true, 'Web-limited: the orientation tip is inside the native camera recorder and is not reachable on web.');
});
