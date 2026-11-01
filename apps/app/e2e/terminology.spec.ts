import { test, expect, SHELF_ID } from './fixtures';

const storyId = 'eeeeeeee-0000-4000-8000-000000000121';

test('TRM-01: Library appears only as Your Library', { tag: ['@TRM-01'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  for (const path of ['/', `/bookshelf/${SHELF_ID}`, `/story/${storyId}?bookshelfId=${SHELF_ID}`]) {
    await gotoApp(path);
    const text = await page.locator('body').innerText();
    expect(text.replaceAll('Your Library', '')).not.toMatch(/\bLibrary\b/);
  }
});

test('TRM-02: customer-facing screens avoid videos, files, uploads, and content', { tag: ['@TRM-02'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  for (const path of ['/', `/bookshelf/${SHELF_ID}`, `/record?bookshelfId=${SHELF_ID}`, `/story/${storyId}?bookshelfId=${SHELF_ID}`]) {
    await gotoApp(path);
    await expect(page.locator('body')).not.toContainText(/\b(?:videos|files|uploads|content)\b/i);
  }
});

test('TRM-03: Your Library and Bookshelf share the selected tagline', { tag: ['@TRM-03'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp('/');
  await expect(page.getByText('Stories from loved ones', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await gotoApp(`/bookshelf/${SHELF_ID}`);
  await expect(page.getByText('Stories from loved ones', { exact: true }).filter({ visible: true }).first()).toBeVisible();
});

test('TRM-04: invitation copy says read to the child, not read for the child', { tag: ['@TRM-04'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp(`/bookshelf/${SHELF_ID}/readers/invite`);
  await expect(page.locator('body')).not.toContainText(/\bread for\b/i);
  await expect(page.getByText(/read a Story to Test Child A/i)).toBeVisible();
});

test('TRM-05: product nouns follow an agreed capitalization rule', { tag: ['@TRM-05'] }, async () => {
  test.fixme(true, 'Garnet: the capitalization rule for product nouns is not defined.');
});

test('TRM-06: example names stay out of synthetic customer-facing copy', { tag: ['@TRM-06'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp(`/record?bookshelfId=${SHELF_ID}`);
  await expect(page.locator('body')).not.toContainText(/\b(?:Bitsy|Jack|Grandma)\b/);
});
