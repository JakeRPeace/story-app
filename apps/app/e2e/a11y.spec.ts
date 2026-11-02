import { test, expect, SHELF_ID, VALID_TOKEN } from './fixtures';
import { focusPrimaryAction } from './helpers/a11y';
import { readersTestIds } from './helpers/readers-selectors';

const parentId = 'aaaaaaaa-0000-4000-8000-000000000001';
const storyId = 'eeeeeeee-0000-4000-8000-000000000131';
const readersPath = `/bookshelf/${SHELF_ID}/readers`;
const INTERACTIVE_CONTROL_SELECTOR = [
  'button', 'a[href]', 'input:not([type="hidden"])', 'select', 'textarea',
  '[role="button"]', '[role="link"]', '[role="tab"]', '[role="checkbox"]',
  '[role="switch"]', '[role="radio"]', '[role="combobox"]', '[role="searchbox"]',
  '[contenteditable="true"]',
].join(', ');

async function assertVisibleControlsHaveNames(page: import('@playwright/test').Page) {
  for (const control of await page.locator(INTERACTIVE_CONTROL_SELECTOR).all()) {
    if (await control.isVisible()) await expect(control).toHaveAccessibleName(/\S/);
  }
}

async function assertVisibleControlsMeetTapTarget(
  page: import('@playwright/test').Page,
  screen: string,
  knownGap?: { id: string; handle: import('@playwright/test').ElementHandle<Element> },
): Promise<{ width: number; height: number } | null> {
  let knownGapBox: { width: number; height: number } | null = null;
  for (const control of await page.locator(INTERACTIVE_CONTROL_SELECTOR).all()) {
    if (!await control.isVisible()) continue;
    if (await control.evaluate((element) => !!element.closest('[aria-hidden="true"], [inert]'))) continue;
    const name = await control.getAttribute('aria-label') || (await control.textContent())?.trim() || 'unnamed control';
    await expect(control).toHaveAccessibleName(/\S/);
    const box = await control.boundingBox();
    expect(box, `${screen}: visible interactive control must have a measurable tap target.`).not.toBeNull();
    if (!box) throw new Error(`${screen}: visible interactive control has no bounding box.`);
    const isKnownGap = knownGap
      ? await control.evaluate((element, known) => element === known, knownGap.handle)
      : false;
    if (knownGap && isKnownGap) {
      knownGapBox = box;
      continue;
    }
    expect(box.width, `${screen}: tap target "${name}" must be at least 44 CSS pixels wide.`).toBeGreaterThanOrEqual(44);
    expect(box.height, `${screen}: tap target "${name}" must be at least 44 CSS pixels tall.`).toBeGreaterThanOrEqual(44);
  }
  return knownGapBox;
}

test('A11Y-01: interactive controls and the Story video have accessible names and roles', { tag: ['@A11Y-01', '@layout'] }, async ({ mock, page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp(`${readersPath}/invite`);
  await expect(page.getByRole('heading', { name: /Invite a loved one to read a Story to Test Child A/ })).toBeVisible();
  await expect(page.getByTestId(readersTestIds.readerEmail)).toBeVisible();
  await assertVisibleControlsHaveNames(page);
  await expect(page.getByRole('textbox', { name: /email/i })).toBeVisible();

  mock.stories = [{ id: storyId, bookshelf_id: SHELF_ID, created_by: parentId, story_type: 'personal', title: 'A Synthetic Story', author: null, prompt: null, created_at: '2026-09-03T12:00:00.000Z', media_paths: ['qa.webm'], media_provider: 'storage' }];
  await gotoApp(`/story/${storyId}?bookshelfId=${SHELF_ID}`);
  await expect(page.getByRole('heading', { name: 'A Synthetic Story' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'A Synthetic Story, read by Parent Synthetic' })).toBeVisible();
  await assertVisibleControlsHaveNames(page);
});

test('A11Y-02: visible tap targets meet forty-four CSS pixels', {
  tag: ['@A11Y-02', '@layout'],
  annotation: { type: 'app-bug', description: 'The default native-stack Readers and Invite header Back button is 30×30 CSS pixels.' },
}, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp(`${readersPath}/invite`);
  await expect(page.getByRole('heading', { name: /Invite a loved one to read a Story to Test Child A/ })).toBeVisible();

  // This Invite form has no inline sentence links, so no controls use WCAG 2.5.8's inline-link exception.
  // The Invite screen's known 30×30 native-stack header Back link has its own size assertion below.
  const TAP_TARGET_GAP_ALLOWLIST = [{
    id: 'readers-invite-native-stack-header-back-link',
    locator: page.getByRole('link', { name: 'Readers, back', exact: true }).filter({ visible: true }),
  }] as const;
  const knownGap = TAP_TARGET_GAP_ALLOWLIST[0];
  await expect(knownGap.locator).toHaveCount(1);
  await expect(knownGap.locator).toBeVisible();
  const knownGapHandle = await knownGap.locator.elementHandle();
  expect(knownGapHandle).not.toBeNull();
  if (!knownGapHandle) throw new Error(`Allow-listed control not found: ${knownGap.id}`);

  let knownGapBox: { width: number; height: number } | null = null;
  for (const control of await page.locator(INTERACTIVE_CONTROL_SELECTOR).all()) {
    if (!await control.isVisible()) continue;
    await expect(control).toHaveAccessibleName(/\S/);
    const box = await control.boundingBox();
    expect(box, 'Visible interactive control must have a measurable tap target.').not.toBeNull();
    if (!box) throw new Error('Visible interactive control has no bounding box.');

    const isKnownGap = await control.evaluate((element, known) => element === known, knownGapHandle);
    if (isKnownGap) {
      knownGapBox = box;
      continue;
    }
    const name = await control.getAttribute('aria-label') || (await control.textContent())?.trim() || 'unnamed control';
    expect(box.width, `Tap target "${name}" must be at least 44 CSS pixels wide.`).toBeGreaterThanOrEqual(44);
    expect(box.height, `Tap target "${name}" must be at least 44 CSS pixels tall.`).toBeGreaterThanOrEqual(44);
  }

  expect(knownGapBox, `Allow-listed control was not included in ${knownGap.id}.`).not.toBeNull();
  if (!knownGapBox) throw new Error(`Allow-listed control was not measured: ${knownGap.id}`);
  const knownGapIsUndersized = knownGapBox.width < 44 || knownGapBox.height < 44;
  test.fail(knownGapIsUndersized, 'Known app bug: the default native-stack header Back button on Readers and Invite is 30×30 CSS pixels.');
  expect(knownGapBox.width, `${knownGap.id} must be at least 44 CSS pixels wide.`).toBeGreaterThanOrEqual(44);
  expect(knownGapBox.height, `${knownGap.id} must be at least 44 CSS pixels tall.`).toBeGreaterThanOrEqual(44);
});

test('A11Y-02: Bookshelf, Story Player, Your Library, Readers, and Delete confirm tap targets', {
  tag: ['@A11Y-02', '@layout'],
}, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [{
    id: storyId,
    bookshelf_id: SHELF_ID,
    created_by: parentId,
    story_type: 'personal',
    title: 'A11Y Synthetic Story',
    author: null,
    prompt: null,
    created_at: '2026-09-03T12:00:00.000Z',
    media_paths: ['qa-synthetic.webm'],
    media_provider: 'storage',
  }];
  await loginAs('parent');

  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByText('A11Y Synthetic Story', { exact: true })).toBeVisible();
  await assertVisibleControlsMeetTapTarget(page, 'Bookshelf with Story card');
  await page.getByText('A11Y Synthetic Story', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'A11Y Synthetic Story', exact: true })).toBeVisible();
  await assertVisibleControlsMeetTapTarget(page, 'Story Player');

  await page.getByTestId('remove-story').click();
  await expect(page.getByRole('heading', { name: 'Delete “A11Y Synthetic Story”?', exact: true })).toBeVisible();
  await assertVisibleControlsMeetTapTarget(page, 'Delete confirmation');

  await gotoApp('/');
  await expect(page.getByRole('heading', { name: 'Your Library', exact: true })).toBeVisible();
  await assertVisibleControlsMeetTapTarget(page, 'Your Library');

  await gotoApp(readersPath);
  await expect(page.getByRole('heading', { name: 'Readers', exact: true }).first()).toBeVisible();
  const readersBack = {
    id: 'readers-native-stack-bookshelf-back-link',
    locator: page.getByRole('link', { name: 'Bookshelf, back', exact: true }).filter({ visible: true }),
  };
  await expect(readersBack.locator).toHaveCount(1);
  await expect(readersBack.locator).toBeVisible();
  const readersBackHandle = await readersBack.locator.elementHandle();
  expect(readersBackHandle).not.toBeNull();
  if (!readersBackHandle) throw new Error(`Allow-listed control not found: ${readersBack.id}`);
  const readersBackBox = await assertVisibleControlsMeetTapTarget(page, 'Readers', {
    id: readersBack.id,
    handle: readersBackHandle,
  });
  expect(readersBackBox, `Allow-listed control was not included in ${readersBack.id}.`).not.toBeNull();
  if (!readersBackBox) throw new Error(`Allow-listed control was not measured: ${readersBack.id}`);
  const readersBackIsUndersized = readersBackBox.width < 44 || readersBackBox.height < 44;
  test.fail(readersBackIsUndersized, 'Known app bug: the native-stack Bookshelf Back link on Readers is 30×30 CSS pixels.');
  expect(readersBackBox.width, `${readersBack.id} must be at least 44 CSS pixels wide.`).toBeGreaterThanOrEqual(44);
  expect(readersBackBox.height, `${readersBack.id} must be at least 44 CSS pixels tall.`).toBeGreaterThanOrEqual(44);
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
