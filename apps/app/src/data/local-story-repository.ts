import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { people, readerRelationships } from '@/fixtures/family';
import { sampleClipByKey } from '@/fixtures/sample-media';
import { displayStoryTitle } from './story-summary';
import {
  fixtureStoryRepository,
  isStoryVisibleToViewer,
  READER_FALLBACK_NAME,
  type LocalStoryRepository,
  type StorySummary,
} from './story-repository';
import { localStore } from './local-store';
import { clearDraftReminder } from './draft-expiry-notice';

import { checkProtection, cleanupManifest, fileReferences, loadManifest, NeedsCheckError, persistManifest, recoverMissingMedia, repairPendingStoryRemovals as repairRemovalLog, sanitizeStoryNote, sanitizeStoryTitle, validManifestRecord as valid, restoreFromNewestBackup, startFresh, type PendingStoryRemovalRepairSummary, type PendingTake, type RestoreResult, type ManifestRecord as LocalStoryRecord } from './local-manifest-core';

export type { ManifestRecord as LocalStoryRecord } from './local-manifest-core';
export { DRAFT_RETENTION_DAYS } from './local-manifest-core';

let stories: LocalStoryRecord[] = [];
let unknownRecords: unknown[] = [];
let loadError = false;
let recoveryNotice = false;
let recoveryPending = false;
let protectionUnreadable = false;
let pendingTake: PendingTake | null = null;
let pendingTakeNeedsCheck = false;
let needsCheck = false;
let storageNeedsCheck = false;
let pendingStoryRemovalRepair: PendingStoryRemovalRepairSummary | null = null;

export type LocalStoriesSnapshot = {
  repository: LocalStoryRepository;
  getActiveDraft(readerId: string, bookshelfId: string): LocalStoryRecord | undefined;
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
  if (localStore.mergeBeforeWrite) {
    const stored = await readRecords();
    if (loadError) throw new Error('Story storage unavailable');
    const known = new Map(stories.map((record) => [record.id, record]));
    const current = new Map(stored.records.map((record) => [record.id, record]));
    // Apply only this tab's edits, preserving concurrent updates and deletions.
    next = next.flatMap((record) => {
      const previous = known.get(record.id);
      if (!previous) return [record];
      const fresh = current.get(record.id);
      if (!fresh) return [];
      const fields = Object.keys({ ...previous, ...record }) as (keyof LocalStoryRecord)[];
      const changes = Object.fromEntries(fields
        .filter((field) => record[field] !== previous[field])
        .map((field) => [field, record[field]]));
      return [{ ...fresh, ...changes }];
    });
    next.push(...stored.records.filter((record) => !known.has(record.id)));
    unknownRecords = stored.unknown;
  }
  await persistManifest(localStore, next, unknownRecords, undefined, stories);
  stories = next;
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
      } catch {
        pendingTakeNeedsCheck = true;
        pendingTake = null;
        try { await localStore.quarantinePendingTake(); } catch { /* The unreadable marker still protects the cache. */ }
      }
      if (pendingTake && !localStore.pendingTakeFilesExist(pendingTake)) {
        localStore.clearPendingTake();
        log('pending dropped', pendingTake.draftId);
        pendingTake = null;
      }
      try { await localStore.checkCameraCache(); } catch { pendingTakeNeedsCheck = true; }
      pendingTakeNeedsCheck ||= localStore.pendingTakeNeedsCheck();
      const loaded = await readRecords();
      stories = loaded.records;
      unknownRecords = loaded.unknown;
      stories = await recoverMissingMedia(localStore, stories, unknownRecords, Date.now());
      pendingTake = localStore.readPendingTake();
      await refreshProtection();
      if (!needsCheck && !pendingTakeNeedsCheck) {
        const swept = localStore.sweepCameraCache();
        if (swept !== undefined) log('camera cache swept');
      }
      const hasDurablePendingTake = !localStore.pendingWriteFailed() || localStore.pendingTakeMarkerExists();
      if (!needsCheck && !pendingTakeNeedsCheck && hasDurablePendingTake && pendingTake && (
        localStore.sourceExists(localStore.pendingTakeUri(pendingTake)) ||
        (pendingTake.importPath && (fileReferences([...stories, ...unknownRecords]).has(pendingTake.importPath) ||
          localStore.resolveClipUri(pendingTake.importPath) || localStore.resolveClipUri(`${pendingTake.importPath}.tmp`)))
      )) {
        await importPendingTake().catch(() => log('pending save deferred', pendingTake?.draftId));
      }
      if (!needsCheck && !pendingTakeNeedsCheck && pendingTake && localStore.tombstones().includes(pendingTake.draftId)) await removePendingTake();
      try { await cleanupExpiredDrafts(); } catch { /* Keep loaded Stories available when maintenance must wait. */ }
    } catch {
      loadError = true;
      log('load failed');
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

/** Expire ordinary drafts from creation, drop unusable drafts, dedupe, then sweep unreferenced takes. */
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
const newestDraft = (records: LocalStoryRecord[], readerId: string, bookshelfId: string) =>
  records.filter(
    (s) => s.state === 'draft' && !s.recovered && s.readerId === readerId && s.bookshelfId === bookshelfId,
  ).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
export const getActiveDraft = (readerId: string, bookshelfId: string) => newestDraft(stories, readerId, bookshelfId);
export const listRecoveredRecordings = () => snapshot.listRecoveredRecordings();

function newDraft(readerId: string, bookshelfId: string): LocalStoryRecord {
  const now = new Date().toISOString();
  return {
    id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    readerId, bookshelfId, state: 'draft', createdAt: now, updatedAt: now, media: null,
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
      const previousMedia = existing.previousMedia ?? (take.replaceExistingMedia ? existing.media ?? undefined : undefined);
      const previousDurationMs = take.replaceExistingMedia
        ? existing.previousMedia ? existing.previousDurationMs : existing.durationMs
        : existing.previousDurationMs;
      const record = {
        ...existing,
        updatedAt: restoredAt,
        durationMs: (take.replaceExistingMedia ? 0 : existing.durationMs ?? 0) + take.durationMs,
        media,
        ...(previousMedia ? { previousMedia } : { previousMedia: undefined }),
        ...(previousDurationMs === undefined ? { previousDurationMs: undefined } : { previousDurationMs }),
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

/** reuseExistingDraft returns the active draft without changing its saved take. */
export function createDraft(readerId: string, bookshelfId: string, options?: { reuseExistingDraft?: boolean }): Promise<LocalStoryRecord> {
  return mutate(async () => {
    if (pendingTake && !stories.some((record) => record.id === pendingTake?.draftId && record.recovered)) throw new DraftExistsError();
    const previous = getActiveDraft(readerId, bookshelfId);
    if (previous?.media) {
      if (!options?.reuseExistingDraft) throw new DraftExistsError();
      return previous;
    }
    const draft = newDraft(readerId, bookshelfId);
    const replaced = stories.filter((s) => !needsCheck && s.state === 'draft' && !s.recovered &&
      s.readerId === readerId && s.bookshelfId === bookshelfId);
    await persist([...stories.filter((s) => !replaced.includes(s)), draft]);
    for (const record of replaced) await deleteMedia(record);
    log('created', draft.id);
    return draft;
  });
}

function draftById(id: string) {
  const draft = stories.find((s) => s.id === id && s.state === 'draft');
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
      const previousMedia = previous?.previousMedia ?? (take.replaceExistingMedia ? previous?.media ?? undefined : undefined);
      const previousDurationMs = take.replaceExistingMedia
        ? previous?.previousMedia ? previous.previousDurationMs : previous?.durationMs
        : previous?.previousDurationMs;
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
        ...(previousMedia ? { previousMedia } : { previousMedia: undefined }),
        ...(previousDurationMs === undefined ? { previousDurationMs: undefined } : { previousDurationMs }),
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

async function finishRecording(draft: LocalStoryRecord, readerId?: string, options?: { note?: string; title?: string }): Promise<void> {
  if ((draft.recovered || draft.readerId === 'unknown-reader') &&
    (!readerId || draft.readerId === 'unknown-reader' || draft.readerId !== readerId)) {
    throw new Error('Only the assigned Reader can add this recording');
  }
  if (!recordingPlaybackSource(draft)) {
    throw new Error('Clip unavailable');
  }
  await persist(
    stories.map((s) =>
      s === draft ? {
        ...s,
        previousMedia: undefined,
        previousDurationMs: undefined,
        ...(options ? { note: sanitizeStoryNote(options.note) } : {}),
        ...(options ? { title: sanitizeStoryTitle(options.title) } : {}),
        recovered: undefined,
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
}

/** Only the assigned Reader may add a recovered recording to the Bookshelf. */
export function keepRecoveredRecording(id: string, readerId: string): Promise<void> {
  return mutate(() => finishRecording(recoveredRecordingById(id), readerId));
}

/** A-06: finish via an atomic manifest write before publishing; log ids only. */
export function finishDraft(id: string, readerId?: string, options?: { note?: string; title?: string }): Promise<void> {
  return mutate(() => finishRecording(draftById(id), readerId, options));
}

/** Only the owning Reader may change a saved Story title; Parents stay read-only. */
export function updateStoryTitle(id: string, title: string | undefined, viewer: { id: string; role: string }): Promise<void> {
  return mutate(async () => {
    if (viewer.role !== 'reader') throw new Error('Only the owning Reader can edit this Story title');
    const record = stories.find((item) => item.id === id && item.state === 'finished');
    if (!record || record.readerId !== viewer.id) throw new Error('Story unavailable to this Reader');
    const nextTitle = sanitizeStoryTitle(title);
    await persist(stories.map((item) => item === record
      ? { ...item, ...(nextTitle ? { title: nextTitle } : { title: undefined }), updatedAt: new Date().toISOString() }
      : item));
  });
}

/** A-06: remove the draft atomically before deleting its media; log ids only. */
export function discardDraft(id: string): Promise<void> {
  return mutate(async () => {
    if (needsCheck) throw new NeedsCheckError();
    const draft = draftById(id);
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
      media: draft.previousMedia,
      durationMs: draft.previousDurationMs,
      previousMedia: undefined,
      previousDurationMs: undefined,
      updatedAt: new Date().toISOString(),
    };
    await persist(stories.map((item) => item === draft ? restored : item));
    await deleteMedia({ ...draft, media: discardedMedia, previousMedia: undefined, previousDurationMs: undefined }, false);
    log('replacement discarded', id);
  });
}

/** Remove the entire Story, including its note, before deleting its media. */
export function deleteStory(id: string): Promise<void> {
  return mutate(async () => {
    if (needsCheck) throw new NeedsCheckError();
    const record = stories.find((s) => s.id === id);
    if (!record) throw new Error('Saved Story unavailable');
    await persist(stories.filter((s) => s !== record));
    await deleteMedia(record);
    log('deleted', id);
  });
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
  const draft = stories.find((record) => record.id === id && record.state === 'draft');
  return draft ? recordingPlaybackSource(draft) : undefined;
}

function localSummary(record: LocalStoryRecord): StorySummary {
  const reader = people.find((p) => p.id === record.readerId);
  const name = reader?.displayName.trim();
  return {
    id: record.id,
    readerId: record.readerId,
    ...(record.title ? { customTitle: record.title } : {}),
    titleEditable: true,
    type: 'personal',
    title: displayStoryTitle(record.title),
    readerName: name || READER_FALLBACK_NAME,
    readerNameMissing: !name,
    readerImageUrl: reader?.profileImageUrl,
    createdAt: record.createdAt,
    playbackSource: recordingPlaybackSource(record),
    note: record.note,
  };
}

/** Capture records so each published snapshot remains consistent. */
export function createSnapshot(records: LocalStoryRecord[], hydrated: boolean): LocalStoriesSnapshot {
  const repository: LocalStoryRepository = {
    ...fixtureStoryRepository,
    deleteStory,
    updateStoryTitle,
    listBookshelves(viewer) {
      return fixtureStoryRepository.listBookshelves(viewer).map((bookshelf) => ({
        ...bookshelf,
        storyCount: repository.listStories(bookshelf.id, viewer).length,
      }));
    },
    getBookshelf(bookshelfId, viewer) {
      return fixtureStoryRepository.getBookshelf(bookshelfId, viewer);
    },
    listStories(bookshelfId, viewer) {
      return [
        ...fixtureStoryRepository.listStories(bookshelfId, viewer),
        ...records
          .filter((s) => s.state === 'finished' && s.bookshelfId === bookshelfId && isStoryVisibleToViewer(s.readerId, viewer))
          .map(localSummary),
      ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    },

    getStory(id, viewer, bookshelfId) {
      const local = records.find((s) => s.id === id && s.state === 'finished');
      if (local) {
        const onBookshelf = bookshelfId === undefined || local.bookshelfId === bookshelfId;
        return onBookshelf && isStoryVisibleToViewer(local.readerId, viewer) ? localSummary(local) : undefined;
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
    listRecoveredRecordings: () => records.filter((s) => s.state === 'draft' && s.recovered),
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
  updateStoryTitle,
  getBookshelf: (bookshelfId, viewer) => snapshot.repository.getBookshelf(bookshelfId, viewer),
  listBookshelves: (viewer) => snapshot.repository.listBookshelves(viewer),
  listStories: (bookshelfId, viewer) => snapshot.repository.listStories(bookshelfId, viewer),
  getStory: (id, viewer, bookshelfId) => snapshot.repository.getStory(id, viewer, bookshelfId),
  getNextStory: (bookshelfId, id, viewer) => snapshot.repository.getNextStory(bookshelfId, id, viewer),
};
