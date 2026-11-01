import { expect, type Locator, type Page } from '@playwright/test';

export type A11yOptions = {
  excludeTargetTestIds?: readonly string[];
  excludeAccessibleNames?: readonly RegExp[];
};

/** Check accessible names, touch target sizes, and horizontal overflow on a screen. */
export async function checkA11y(page: Page, options: A11yOptions = {}): Promise<void> {
  const controls = page.getByRole('button').or(page.getByRole('link'));

  for (const control of await controls.all()) {
    if (!await control.isVisible()) continue;
    const testId = await control.getAttribute('data-testid');
    if (testId && options.excludeTargetTestIds?.includes(testId)) continue;
    const accessibleName = await control.getAttribute('aria-label') || await control.textContent() || '';
    if (options.excludeAccessibleNames?.some((pattern) => pattern.test(accessibleName))) continue;

    await expect.soft(control).toHaveAccessibleName(/\S/);
    const box = await control.boundingBox();
    expect.soft(box && box.width >= 44 && box.height >= 44, `Tap target "${accessibleName.trim()}" must be at least 44×44 CSS pixels.`).toBeTruthy();
  }

  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
}

/** Tab through a bounded number of controls until the intended primary action receives focus. */
export async function focusPrimaryAction(page: Page, action: Locator, maxTabs = 40): Promise<void> {
  for (let index = 0; index < maxTabs; index += 1) {
    if (await action.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(action).toBeFocused();
}
