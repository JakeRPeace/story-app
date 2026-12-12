import { test, expect } from './fixtures';

test('Welcome account access stays usable with reduced motion and large text', {
  tag: ['@layout'],
}, async ({ page, gotoApp }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  await gotoApp('/');

  const create = page.getByRole('button', { name: 'Create an Account' });
  const login = page.getByRole('button', { name: 'Log In', exact: true });
  await expect(create).toBeVisible();
  await expect(login).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // RN Web emits pixel-sized text, so scale each rendered text element's actual
  // computed size instead of changing the root font size (which those styles ignore).
  const enlargeText = async () => page.evaluate(() => {
    for (const element of document.querySelectorAll<HTMLElement>('*')) {
      const fontSize = Number.parseFloat(getComputedStyle(element).fontSize);
      if (Number.isFinite(fontSize) && fontSize > 0) {
        element.style.setProperty('font-size', `${fontSize * 1.5}px`, 'important');
      }
    }
  });
  await enlargeText();
  await create.click();
  await expect(page.getByRole('heading', { name: 'Create an Account' })).toBeVisible();
  await enlargeText();
  await expect(page.getByRole('textbox', { name: 'Email address' })).toBeVisible();
  const back = page.getByTestId('auth-back-button');
  await expect(back).toBeVisible();
  await back.focus();
  await expect(back).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await back.click();
  await expect(create).toBeVisible();

  await login.click();
  await expect(page.getByRole('heading', { name: 'Log In', exact: true })).toBeVisible();
  await enlargeText();
  await expect(page.getByRole('textbox', { name: 'Email address' })).toBeVisible();
  await expect(page.getByTestId('auth-back-button')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Recheck at a representative landscape phone viewport with the same text and motion settings.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('textbox', { name: 'Email address' }).fill('family.qa@example.com');
  for (const control of [page.getByTestId('auth-back-button'), page.getByRole('button', { name: 'Send sign-in link' }), page.getByRole('button', { name: 'Create an Account instead' })]) {
    await expect(control).toBeVisible();
    await expect(control).toBeEnabled();
    await control.scrollIntoViewIfNeeded();
    await control.focus();
    await expect(control).toBeFocused();
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(844);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(390);
  }
});
