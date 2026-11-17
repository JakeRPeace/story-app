const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
export const DRAFT_RETENTION_MS = 14 * DAY_MS;
export const DRAFT_REMINDER_DELAY_MS = 7 * DAY_MS;
export const DRAFT_EXPIRY_COPY = {
  banner: (days: number) => days === 1
    ? 'This draft will be deleted tomorrow. Finish your Story to keep it.'
    : `This draft will be deleted in ${days} days. Finish your Story to keep it.`,
  row: (days: number) => days === 1 ? 'Deleted tomorrow' : `Deleted in ${days} days`,
} as const;
const REMINDER_STORAGE_PREFIX = 'familystory.draft-reminder-dismissed.';

export type DraftNoticeDraft = {
  id: string;
  state?: string;
  createdAt: string;
  recovered?: boolean;
  restoredAt?: string;
  /** Empty selection-only drafts must not show expiry or reminder copy. */
  media?: unknown;
};

export type DraftNotice = { kind: 'expiry'; daysLeft: number } | { kind: 'reminder' };

/** A take exists when media is a non-null object (file, segments, or sample). */
export function draftHasTake(draft: Pick<DraftNoticeDraft, 'media'>): boolean {
  return !!draft.media && typeof draft.media === 'object';
}

/** Expiry copy window shared by draft rows and the reminder banner. */
export function draftExpiryDays(draft: DraftNoticeDraft, now: number | Date): number | undefined {
  if (draft.state !== 'draft' || draft.recovered || draft.restoredAt || !draftHasTake(draft)) return undefined;
  const elapsedMs = timeValue(now) - Date.parse(draft.createdAt);
  if (!Number.isFinite(elapsedMs) || elapsedMs < 11 * DAY_MS || elapsedMs >= DRAFT_RETENTION_MS) return undefined;
  const remainingDays = daysLeft(draft.createdAt, now);
  return remainingDays >= 1 && remainingDays <= 3 ? remainingDays : undefined;
}

export type DraftNoticeOptions = {
  dismissedReminderIds: readonly string[];
  viewerIsOwner: boolean;
  isParent: boolean;
};

/** Expiry rows duplicate the expiry banner, so keep the row only without it. */
export function shouldShowDraftExpiryRow(expiryDays: number | undefined, notice: DraftNotice | null): boolean {
  return expiryDays !== undefined && notice?.kind !== 'expiry';
}

function timeValue(value: number | Date): number {
  return value instanceof Date ? value.getTime() : value;
}

/** Count from createdAt only; updatedAt intentionally does not reset A-06 expiry. */
export function daysLeft(createdAt: string, now: number | Date = Date.now()): number {
  const createdAtMs = Date.parse(createdAt);
  const nowMs = timeValue(now);
  if (!Number.isFinite(createdAtMs) || !Number.isFinite(nowMs)) return 0;

  const remainingMs = DRAFT_RETENTION_MS - (nowMs - createdAtMs);
  if (remainingMs <= 0) return 0;

  return Math.min(14, Math.max(1, Math.ceil(remainingMs / DAY_MS)));
}

export function draftNotice(
  draft: DraftNoticeDraft,
  now: number | Date,
  options: DraftNoticeOptions,
): DraftNotice | null {
  if (!options.viewerIsOwner || options.isParent || draft.recovered || draft.restoredAt || draft.state !== 'draft'
    || !draftHasTake(draft)) {
    return null;
  }

  const remainingDays = draftExpiryDays(draft, now);
  if (remainingDays !== undefined) return { kind: 'expiry', daysLeft: remainingDays };

  const elapsedMs = timeValue(now) - Date.parse(draft.createdAt);
  if (!Number.isFinite(elapsedMs) || elapsedMs >= DRAFT_RETENTION_MS) return null;

  if (elapsedMs >= DRAFT_REMINDER_DELAY_MS &&
    !options.dismissedReminderIds.includes(draft.id)) {
    return { kind: 'reminder' };
  }

  return null;
}

export type DraftReminderStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

function reminderStorageKey(draftId: string): string {
  return `${REMINDER_STORAGE_PREFIX}${draftId}`;
}

export async function isDraftReminderDismissed(storage: DraftReminderStorage, draftId: string): Promise<boolean> {
  return (await storage.getItem(reminderStorageKey(draftId))) === 'dismissed';
}

export async function dismissDraftReminder(storage: DraftReminderStorage, draftId: string): Promise<void> {
  await storage.setItem(reminderStorageKey(draftId), 'dismissed');
}

export async function clearDraftReminder(storage: DraftReminderStorage, draftId: string): Promise<void> {
  await storage.removeItem(reminderStorageKey(draftId));
}
