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
  for (const path of ['/', `/bookshelf/${SHELF_ID}`, `/record?bookshelfId=${SHELF_ID}`, `/story/${storyId}?bookshelfId=${SHELF_ID}`, `/bookshelf/${SHELF_ID}/readers`, `/bookshelf/${SHELF_ID}/readers/invite`]) {
    await gotoApp(path);
    const visibleText = await page.locator('body').innerText();
    expect(visibleText).not.toMatch(/\b(?:videos?|files?|uploads?|contents?)\b/i);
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

test('TRM-05: product nouns follow the capitalization rule', { tag: ['@TRM-05', '@layout'] }, async ({ mock, page, loginAs, gotoApp }) => {
  mock.stories = [{
    id: storyId,
    bookshelf_id: SHELF_ID,
    created_by: 'aaaaaaaa-0000-4000-8000-000000000001',
    story_type: 'personal',
    title: 'Synthetic Story Title',
    author: null,
    prompt: null,
    created_at: '2026-09-03T12:00:00.000Z',
  }];
  const screens: Array<{ route: string; text: string }> = [];
  const recordVisibleText = async (route: string) => {
    screens.push({ route, text: await page.locator('body').innerText() });
  };
  const captureHostedScreen = async (path: string, route: string, ready: () => Promise<void>) => {
    await loginAs('parent');
    await gotoApp(path);
    await ready();
    await recordVisibleText(route);
  };
  const startLocalRecording = async () => {
    await gotoApp('/', 'local');
    await page.getByTestId('dev-login-parent').click();
    await page.getByTestId('library-record-story').click();
    await expect(page.getByTestId('choose-book-reading').filter({ visible: true }).first()).toBeVisible();
  };
  const captureLocalRecordScreen = async (route: string, prepare?: () => Promise<void>) => {
    await startLocalRecording();
    await prepare?.();
    await recordVisibleText(route);
  };

  await captureHostedScreen('/', '/', async () => {
    await expect(page.getByTestId('library-record-story').filter({ visible: true }).first()).toBeVisible();
  });
  await captureHostedScreen(`/bookshelf/${SHELF_ID}`, `/bookshelf/${SHELF_ID}`, async () => {
    await expect(page.getByText('Stories from loved ones', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  });
  await captureLocalRecordScreen('/record (type selection)');
  await captureLocalRecordScreen('/record (public-domain search)', async () => {
    await page.getByTestId('choose-book-reading').click();
    await expect(page.getByTestId('public-domain-book-search').filter({ visible: true }).first()).toBeVisible();
  });
  await captureLocalRecordScreen('/record (empty public-domain search)', async () => {
    await page.getByTestId('choose-book-reading').click();
    const search = page.getByTestId('public-domain-book-search');
    await expect(search.filter({ visible: true }).first()).toBeVisible();
    await search.fill('no curated match');
    await expect(page.getByTestId('book-search-empty').filter({ visible: true }).first()).toBeVisible();
  });
  await captureLocalRecordScreen('/record (manual book entry)', async () => {
    await page.getByTestId('choose-book-reading').click();
    await page.getByTestId('open-manual-book-entry').click();
    await expect(page.getByTestId('manual-book-title').filter({ visible: true }).first()).toBeVisible();
  });
  await captureLocalRecordScreen('/record (personal selection)', async () => {
    await page.getByTestId('choose-personal-story').click();
    await expect(page.getByTestId('continue-personal-selection').filter({ visible: true }).first()).toBeVisible();
  });
  await captureLocalRecordScreen('/record (draft review)', async () => {
    await page.getByTestId('choose-personal-story').click();
    await page.getByTestId('continue-personal-selection').click();
    await page.getByTestId('use-sample-clip').click();
    await expect(page.getByTestId('finish-story').filter({ visible: true }).first()).toBeVisible();
  });
  await captureHostedScreen(`/story/${storyId}?bookshelfId=${SHELF_ID}`, `/story/${storyId}`, async () => {
    await expect(page.getByText('Synthetic Story Title', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  });
  await captureHostedScreen(`/bookshelf/${SHELF_ID}/readers`, `/bookshelf/${SHELF_ID}/readers`, async () => {
    await expect(page.getByText('Active Readers', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  });
  await captureHostedScreen(`/bookshelf/${SHELF_ID}/readers/invite`, `/bookshelf/${SHELF_ID}/readers/invite`, async () => {
    await expect(page.getByText(/read a Story to Test Child A/).filter({ visible: true }).first()).toBeVisible();
  });

  const lowercaseProductTerms = /\b(?:bookshelves?|readers?|parents?|books?|stories?)\b/g;
  const incorrectLibraryName = /\b(?:(?:your|Your) library|your Library)\b/g;
  const genericCopyAllowlist: RegExp[] = [
    // Public-domain books are source material, not the product's Book thing.
    /\b(?:public-domain books?|books? in the public-domain collection)\b/gi,
    // Personal and family stories describe generic story types rather than saved Stories.
    /\b(?:personal|family) stories?\b/gi,
    // These fixed labels, prompts, and form guidance refer to a public-domain book.
    /\b(?:Find your book|What book are you reading\?|A book title is required\.|Back to book search|I believe this book is in the public domain)/gi,
    // These fixed prompts and selection summaries refer to a personal story, not a product Story.
    /\b(?:What story would you like to tell\?|Choose an optional prompt, or continue with your own story\.|No prompt — I’ll tell my own story\.|A story about when you were little|Your own story)/gi,
    // The record-flow explanation uses book for the source text being read aloud.
    /\bYour Story type, book, and prompt guide this recording, but aren’t saved to the Story yet\./gi,
  ];
  const lineAt = (text: string, index: number) => {
    const start = text.lastIndexOf('\n', index) + 1;
    const end = text.indexOf('\n', index);
    return text.slice(start, end < 0 ? text.length : end).trim();
  };
  const violations = screens.flatMap(({ route, text }) => {
    let scanText = text.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, (email) => ' '.repeat(email.length));
    for (const pattern of genericCopyAllowlist) {
      scanText = scanText.replace(pattern, (genericPhrase) => ' '.repeat(genericPhrase.length));
    }
    const lowerWords = [...scanText.matchAll(lowercaseProductTerms)].map((match) => ({
      route,
      term: match[0],
      text: lineAt(text, match.index ?? 0),
    }));
    const lowerLibrary = [...scanText.matchAll(incorrectLibraryName)].map((match) => ({
      route,
      term: match[0],
      text: lineAt(text, match.index ?? 0),
    }));
    return [...lowerWords, ...lowerLibrary];
  });
  const straightApostropheViolations = screens.flatMap(({ route, text }) =>
    [...text.matchAll(/[A-Za-z]'[A-Za-z]/g)].map((match) => ({
      route,
      text: lineAt(text, match.index ?? 0),
    })));
  expect(straightApostropheViolations,
    'Straight apostrophes between letters in visible app copy:\n' + JSON.stringify(straightApostropheViolations, null, 2)).toEqual([]);
  expect(violations, `Lowercase product or role nouns in visible app copy:\n${JSON.stringify(violations, null, 2)}`).toEqual([]);
});

test('TRM-06: example names stay out of synthetic customer-facing copy', { tag: ['@TRM-06'] }, async ({ page, loginAs, gotoApp }) => {
  await loginAs('parent');
  await gotoApp(`/record?bookshelfId=${SHELF_ID}`);
  await expect(page.locator('body')).not.toContainText(/\b(?:Bitsy|Jack|Grandma)\b/);
});
