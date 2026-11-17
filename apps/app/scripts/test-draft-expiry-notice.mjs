import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const directory = await mkdtemp(join(tmpdir(), 'draft-expiry-notice-'));
try {
  const source = await readFile(new URL('../src/data/draft-expiry-notice.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const modulePath = join(directory, 'draft-expiry-notice.mjs');
  await writeFile(modulePath, outputText);
  const {
    daysLeft,
    draftExpiryDays,
    draftHasTake,
    DRAFT_EXPIRY_COPY,
    draftNotice,
    shouldShowDraftExpiryRow,
    isDraftReminderDismissed,
    dismissDraftReminder,
    clearDraftReminder,
  } = await import(pathToFileURL(modulePath));

  const hourMs = 60 * 60 * 1000;
  const baseNow = Date.parse('2026-10-15T12:00:00.000Z');
  const created = (elapsedHours) => new Date(baseNow - elapsedHours * hourMs).toISOString();
  const takeMedia = { kind: 'sample', sampleKey: 'sample-recording' };
  const ordinaryDraft = (elapsedHours, extra = {}) => ({
    id: 'local-draft-a',
    state: 'draft',
    createdAt: created(elapsedHours),
    media: takeMedia,
    ...extra,
  });

  assert.equal(daysLeft(created(0), baseNow), 14);
  assert.equal(daysLeft(created(263), baseNow), 4);
  assert.equal(daysLeft(created(264), baseNow), 3);
  assert.equal(daysLeft(created(265), baseNow), 3);
  assert.equal(daysLeft(created(287), baseNow), 3);
  assert.equal(daysLeft(created(288), baseNow), 2);
  assert.equal(daysLeft(created(311), baseNow), 2);
  assert.equal(daysLeft(created(312), baseNow), 1);
  assert.equal(daysLeft(created(335), baseNow), 1);
  assert.equal(daysLeft(created(336), baseNow), 0);

  const ownerOptions = { dismissedReminderIds: [], viewerIsOwner: true, isParent: false };
  assert.equal(DRAFT_EXPIRY_COPY.banner(3), 'This draft will be deleted in 3 days. Finish your Story to keep it.');
  assert.equal(DRAFT_EXPIRY_COPY.banner(2), 'This draft will be deleted in 2 days. Finish your Story to keep it.');
  assert.equal(DRAFT_EXPIRY_COPY.banner(1), 'This draft will be deleted tomorrow. Finish your Story to keep it.');
  assert.equal(DRAFT_EXPIRY_COPY.row(3), 'Deleted in 3 days');
  assert.equal(DRAFT_EXPIRY_COPY.row(1), 'Deleted tomorrow');
  assert.equal(draftHasTake({ media: takeMedia }), true);
  assert.equal(draftHasTake({ media: null }), false);
  assert.equal(draftHasTake({}), false);
  const emptySelectionDraft = (elapsedHours) => ({
    id: 'local-draft-empty',
    state: 'draft',
    createdAt: created(elapsedHours),
    storySelection: { type: 'personal' },
  });
  assert.equal(draftExpiryDays(emptySelectionDraft(264), baseNow), undefined, 'no-take drafts skip expiry days');
  assert.equal(draftNotice(emptySelectionDraft(264), baseNow, ownerOptions), null, 'no-take drafts skip expiry banner');
  assert.equal(draftNotice(emptySelectionDraft(168), baseNow, ownerOptions), null, 'no-take drafts skip day-7 reminder');
  const expiryDraft = (elapsedHours) => ({
    id: 'local-draft-a',
    state: 'draft',
    createdAt: created(elapsedHours),
    media: takeMedia,
  });
  for (const [elapsedHours, expected] of [[263, undefined], [264, 3], [288, 2], [312, 1], [336, undefined]]) {
    assert.equal(draftExpiryDays(expiryDraft(elapsedHours), baseNow), expected, `row expiry at ${elapsedHours / 24} days`);
    const notice = draftNotice(expiryDraft(elapsedHours), baseNow, ownerOptions);
    assert.equal(notice?.kind === 'expiry' ? notice.daysLeft : undefined, expected, `banner expiry at ${elapsedHours / 24} days`);
    assert.equal(shouldShowDraftExpiryRow(expected, notice), false,
      'expiry day 11–13 banner does not repeat the deleted-in-days row');
  }
  assert.equal(shouldShowDraftExpiryRow(3, null), true, 'plain draft list rows keep the expiry line without a banner');
  assert.equal(shouldShowDraftExpiryRow(3, { kind: 'reminder' }), true, 'non-expiry notices keep the row line');
  assert.equal(shouldShowDraftExpiryRow(undefined, null), false, 'drafts without an expiry have no row');
  assert.match(await readFile(new URL('../src/components/bookshelf/bookshelf-screen.tsx', import.meta.url), 'utf8'), /accessibilityRole="button"[\s\S]*?label="Finish Story"[\s\S]*?pathname: '\/record'[\s\S]*?draftId: draft\.id/);
  assert.match(await readFile(new URL('../src/components/bookshelf/bookshelf-screen.tsx', import.meta.url), 'utf8'), /shouldShowDraftExpiryRow\(expiryDays, notice\)[\s\S]*?testID="draft-expiry-row"[\s\S]*?DRAFT_EXPIRY_COPY\.row\(expiryDays \?\? 0\)/);
  assert.deepEqual(draftNotice(ordinaryDraft(0, { updatedAt: created(400) }), baseNow, ownerOptions), null,
    'updatedAt does not affect expiry or reminder timing');
  assert.deepEqual(draftNotice(ordinaryDraft(168), baseNow, ownerOptions), { kind: 'reminder' });
  assert.equal(draftNotice(ordinaryDraft(263), baseNow, {
    ...ownerOptions,
    dismissedReminderIds: ['local-draft-a'],
  }), null, 'dismissing the day-7 reminder leaves the card clear until expiry warning time');
  assert.deepEqual(draftNotice(ordinaryDraft(264), baseNow, {
    ...ownerOptions,
    dismissedReminderIds: ['local-draft-a'],
  }), { kind: 'expiry', daysLeft: 3 }, 'expiry takes precedence over a dismissed reminder');
  assert.deepEqual(draftNotice(ordinaryDraft(264), baseNow, ownerOptions), { kind: 'expiry', daysLeft: 3 },
    'expiry remains visible for a non-dismissed reminder');

  assert.equal(draftNotice(ordinaryDraft(168), baseNow, {
    ...ownerOptions,
    dismissedReminderIds: ['local-draft-a'],
  }), null);
  assert.equal(draftNotice(ordinaryDraft(168), baseNow, { ...ownerOptions, viewerIsOwner: false }), null);
  assert.equal(draftNotice(ordinaryDraft(168), baseNow, { ...ownerOptions, isParent: true }), null);
  assert.equal(draftNotice(ordinaryDraft(168, { recovered: true }), baseNow, ownerOptions), null);
  assert.equal(draftNotice(ordinaryDraft(168, { restoredAt: created(168) }), baseNow, ownerOptions), null);
  assert.equal(draftNotice(ordinaryDraft(168, { state: 'finished' }), baseNow, ownerOptions), null);
  assert.equal(draftNotice(ordinaryDraft(168, { state: 'sent' }), baseNow, ownerOptions), null);
  assert.equal(draftNotice(ordinaryDraft(336), baseNow, ownerOptions), null,
    'an expired draft does not fall back to the day-7 reminder');

  const stored = new Map();
  const storage = {
    async getItem(key) { return stored.get(key) ?? null; },
    async setItem(key, value) { stored.set(key, value); },
    async removeItem(key) { stored.delete(key); },
  };
  assert.equal(await isDraftReminderDismissed(storage, 'local-draft-a'), false);
  await dismissDraftReminder(storage, 'local-draft-a');
  assert.equal(await isDraftReminderDismissed(storage, 'local-draft-a'), true);
  assert.equal(await isDraftReminderDismissed(storage, 'local-draft-b'), false,
    'reminder dismissal is persisted per draft id');
  await clearDraftReminder(storage, 'local-draft-a');
  assert.equal(await isDraftReminderDismissed(storage, 'local-draft-a'), false,
    'discard and expiry cleanup can remove the per-draft dismissal key');
  console.info('Draft expiry notice tests passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
