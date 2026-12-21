import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { people, readerRelationships, bookshelves } from '@/fixtures/family';
import { sampleClipByKey } from '@/fixtures/sample-media';
import { displayStoryTitle } from './story-summary';
import {
  fixtureStoryRepository,
  canEditStoryDetails,
  canEditStoryTitle,
  isStoryVisibleToViewer,
  READER_FALLBACK_NAME,
  type LocalStoryRepository,
  type DeletedStorySummary,
  type StorySummary,
  type StoryDetailsTarget,
  type StoryTitleTarget,
  type StoryViewer,
} from './story-repository';
import { localStore } from './local-store';
import { clearDraftReminder } from './draft-expiry-notice';
import { reportClientFailure } from './client-failure-reporting';

import { checkProtection, cleanupManifest, draftStorySelectionEqual, fileReferences, loadManifest, NeedsCheckError, persistManifest, previousUpload, recoverMissingMedia, repairPendingStoryRemovals as repairRemovalLog, sanitizeDraftStorySelection, sanitizeStoryNote, sanitizeStoryTitle, validManifestRecord as valid, restoreFromNewestBackup, startFresh, type DraftStorySelection, type PendingStoryRemovalRepairSummary, type PendingTake, type RestoreResult, type ManifestRecord as LocalStoryRecord } from './local-manifest-core';

export type { ManifestRecord as LocalStoryRecord, DraftStorySelection, DraftBookSelection } from './local-manifest-core';
export { DRAFT_RETENTION_DAYS, sanitizeDraftStorySelection, draftStorySelectionEqual } from './local-manifest-core';

let stories: LocalStoryRecord[] = [];
let unknownRecords: unknown[] = [];
let loadError = false;
let recoveryNotice = false;
let recoveryPending = false;
let protectionUnreadable = false;
let removalMarkersUnreadable = false;
let pendingTake: PendingTake | null = null;
let pendingTakeNeedsCheck = false;
let needsCheck = false;
let storageNeedsCheck = false;
let pendingStoryRemovalRepair: PendingStoryRemovalRepairSummary | null = null;

export type LocalStoriesSnapshot = {
  repository: LocalStoryRepository;
  getActiveDraft(readerId: string, bookshelfId?: string): LocalStoryRecord | undefined;
  listRecoveredRecordings(): LocalStoryRecord[];
  olderRecordingsBytes: number;
  hydrated: boolean;
  loadError: boolean;
  recoveryNotice: boolean;
  recoveryPending: boolean;
  protectionUnreadable: boolean;
  pendingTake: PendingTake | null;
  pendingTakeNeedsCheck: boolean;
  pendingTakeWriteFailed: boolean;
  recoverPendingTake(bookshelfId: string): Promise<void>;
  dismissPendingTakeCheck(): Promise<void>;
  retryPendingTake(bookshelfId?: string): Promise<void>;
  discardPendingTake(): Promise<void>;
  needsCheck: boolean;
  pendingStoryRemovalRepair: PendingStoryRemovalRepairSummary | null;
  restoreOlderStories(bookshelfId: string): Promise<RestoreResult>;
  startFreshKeepingFiles(): Promise<void>;
  repairProtection(): Promise<void>;
  dismissRecoveryNotice(): Promise<void>;
  retryLoad(): Promise<void>;
};

const serverSnapshot = createSnapshot([], false);
let snapshot = serverSnapshot;

const listeners = new Set<() => void>();

/** Subscribe to changes after A-06 manifest writes commit. */
export const subscribeLocalStories = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Read a stable snapshot until the next A-06 atomic manifest write. */
const getLocalStoriesSnapshot = () => snapshot;
const getServerSnapshot = () => serverSnapshot;

/** Refresh screens after A-06 atomic manifest writes. */
export const useLocalStories = (): LocalStoriesSnapshot =>
  useSyncExternalStore(subscribeLocalStories, getLocalStoriesSnapshot, getServerSnapshot);

function notify(hydrated = snapshot.hydrated) {
  snapshot = createSnapshot(stories, hydrated);
  listeners.forEach((listener) => listener());
}

/** A-06: log action labels and ids only, never paths or Story content. */
const log = (action: string, id?: string) => {
  if (__DEV__) console.info(`[local-stories] ${action}`, ...(id === undefined ? [] : [id]));
};

async function clearReminderDismissal(draftId: string): Promise<void> {
  try { await clearDraftReminder(AsyncStorage, draftId); }
  catch { log('reminder cleanup deferred', draftId); }
}

async function deleteMedia(record: LocalStoryRecord, includeId = true) {
  const protection = await checkProtection(localStore);
  const referenced = fileReferences([...stories, ...unknownRecords]);
  const paths = [...fileReferences([record])].filter((path) => !protection.paths.has(path) && !referenced.has(path));
  const entries = [...(includeId ? [record.id] : []), ...paths];
  // A durable removal replay may already have committed these entries and
  // deleted the clip. Avoid immediately pruning that new deletion history.
  const allowed = !protection.needsCheck && (entries.every((entry) => protection.tombstones.has(entry)) || await localStore.appendTombstones(entries));
  if (allowed) paths.forEach((path) => localStore.deleteClip(path));
  await refreshProtection();
  notify();
}

async function refreshProtection() {
  const protection = await checkProtection(localStore);
  const changed = needsCheck !== protection.needsCheck;
  needsCheck = storageNeedsCheck || protection.needsCheck;
  protectionUnreadable = protection.needsCheck;
  if (needsCheck) recoveryPending = true;
  return changed;
}

/** A-06: publish changes only after the atomic manifest write succeeds. */
async function persist(next: LocalStoryRecord[]) {
  const committed = await persistManifest(localStore, next, unknownRecords, undefined, [...stories, ...unknownRecords]);
  stories = committed.filter(valid);
  unknownRecords = committed.filter((record) => !valid(record));
  notify();
}

let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.catch(() => {});
  return result;
}

function mutate<T>(operation: () => Promise<T>): Promise<T> {
  return enqueue(async () => {
    await hydrateLocalStories();
    if (loadError) throw new Error('Story storage unavailable');
    if (localStore.mergeBeforeWrite) {
      const loaded = await readRecords();
      if (loadError) throw new Error('Story storage unavailable');
      stories = loaded.records;
      unknownRecords = loaded.unknown;
      notify();
    }
    if (await refreshProtection()) notify();
    return operation();
  });
}

let hydration: Promise<void> | undefined;

async function readRecords() {
  const loaded = await loadManifest(localStore);
  recoveryNotice = loaded.recoveryNotice;
  recoveryPending = loaded.recoveryPending;
  protectionUnreadable = loaded.protectionUnreadable;
  removalMarkersUnreadable = loaded.removalMarkersUnreadable;
  needsCheck = loaded.needsCheck;
  storageNeedsCheck = loaded.storageNeedsCheck;
  pendingStoryRemovalRepair = loaded.pendingRemovalRepair;
  return { records: loaded.records.filter(valid), unknown: loaded.records.filter((record) => !valid(record)) };
}

/** Load durable records, preserving unknown data and publishing failures to screens. */
export function hydrateLocalStories(): Promise<void> {
  return hydration ??= (async () => {
    loadError = false;
    try {
      pendingTakeNeedsCheck = localStore.pendingTakeNeedsCheck();
      try {
        pendingTake = localStore.readPendingTake();
      } catch (error) {
        reportClientFailure({ source: 'library.local', phase: 'readPendingTake', error });
        pendingTakeNeedsCheck = true;
        pendingTake = null;
        try { await localStore.quarantinePendingTake(); } catch { /* The unreadable marker still protects the cache. */ }
      }
      if (pendingTake && !localStore.pendingTakeFilesExist(pendingTake)) {
        localStore.clearPendingTake();
        log('pending dropped', pendingTake.draftId);
        pendingTake = null;
      }
      try { await localStore.checkCameraCache(); } catch (error) { reportClientFailure({ source: 'library.local', phase: 'checkCameraCache', error }); pendingTakeNeedsCheck = true; }
      pendingTakeNeedsCheck ||= localStore.pendingTakeNeedsCheck();
      const loaded = await readRecords();
      stories = loaded.records;
      unknownRecords = loaded.unknown;
      stories = await recoverMissingMedia(localStore, stories, unknownRecords, Date.now());
      pendingTake = localStore.readPendingTake();
      let pendingImportVerified = false;
      if (pendingTake?.importPath && !fileReferences([...stories, ...unknownRecords]).has(pendingTake.importPath)) {
        pendingImportVerified = !!(await localStore.verifyClip(pendingTake.importPath) || await localStore.verifyClip(`${pendingTake.importPath}.tmp`));
      }
      await refreshProtection();
      if (!needsCheck && !pendingTakeNeedsCheck) {
        const swept = localStore.sweepCameraCache();
        if (swept !== undefined) log('camera cache swept');
      }
      const hasDurablePendingTake = !localStore.pendingWriteFailed() || localStore.pendingTakeMarkerExists();
      if (!needsCheck && !pendingTakeNeedsCheck && hasDurablePendingTake && pendingTake && (
        localStore.sourceExists(localStore.pendingTakeUri(pendingTake)) ||
        (pendingTake.importPath && (fileReferences([...stories, ...unknownRecords]).has(pendingTake.importPath) ||
          pendingImportVerified || localStore.resolveClipUri(pendingTake.importPath) || localStore.resolveClipUri(`${pendingTake.importPath}.tmp`)))
      )) {
        await importPendingTake().catch((error) => { reportClientFailure({ source: 'library.local', phase: 'importPendingTake', error }); log('pending save deferred', pendingTake?.draftId); });
      }
      if (!needsCheck && !pendingTakeNeedsCheck && pendingTake && localStore.tombstones().includes(pendingTake.draftId)) await removePendingTake();
      try { await cleanupExpiredDrafts(); } catch { /* Keep loaded Stories available when maintenance must wait. */ }
    } catch (error) {
      loadError = true;
      log('load failed');
      reportClientFailure({ source: 'library.local', phase: 'hydrate', error });
    }
    notify(true);
  })();
}

export function retryLoad(): Promise<void> {
  return enqueue(() => {
    hydration = undefined;
    return hydrateLocalStories();
  });
}

localStore.subscribe(() => {
  void retryLoad();
});

/** Expire drafts from creation, revert expired finished replacements, then sweep unreferenced takes. */
export async function cleanupExpiredDrafts(sweep = true): Promise<void> {
  if (loadError) return;
  const now = Date.now();
  const kept = await cleanupManifest(localStore, stories, unknownRecords, now, sweep, (record, reason) => {
    log(`dropped: ${reason}`, record.id);
    if (record.state === 'draft') return clearReminderDismissal(record.id);
  });
  stories = kept;
  await refreshProtection();
}

export async function dismissRecoveryNotice(): Promise<void> {
  const incident = await localStore.recoveryIncident();
  if (incident) await localStore.dismissRecoveryNotice(incident);
  recoveryNotice = false;
  notify();
}

export function restoreOlderStories(bookshelfId: string) {
  return mutate(async () => {
    const result = await restoreFromNewestBackup(localStore, [...stories, ...unknownRecords], Date.now(), bookshelfId);
    const loaded = await readRecords();
    stories = loaded.records;
    unknownRecords = loaded.unknown;
    if (result.restored > 0) await cleanupExpiredDrafts(false);
    notify();
    return result;
  });
}

export function startFreshKeepingFiles() {
  return mutate(async () => {
    await startFresh(localStore, [...stories, ...unknownRecords]);
    await readRecords();
    await cleanupExpiredDrafts();
    notify();
  });
}

/** Rebuild protection without changing Stories or deleting any recording. */
export function repairProtection(): Promise<void> {
  return mutate(async () => {
    const loaded = await readRecords();
    await localStore.repairProtection([...loaded.records, ...loaded.unknown]);
    await repairRemovalLog(localStore, [...loaded.records, ...loaded.unknown]);
    const repaired = await readRecords();
    stories = repaired.records;
    unknownRecords = repaired.unknown;
    notify();
  });
}

export class DraftExistsError extends Error {
  constructor() {
    super('A draft already exists');
    this.name = 'DraftExistsError';
  }
}

/** A-06: find the one active draft for a Reader on this Bookshelf. */
const newestDraft = (records: LocalStoryRecord[], readerId: string, bookshelfId?: string) =>
  records.filter(
    (s) => s.state === 'draft' && !s.removedAt && !s.recovered && s.readerId === readerId && (bookshelfId === undefined || s.bookshelfId === bookshelfId),
  ).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
export const getActiveDraft = (readerId: string, bookshelfId?: string) => newestDraft(stories, readerId, bookshelfId);
export const listRecoveredRecordings = () => snapshot.listRecoveredRecordings();

const newSubmissionId = () => `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

function newDraft(readerId: string, bookshelfId: string): LocalStoryRecord {
  const now = new Date().toISOString();
  return {
    id: newSubmissionId(),
    readerId, bookshelfId, state: 'draft', createdAt: now, updatedAt: now, media: null,
  };
}

// A retry of a reserved upload may skip bytes the server already received.
// Change identity atomically with a new take, never on countdown or plain retry.
function replacementUpload(record: LocalStoryRecord) {
  return {
    submissionId: newSubmissionId(),
    reservedBookshelfId: undefined,
    previousSubmission: record.previousSubmission ?? {
      id: record.submissionId ?? record.id,
      reservedBookshelfId: record.reservedBookshelfId,
    },
  };
}

function previousTake(record: LocalStoryRecord | undefined, take: PendingTake) {
  const previousMedia = record?.previousMedia ?? (take.replaceExistingMedia ? record?.media ?? undefined : undefined);
  return {
    ...(record?.media && take.replaceExistingMedia ? replacementUpload(record) : {}),
    previousMedia,
    previousDurationMs: take.replaceExistingMedia
      ? record?.previousMedia ? record.previousDurationMs : record?.durationMs
      : record?.previousDurationMs,
    previousState: previousMedia ? record?.previousState ?? record?.state : undefined,
    replacementStartedAt: previousMedia ? record?.replacementStartedAt ?? take.createdAt : undefined,
  };
}

/** Recover every checked video independently; the person tapping never supplies ownership. */
async function recoverCheckedTakes(bookshelfId: string) {
  if (needsCheck) throw new NeedsCheckError();
  const takes = localStore.pendingTakeRecoveries(bookshelfId);
  if (!takes.length) throw new Error('No recording available');
  for (const take of takes) {
    const tombstones = localStore.tombstones();
    if (tombstones.includes(take.draftId) || (take.importPath && tombstones.includes(take.importPath))) {
      // A Reader may have discarded an earlier success while the batch was interrupted.
      if (!take.importPath || !fileReferences([...stories, ...unknownRecords]).has(take.importPath)) localStore.deletePendingTakeFiles(take);
      continue;
    }
    const relativePath = await localStore.recoverCameraTake(take);
    const existing = stories.find((record) => record.id === take.draftId);
    if (!existing) {
      const restoredAt = new Date().toISOString();
      await persist([...stories, {
        id: take.draftId, readerId: take.readerId, bookshelfId: take.bookshelfId,
        state: 'draft', recovered: true, restoredAt, createdAt: take.createdAt, updatedAt: restoredAt,
        durationMs: take.durationMs, media: { kind: 'file', relativePath },
      }]);
    } else if (!fileReferences([existing]).has(relativePath)) {
      const oldPaths = existing.media?.kind === 'file'
        ? [existing.media.relativePath]
        : existing.media?.kind === 'segments' ? existing.media.relativePaths : [];
      const paths = [...new Set([...(take.replaceExistingMedia ? [] : oldPaths), relativePath])];
      const media: NonNullable<LocalStoryRecord['media']> = paths.length > 1
        ? { kind: 'segments', relativePaths: paths }
        : { kind: 'file', relativePath };
      const restoredAt = new Date().toISOString();
      const record = {
        ...existing,
        updatedAt: restoredAt,
        durationMs: (take.replaceExistingMedia ? 0 : existing.durationMs ?? 0) + take.durationMs,
        media,
        ...previousTake(existing, take),
      };
      await persist(stories.map((item) => item === existing ? record : item));
    }
    localStore.deleteSource(localStore.pendingTakeUri(take));
    log('pending recovered', take.draftId);
  }
  const existing = localStore.readPendingTake();
  if (existing && takes.some((take) => take.cacheFileName === existing.cacheFileName)) localStore.clearPendingTake();
  await localStore.clearPendingTakeCheck(takes.map((take) => take.cacheFileName));
  localStore.clearPendingWriteFailed();
  pendingTake = localStore.readPendingTake();
  pendingTakeNeedsCheck = localStore.pendingTakeNeedsCheck();
  notify();
}

export function recoverPendingTake(bookshelfId: string): Promise<void> {
  return mutate(async () => {
    if (localStore.pendingTakeNeedsCheck()) await recoverCheckedTakes(bookshelfId);
  });
}

/** Called only after the Reader confirms releasing the cache protection. */
export function dismissPendingTakeCheck(): Promise<void> {
  return mutate(async () => {
    await localStore.clearPendingTakeCheck();
    pendingTakeNeedsCheck = localStore.pendingTakeNeedsCheck();
    notify();
  });
}

function withDraftOptions(
  record: LocalStoryRecord,
  options?: { selectedBookshelfIds?: readonly string[]; storySelection?: DraftStorySelection },
): LocalStoryRecord {
  const selectedBookshelfIds = options?.selectedBookshelfIds !== undefined
    ? [...new Set(options.selectedBookshelfIds.filter((id): id is string => typeof id === 'string'))]
    : record.selectedBookshelfIds;
  const storySelection = options?.storySelection !== undefined
    ? sanitizeDraftStorySelection(options.storySelection)
    : record.storySelection;
  const bookshelfChanged = options?.selectedBookshelfIds !== undefined
    && JSON.stringify(selectedBookshelfIds) !== JSON.stringify(record.selectedBookshelfIds);
  const selectionChanged = options?.storySelection !== undefined
    && !draftStorySelectionEqual(storySelection, record.storySelection);
  if (!bookshelfChanged && !selectionChanged) return record;
  const next: LocalStoryRecord = { ...record, updatedAt: new Date().toISOString() };
  if (options?.selectedBookshelfIds !== undefined) {
    next.selectedBookshelfIds = selectedBookshelfIds ?? [];
  }
  if (options?.storySelection !== undefined) {
    if (storySelection) next.storySelection = storySelection;
    else delete next.storySelection;
  }
  return next;
}

/** reuseExistingDraft returns the active draft without changing its saved take. */
export function createDraft(readerId: string, bookshelfId: string, options?: {
  reuseExistingDraft?: boolean;
  replacementDraftId?: string;
  selectedBookshelfIds?: readonly string[];
  storySelection?: DraftStorySelection;
}): Promise<LocalStoryRecord> {
  return mutate(async () => {
    if (pendingTake && !stories.some((record) => record.id === pendingTake?.draftId && record.recovered)) throw new DraftExistsError();
    if (options?.reuseExistingDraft && options.replacementDraftId) {
      const target = draftById(options.replacementDraftId);
      if (target.readerId !== readerId || target.bookshelfId !== bookshelfId || !target.media) throw new Error('Draft unavailable');
      return target;
    }
    const previous = getActiveDraft(readerId, bookshelfId);
    if (previous?.media) {
      if (!options?.reuseExistingDraft) throw new DraftExistsError();
      return previous;
    }
    if (previous) {
      const updated = withDraftOptions(previous, options);
      if (updated !== previous) {
        await persist(stories.map((item) => item === previous ? updated : item));
        log('updated', updated.id);
      }
      return updated;
    }
    const draft = withDraftOptions(newDraft(readerId, bookshelfId), options);
    const replaced = stories.filter((s) => !needsCheck && !s.removedAt && s.state === 'draft' && !s.recovered &&
      s.readerId === readerId && s.bookshelfId === bookshelfId);
    await persist([...stories.filter((s) => !replaced.includes(s)), draft]);
    for (const record of replaced) await deleteMedia(record);
    log('created', draft.id);
    return draft;
  });
}

function draftById(id: string) {
  const draft = stories.find((s) => s.id === id && s.state === 'draft' && !s.removedAt);
  if (!draft || (!draft.recovered && getActiveDraft(draft.readerId, draft.bookshelfId) !== draft)) throw new Error('Draft unavailable');
  return draft;
}

/** Read-only upload snapshot; publishing never edits the recovery manifest. */
export function getDraftForUpload(id: string): LocalStoryRecord {
  if (needsCheck) throw new NeedsCheckError();
  return draftById(id);
}

/** A-06: save relative media paths with an atomic manifest write; log ids only. */
export function saveDraftClip(
  id: string,
  clip: { sourceUri: string } | { sampleKey: string },
  durationMs: number,
) {
  return mutate(async () => {
    if (needsCheck) return;
    const draft = draftById(id);
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > 1800000) {
      throw new Error('Invalid duration');
    }
    if ('sourceUri' in clip) {
      await rememberTake(id, clip.sourceUri, durationMs);
      return importPendingTake();
    }
    if ('sampleKey' in clip && !sampleClipByKey[clip.sampleKey]) throw new Error('Unknown sample');
    if (pendingTake) throw new Error('A recording is waiting');
    const media: NonNullable<LocalStoryRecord['media']> = { kind: 'sample', sampleKey: clip.sampleKey };
    await persist(
      stories.map((s) =>
        s === draft ? {
          ...s,
          ...(s.media ? { submissionId: newSubmissionId(), reservedBookshelfId: undefined } : {}),
          media,
          durationMs,
          updatedAt: new Date().toISOString(),
        } : s,
      ),
    );
    if (draft.media?.kind === 'file' || draft.media?.kind === 'segments') {
      await deleteMedia({ ...draft, previousMedia: undefined, previousDurationMs: undefined }, false)
        .catch(() => log('saved media cleanup deferred', id));
    }
    log('saved', id);
  });
}

async function rememberTake(id: string, sourceUri: string, durationMs: number, replaceExistingMedia = true) {
  const draft = draftById(id);
  const cacheFileName = localStore.cacheFileName(sourceUri);
  const existing = localStore.readPendingTake();
  if (!cacheFileName || (existing && (existing.draftId !== id || existing.cacheFileName !== cacheFileName))) throw new Error('Pending take unavailable');
  await localStore.writePendingTake(existing
    ? { ...existing, durationMs, replaceExistingMedia: existing.replaceExistingMedia || replaceExistingMedia }
    : { draftId: id, readerId: draft.readerId, bookshelfId: draft.bookshelfId, cacheFileName, durationMs, createdAt: new Date().toISOString(), ...(replaceExistingMedia ? { replaceExistingMedia: true } : {}) });
  pendingTake = localStore.readPendingTake();
  notify();
}

export async function rememberPendingRecording(id: string, sourceUri: string, durationMs: number, options?: { replaceExistingMedia?: boolean }): Promise<void> {
  try {
    await mutate(() => rememberTake(id, sourceUri, durationMs, options?.replaceExistingMedia ?? true));
  } catch (error) {
    // Also cover failures before writePendingTake, including a failed hydration.
    try { localStore.markPendingWriteFailed(); } catch { log('pending protection deferred', id); }
    try { pendingTake = localStore.readPendingTake(); } catch { /* Keep the check available. */ }
    notify();
    throw error;
  }
}

async function importPendingTake() {
  if (needsCheck) return;
  const take = localStore.readPendingTake();
  if (!take) return;
  try {
    if (localStore.tombstones().includes(take.draftId)) return await removePendingTake();
    if (!take.importPath || !fileReferences([...stories, ...unknownRecords]).has(take.importPath)) {
      const previous = stories.find((record) => record.id === take.draftId);
      const relativePath = await localStore.moveClipIn(localStore.pendingTakeUri(take), take.draftId);
      const previousPaths = previous?.media?.kind === 'file'
        ? [previous.media.relativePath]
        : previous?.media?.kind === 'segments'
          ? previous.media.relativePaths
          : [];
      const retainedPaths = take.replaceExistingMedia ? [] : previousPaths;
      const nextPaths = [...new Set([...retainedPaths, relativePath])];
      const media: NonNullable<LocalStoryRecord['media']> = nextPaths.length > 1
        ? { kind: 'segments', relativePaths: nextPaths }
        : { kind: 'file', relativePath };
      const record: LocalStoryRecord = {
        ...previous,
        id: take.draftId,
        readerId: take.readerId,
        bookshelfId: take.bookshelfId,
        state: 'draft',
        createdAt: previous?.createdAt ?? take.createdAt,
        updatedAt: new Date().toISOString(),
        durationMs: (take.replaceExistingMedia ? 0 : previous?.durationMs ?? 0) + take.durationMs,
        media,
        ...previousTake(previous, take),
      };
      await persist([...stories.filter((record) => record.id !== take.draftId), record]);
    }
    localStore.deleteSource(localStore.pendingTakeUri(take));
    if (take.importPath && fileReferences([...stories, ...unknownRecords]).has(take.importPath)) {
      localStore.deletePendingTakeTemporary(take);
    }
    localStore.clearPendingTake();
  } finally {
    pendingTake = localStore.readPendingTake();
    notify();
  }
}

export function retryPendingTake(bookshelfId?: string) {
  return mutate(async () => {
    const take = localStore.readPendingTake();
    if (localStore.pendingWriteFailed()) {
      if (needsCheck) return;
      if (take) await localStore.writePendingTake(take);
      else if (bookshelfId) return recoverCheckedTakes(bookshelfId);
      else throw new Error('Recording needs a Bookshelf');
    }
    await importPendingTake();
  });
}

async function removePendingTake() {
  if (needsCheck) return;
  const take = localStore.readPendingTake();
  if (!take) {
    if (localStore.pendingWriteFailed()) {
      // Older failure flags may not contain metadata. Discard only their camera videos.
      for (const candidate of localStore.pendingTakeRecoveries('unknown-bookshelf')) {
        localStore.deleteSource(localStore.pendingTakeUri(candidate));
      }
      await localStore.clearPendingTakeCheck();
      localStore.clearPendingWriteFailed();
      pendingTakeNeedsCheck = localStore.pendingTakeNeedsCheck();
      notify();
    }
    return;
  }
  const savedTake = stories.find((record) => record.id === take.draftId)?.media;
  if (!savedTake) await persist(stories.filter((record) => record.id !== take.draftId));
  // A marker can outlive a successful commit; its saved clip must also stay.
  const importPath = take.importPath && !fileReferences([...stories, ...unknownRecords]).has(take.importPath) ? take.importPath : undefined;
  if (!await localStore.appendTombstones([...(savedTake ? [] : [take.draftId]), ...(importPath ? [importPath] : [])])) {
    await refreshProtection();
    notify();
    return;
  }
  localStore.deletePendingTakeFiles({ ...take, importPath });
  localStore.clearPendingTake();
  pendingTake = null;
  notify();
}

export function discardPendingTake() { return mutate(removePendingTake); }

function recoveredRecordingById(id: string) {
  const draft = draftById(id);
  if (!draft.recovered) throw new Error('Recovered recording unavailable');
  return draft;
}

/** Assign an unowned recovered clip without making it a finished Story. */
export function assignRecoveredRecordingReader(id: string, readerId: string): Promise<void> {
  return mutate(async () => {
    const draft = recoveredRecordingById(id);
    if (draft.readerId !== 'unknown-reader') throw new Error('Recording already has a Reader');
    if (!people.some((person) => person.id === readerId) || !readerRelationships.some((relationship) =>
      relationship.personId === readerId && relationship.bookshelfId === draft.bookshelfId && relationship.status === 'active',
    )) {
      throw new Error('Reader unavailable on this Bookshelf');
    }
    await persist(
      stories.map((s) =>
        s === draft ? { ...s, readerId, updatedAt: new Date().toISOString() } : s,
      ),
    );
    log('assigned', id);
  });
}

async function finishRecording(draft: LocalStoryRecord, readerId?: string, options?: { note?: string; title?: string; bookshelfIds?: readonly string[]; primaryBookshelfId?: string }): Promise<string[]> {
  if ((draft.recovered || draft.readerId === 'unknown-reader') &&
    (!readerId || draft.readerId === 'unknown-reader' || draft.readerId !== readerId)) {
    throw new Error('Only the assigned Reader can add this recording');
  }
  if (readerId && readerId !== draft.readerId) throw new Error('Only the Reader who recorded this Story can add it');
  const bookshelfIds = [...new Set(options?.bookshelfIds ?? draft.selectedBookshelfIds ?? [draft.bookshelfId])];
  const primaryId = draft.reservedBookshelfId ?? options?.primaryBookshelfId
    ?? (bookshelfIds.includes(draft.bookshelfId) ? draft.bookshelfId : bookshelfIds[0]);
  if (!bookshelfIds.length || !bookshelfIds.includes(primaryId)) {
    throw new Error('At least one Bookshelf must be selected');
  }
  {
    const targetReaderId = readerId ?? draft.readerId;
    if (bookshelfIds.some((bookshelfId) => !bookshelves.some((shelf) => shelf.id === bookshelfId && shelf.ownerId === targetReaderId) && !readerRelationships.some((relationship) =>
      relationship.personId === targetReaderId && relationship.bookshelfId === bookshelfId && relationship.status === 'active'))) {
      throw new Error('This Reader is not active on every selected Bookshelf');
    }
  }
  if (!recordingPlaybackSource(draft)) {
    throw new Error('Clip unavailable');
  }
  await persist(
    stories.map((s) =>
      s === draft ? {
        ...s,
        previousMedia: undefined,
        previousSubmission: undefined,
        previousDurationMs: undefined,
        previousState: undefined,
        replacementStartedAt: undefined,
        ...(options ? { note: sanitizeStoryNote(options.note) } : {}),
        ...(options ? { title: sanitizeStoryTitle(options.title) } : {}),
        recovered: undefined,
        bookshelfId: primaryId,
        bookshelfIds,
        state: 'finished',
        updatedAt: new Date().toISOString(),
      } : s,
    ),
  );
  if (draft.previousMedia) {
    await deleteMedia({ ...draft, media: draft.previousMedia, previousMedia: undefined, previousDurationMs: undefined }, false)
      .catch(() => log('saved media cleanup deferred', draft.id));
  }
  log('finished', draft.id);
  return bookshelfIds;
}

/** Only the assigned Reader may add a recovered recording to the Bookshelf. */
export function keepRecoveredRecording(id: string, readerId: string): Promise<void> {
  return mutate(async () => { await finishRecording(recoveredRecordingById(id), readerId); });
}

/** A-06: finish via an atomic manifest write before publishing; log ids only. */
export function finishDraft(id: string, readerId?: string, options?: { note?: string; title?: string; bookshelfIds?: readonly string[]; primaryBookshelfId?: string }): Promise<string[]> {
  return mutate(async () => {
    const existing = stories.find((story) => story.id === id);
    if (existing?.state === 'finished') {
      if (readerId && readerId !== existing.readerId) throw new Error('Only the Reader who recorded this Story can add it');
      const previousIds = [...new Set(existing.bookshelfIds ?? [existing.bookshelfId])];
      const requestedIds = [...new Set(options?.bookshelfIds ?? previousIds)];
      const requestedPrimaryId = options?.primaryBookshelfId ?? existing.bookshelfId;
      if (requestedIds.some((bookshelfId) => !localBookshelfRole(bookshelfId, existing.readerId))) {
        throw new Error('This Reader is not active on every selected Bookshelf');
      }
      if (requestedPrimaryId === existing.bookshelfId
        && requestedIds.length === previousIds.length
        && requestedIds.every((bookshelfId) => previousIds.includes(bookshelfId))) return previousIds;
      throw new Error('This Story was already added to different Bookshelves');
    }
    return finishRecording(draftById(id), readerId, options);
  });
}

/** Keep a Reader's optional title on the durable draft while they are reviewing it. */
export function saveDraftTitle(id: string, readerId: string, title: string): Promise<void> {
  return mutate(async () => {
    if (needsCheck) throw new NeedsCheckError();
    const draft = draftById(id);
    if (draft.readerId !== readerId) throw new Error('Only the Reader who recorded this Story can change its title.');
    const nextTitle = sanitizeStoryTitle(title);
    if (draft.title === nextTitle) return;
    await persist(stories.map((item) => item === draft
      ? { ...item, ...(nextTitle ? { title: nextTitle } : { title: undefined }), updatedAt: new Date().toISOString() }
      : item));
  });
}

/** Persist the Reader's review selection so it returns with the durable draft. */
export function saveDraftBookshelfSelection(
  id: string,
  readerId: string,
  bookshelfIds: readonly string[],
): Promise<void> {
  return mutate(async () => {
    if (needsCheck) throw new NeedsCheckError();
    const draft = draftById(id);
    if (draft.readerId !== readerId) throw new Error('Only the Reader who recorded this Story can change it');
    const selectedBookshelfIds = [...new Set(bookshelfIds.filter((bookshelfId) => typeof bookshelfId === 'string'))];
    if (JSON.stringify(draft.selectedBookshelfIds) === JSON.stringify(selectedBookshelfIds)) return;
    await persist(stories.map((item) => item === draft
      ? { ...item, selectedBookshelfIds, updatedAt: new Date().toISOString() }
      : item));
  });
}

/** Persist Book/Personal Story selection so leave, reopen, and recovery restore it. */
export function saveDraftStorySelection(
  id: string,
  readerId: string,
  selection: DraftStorySelection,
): Promise<void> {
  return mutate(async () => {
    if (needsCheck) throw new NeedsCheckError();
    const draft = draftById(id);
    if (draft.readerId !== readerId) throw new Error('Only the Reader who recorded this Story can change it');
    const storySelection = sanitizeDraftStorySelection(selection);
    if (!storySelection) throw new Error('Story selection is required');
    if (draftStorySelectionEqual(draft.storySelection, storySelection)) return;
    await persist(stories.map((item) => item === draft
      ? { ...item, storySelection, updatedAt: new Date().toISOString() }
      : item));
  });
}

function checkUploadSnapshot(draft: LocalStoryRecord, snapshot?: LocalStoryRecord) {
  if (snapshot && (draft.readerId !== snapshot.readerId || draft.submissionId !== snapshot.submissionId
    || JSON.stringify(draft.media) !== JSON.stringify(snapshot.media))) throw new Error('Recording changed');
}

/** Pin the first hosted publication Bookshelf before contacting Supabase. */
export function saveDraftReservedBookshelf(id: string, readerId: string, bookshelfId: string, snapshot?: LocalStoryRecord): Promise<void> {
  return mutate(async () => {
    if (needsCheck) throw new NeedsCheckError();
    const draft = draftById(id);
    checkUploadSnapshot(draft, snapshot);
    if (draft.readerId !== readerId) throw new Error('Only the Reader who recorded this Story can add it');
    if (!bookshelfId) throw new Error('A primary Bookshelf is required');
    if (draft.reservedBookshelfId && draft.reservedBookshelfId !== bookshelfId) {
      throw new Error('This Story already has a reserved Bookshelf');
    }
    if (draft.reservedBookshelfId === bookshelfId) return;
    await persist(stories.map((item) => item === draft
      ? { ...item, reservedBookshelfId: bookshelfId, updatedAt: new Date().toISOString() }
      : item));
  });
}

function hasActiveCreatorLink(record: LocalStoryRecord): boolean {
  return (record.bookshelfIds ?? [record.bookshelfId]).some((id) =>
    !!localBookshelfRole(id, record.readerId));
}

/** Only an active recorder may change their own Story, including a Parent recording as a Reader. */
export async function updateStoryTitle(story: StoryTitleTarget, title: string | undefined, viewer: StoryViewer): Promise<void> {
  if (!canEditStoryTitle(story, viewer)) throw new Error('Only the Reader who recorded this Story can change its title.');
  await mutate(async () => {
    const record = stories.find((item) => item.id === story.id && item.state === 'finished');
    if (!record || record.readerId !== story.readerId || !canEditStoryTitle(record, viewer) || !hasActiveCreatorLink(record)) {
      throw new Error('Story unavailable to this Reader');
    }
    const nextTitle = sanitizeStoryTitle(title);
    await persist(stories.map((item) => item === record
      ? { ...item, ...(nextTitle ? { title: nextTitle } : { title: undefined }), updatedAt: new Date().toISOString() }
      : item));
  });
}

/** The active recorder owns the local note; other viewers remain read-only. */
export async function updateStoryNote(story: StoryDetailsTarget, note: string | undefined, viewer: StoryViewer): Promise<void> {
  if (!canEditStoryDetails(story, viewer)) throw new Error('Only the Reader who recorded this Story can change its note.');
  await mutate(async () => {
    const record = stories.find((item) => item.id === story.id && item.state === 'finished');
    if (!record || record.readerId !== story.readerId || !canEditStoryDetails(record, viewer) || !hasActiveCreatorLink(record)) {
      throw new Error('Story unavailable to this Reader');
    }
    const nextNote = sanitizeStoryNote(note);
    await persist(stories.map((item) => item === record
      ? { ...item, ...(nextNote ? { note: nextNote } : { note: undefined }), updatedAt: new Date().toISOString() }
      : item));
  });
}

/** A-06: remove the draft atomically before deleting its media; log ids only. */
export function discardDraft(id: string, published?: LocalStoryRecord): Promise<void> {
  return mutate(async () => {
    if (needsCheck) throw new NeedsCheckError();
    const draft = draftById(id);
    // A delayed response must not delete a newer take made on another screen.
    checkUploadSnapshot(draft, published);
    await persist(stories.filter((s) => s !== draft));
    await clearReminderDismissal(draft.id);
    await deleteMedia(draft);
    log('discarded', id);
  });
}

/** Drop an unsaved replacement attempt and restore the previous saved take. */
export function discardDraftReplacement(id: string): Promise<void> {
  return mutate(async () => {
    if (needsCheck) throw new NeedsCheckError();
    const draft = draftById(id);
    if (!draft.previousMedia) return;
    const discardedMedia = draft.media;
    const restored: LocalStoryRecord = {
      ...draft,
      ...previousUpload(draft),
      state: draft.previousState ?? draft.state,
      media: draft.previousMedia,
      durationMs: draft.previousDurationMs,
      previousMedia: undefined,
      previousDurationMs: undefined,
      previousState: undefined,
      replacementStartedAt: undefined,
      updatedAt: new Date().toISOString(),
    };
    await persist(stories.map((item) => item === draft ? restored : item));
    await deleteMedia({ ...draft, media: discardedMedia, previousMedia: undefined, previousDurationMs: undefined }, false);
    log('replacement discarded', id);
  });
}

/** Hide the creator’s Story immediately and retain its data for the restore window. */
export async function deleteStory(id: string, viewer: StoryViewer, _bookshelfId?: string): Promise<void> {
  if (viewer?.role !== 'reader' && viewer?.role !== 'parent') throw new Error('Story unavailable');
  return mutate(async () => {
    if (needsCheck) throw new NeedsCheckError();
    const record = stories.find((s) => s.id === id);
    if (!record) throw new Error('Saved Story unavailable');
    if (record.readerId !== viewer.id) throw new Error('Could not delete this Story. Please try again.');
    if (record.removedAt) return;
    const removedAt = new Date().toISOString();
    await localStore.addRemovalMarker({ id, removedAt });
    try {
      await persist(stories.map((item) => item === record ? { ...item, removedAt } : item));
    } catch (error) {
      try { await localStore.clearRemovalMarker(id); }
      catch {
        stories = stories.map((item) => item === record ? { ...item, removedAt } : item);
        notify();
      }
      throw error;
    }
    log('deleted', id);
  });
}

function deletedSummary(record: LocalStoryRecord): DeletedStorySummary {
  const removedAt = Date.parse(record.removedAt!);
  const restoreUntil = Math.min(removedAt + 30 * 86400000,
    record.state === 'draft' ? Date.parse(record.createdAt) + 14 * 86400000 : Infinity);
  return {
    id: record.id,
    title: displayStoryTitle(record.title),
    requestedAt: record.removedAt!,
    restoreUntil: new Date(restoreUntil).toISOString(),
  };
}

export function listDeletedStories(viewer: StoryViewer): DeletedStorySummary[] {
  if (viewer?.role !== 'reader' && viewer?.role !== 'parent') return [];
  return stories.filter((record) => record.readerId === viewer.id && record.removedAt)
    .map(deletedSummary)
    .filter((record) => Date.parse(record.restoreUntil) > Date.now())
    .sort((left, right) => Date.parse(right.requestedAt) - Date.parse(left.requestedAt));
}

export async function restoreDeletedStory(id: string, viewer: StoryViewer): Promise<void> {
  if (viewer?.role !== 'reader' && viewer?.role !== 'parent') throw new Error('Story unavailable');
  return mutate(async () => {
    if (needsCheck) throw new NeedsCheckError();
    const record = stories.find((item) => item.id === id && item.removedAt);
    if (!record || record.readerId !== viewer.id || Date.now() >= Date.parse(deletedSummary(record).restoreUntil)) {
      throw new Error('This Story was already restored, or is no longer available.');
    }
    const { removedAt: _removedAt, ...restored } = record;
    await persist(stories.map((item) => item === record ? { ...restored, updatedAt: new Date().toISOString() } : item));
    try {
      await localStore.clearRemovalMarker(id);
    } catch (error) {
      stories = stories.map((item) => item.id === id ? { ...item, removedAt: record.removedAt } : item);
      notify();
      throw error;
    }
    log('restored', id);
  });
}

export async function restoreStory(): Promise<void> {
  throw new Error('Story unavailable');
}

function recordingPlaybackSource(record: LocalStoryRecord): StorySummary['playbackSource'] {
  if (record.media?.kind === 'sample') return sampleClipByKey[record.media.sampleKey];
  if (record.media?.kind === 'file') return localStore.resolveClipUri(record.media.relativePath);
  if (record.media?.kind === 'segments') {
    const sources = record.media.relativePaths.map((path) => localStore.resolveClipUri(path));
    return sources.length > 0 && sources.every((uri): uri is string => !!uri) ? sources : undefined;
  }
  return undefined;
}

/** Resolve saved takes through the data boundary, including bundled web samples. */
export function getDraftPlaybackSource(id: string): StorySummary['playbackSource'] {
  const draft = stories.find((record) => record.id === id && record.state === 'draft' && !record.removedAt);
  return draft ? recordingPlaybackSource(draft) : undefined;
}

function localSummary(record: LocalStoryRecord): StorySummary {
  const reader = people.find((p) => p.id === record.readerId);
  const name = reader?.displayName.trim();
  // The draft's Book/Personal choice rides onto the finished Story, mirroring hosted story_type/book_title/prompt.
  const selection = record.storySelection;
  const book = selection?.type === 'book-reading' ? selection.book : undefined;
  const fallbackTitle = book ? book.title : selection?.type === 'personal' ? selection.prompt : undefined;
  return {
    id: record.id,
    readerId: record.readerId,
    ...(record.title ? { customTitle: record.title } : {}),
    titleEditable: true,
    noteEditable: true,
    type: book ? 'book-reading' : 'personal',
    title: displayStoryTitle(record.title, fallbackTitle),
    ...(book?.title?.trim() ? { bookTitle: book.title.trim() } : {}),
    ...(book?.author ? { author: book.author } : {}),
    readerName: name || READER_FALLBACK_NAME,
    readerNameMissing: !name,
    readerImageUrl: reader?.profileImageUrl,
    createdAt: record.createdAt,
    playbackSource: recordingPlaybackSource(record),
    recoveryIncomplete: record.recoveryIncomplete,
    note: record.note,
  };
}

/** Resolve each local Bookshelf from fixture ownership and active relationships. */
function localBookshelfRole(bookshelfId: string, personId: string): StoryViewer['role'] | undefined {
  if (bookshelves.some((shelf) => shelf.id === bookshelfId && shelf.ownerId === personId)) return 'parent';
  return readerRelationships.some((member) => member.bookshelfId === bookshelfId && member.personId === personId && member.status === 'active') ? 'reader' : undefined;
}

/** Capture records so each published snapshot remains consistent. */
export function createSnapshot(records: LocalStoryRecord[], hydrated: boolean): LocalStoriesSnapshot {
  const repository: LocalStoryRepository = {
    ...fixtureStoryRepository,
    deleteStory,
    restoreStory,
    listDeletedStories: (viewer) => listDeletedStories(viewer),
    restoreDeletedStory,
    updateStoryTitle,
    updateStoryNote,
    listBookshelves(viewer) {
      if (viewer?.role !== 'reader' && viewer?.role !== 'parent') return [];
      return fixtureStoryRepository.listBookshelves(viewer).map((bookshelf) => {
        const visibleStories = repository.listStories(bookshelf.id, viewer);
        if (bookshelf.viewerRole !== 'parent') {
          return { ...bookshelf, storyCount: visibleStories.length };
        }
        const activeIds = new Set(
          readerRelationships
            .filter((relationship) => relationship.bookshelfId === bookshelf.id && relationship.status === 'active')
            .map((relationship) => relationship.personId),
        );
        const ownerId = bookshelves.find((shelf) => shelf.id === bookshelf.id)?.ownerId;
        if (ownerId && visibleStories.some((story) => story.readerId === ownerId)) {
          activeIds.add(ownerId);
        }
        return {
          ...bookshelf,
          storyCount: visibleStories.length,
          readerCount: activeIds.size,
        };
      });
    },
    getBookshelf(bookshelfId, viewer) {
      return fixtureStoryRepository.getBookshelf(bookshelfId, viewer);
    },
    listStories(bookshelfId, viewer) {
      if (viewer?.role !== 'reader' && viewer?.role !== 'parent') return [];
      const role = localBookshelfRole(bookshelfId, viewer.id);
      if (!role) return [];
      const contextualViewer = { id: viewer.id, role };
      return [
        ...fixtureStoryRepository.listStories(bookshelfId, contextualViewer),
        ...(removalMarkersUnreadable ? [] : records
          .filter((s) => !s.removedAt && s.state === 'finished' && (s.bookshelfIds ?? [s.bookshelfId]).includes(bookshelfId) && isStoryVisibleToViewer(s.readerId, contextualViewer))
          .map(localSummary)),
      ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    },

    getStory(id, viewer, bookshelfId) {
      if (viewer?.role !== 'reader' && viewer?.role !== 'parent') return undefined;
      const local = removalMarkersUnreadable ? undefined : records.find((s) => s.id === id && s.state === 'finished' && !s.removedAt);
      if (local) {
        const visible = (local.bookshelfIds ?? [local.bookshelfId]).some((id) => {
          if (bookshelfId && id !== bookshelfId) return false;
          const role = localBookshelfRole(id, viewer.id);
          return role && isStoryVisibleToViewer(local.readerId, { id: viewer.id, role });
        });
        return visible ? localSummary(local) : undefined;
      }
      return fixtureStoryRepository.getStory(id, viewer, bookshelfId);
    },

    getNextStory(bookshelfId, id, viewer) {
      const merged = repository.listStories(bookshelfId, viewer);
      const index = merged.findIndex((s) => s.id === id);
      return index < 0 ? undefined : merged[index + 1];
    },
  };

  let olderRecordingsBytes = 0;
  if (hydrated && !needsCheck) {
    try { olderRecordingsBytes = localStore.olderRecordingsBytes(fileReferences([...records, ...unknownRecords])); }
    catch { needsCheck = protectionUnreadable = recoveryPending = true; }
  }
  return {
    repository,
    getActiveDraft: (readerId, bookshelfId) => newestDraft(records, readerId, bookshelfId),
    listRecoveredRecordings: () => records.filter((s) => s.state === 'draft' && !s.removedAt && s.recovered),
    olderRecordingsBytes,
    hydrated,
    loadError,
    recoveryNotice,
    recoveryPending,
    protectionUnreadable,
    pendingTake,
    pendingTakeNeedsCheck,
    pendingTakeWriteFailed: hydrated && localStore.pendingWriteFailed(),
    recoverPendingTake,
    dismissPendingTakeCheck,
    retryPendingTake,
    discardPendingTake,
    needsCheck,
    pendingStoryRemovalRepair,
    restoreOlderStories,
    startFreshKeepingFiles,
    repairProtection,
    dismissRecoveryNotice,
    retryLoad,
  };
}

/** Read the latest snapshot outside React (for example, static route generation). */
export const localStoryRepository: LocalStoryRepository = {
  ...fixtureStoryRepository,
  deleteStory,
  restoreStory,
  listDeletedStories,
  restoreDeletedStory,
  updateStoryTitle,
  updateStoryNote,
  getBookshelf: (bookshelfId, viewer) => snapshot.repository.getBookshelf(bookshelfId, viewer),
  listBookshelves: (viewer) => snapshot.repository.listBookshelves(viewer),
  listStories: (bookshelfId, viewer) => snapshot.repository.listStories(bookshelfId, viewer),
  getStory: (id, viewer, bookshelfId) => snapshot.repository.getStory(id, viewer, bookshelfId),
  getNextStory: (bookshelfId, id, viewer) => snapshot.repository.getNextStory(bookshelfId, id, viewer),
};
