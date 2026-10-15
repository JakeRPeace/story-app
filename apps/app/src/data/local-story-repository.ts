import { useSyncExternalStore } from 'react';
import { people } from '@/fixtures/family';
import { sampleClipByKey } from '@/fixtures/sample-media';
import {
  fixtureStoryRepository,
  PERSONAL_STORY_FALLBACK_TITLE,
  READER_FALLBACK_NAME,
  type StoryRepository,
  type StorySummary,
} from './story-repository';
import { localStore } from './local-store';
import { canCleanUp, orphanClips, type ManifestLoad } from './sweep-policy';

export type LocalStoryRecord = {
  id: string;
  readerId: string;
  bookshelfId: string;
  state: 'draft' | 'finished';
  createdAt: string;
  updatedAt: string;
  durationMs?: number;
  media: { kind: 'file'; relativePath: string } | { kind: 'sample'; sampleKey: string } | null;
};

export const DRAFT_RETENTION_DAYS = 14;

let stories: LocalStoryRecord[] = [];
let unknownRecords: unknown[] = [];
let loadError = false;
let manifestLoad: ManifestLoad = 'missing';

export type LocalStoriesSnapshot = {
  repository: StoryRepository;
  getActiveDraft(readerId: string, bookshelfId: string): LocalStoryRecord | undefined;
  hydrated: boolean;
  loadError: boolean;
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
const log = (action: string, value?: string | number) => {
  if (__DEV__) console.info(`[local-stories] ${action}`, ...(value === undefined ? [] : [value]));
};

function deleteMedia(record: LocalStoryRecord) {
  if (record.media?.kind === 'file') localStore.deleteClip(record.media.relativePath);
}

/** A-06: publish changes only after the atomic manifest write succeeds. */
async function persist(next: LocalStoryRecord[]) {
  if (localStore.mergeBeforeWrite) {
    const stored = await readRecords();
    if (loadError) throw new Error('Story storage unavailable');
    const knownIds = new Set(stories.map((record) => record.id));
    next = [...next, ...stored.records.filter((record) => !knownIds.has(record.id))];
    unknownRecords = stored.unknown;
  }
  await localStore.writeManifest(JSON.stringify({ version: 1, stories: [...next, ...unknownRecords] }));
  stories = next;
  notify();
}

let queue: Promise<unknown> = Promise.resolve();

function mutate<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(hydrateLocalStories).then(async () => {
    if (loadError) throw new Error('Story storage unavailable');
    if (localStore.mergeBeforeWrite) {
      const loaded = await readRecords();
      if (loadError) throw new Error('Story storage unavailable');
      stories = loaded.records;
      unknownRecords = loaded.unknown;
      notify();
    }
    return operation();
  });
  queue = result.catch(() => {});
  return result;
}

function valid(value: unknown): value is LocalStoryRecord {
  const record = value as LocalStoryRecord;
  return (
    !!record &&
    typeof record.id === 'string' &&
    /^local-[a-z0-9-]+$/.test(record.id) &&
    typeof record.readerId === 'string' &&
    typeof record.bookshelfId === 'string' &&
    ['draft', 'finished'].includes(record.state) &&
    Number.isFinite(Date.parse(record.createdAt)) &&
    Number.isFinite(Date.parse(record.updatedAt)) &&
    (record.media === null ||
      (record.media?.kind === 'sample' &&
        sampleClipByKey[record.media.sampleKey] !== undefined) ||
      (record.media?.kind === 'file' && typeof record.media.relativePath === 'string' &&
        /^stories\/[a-z0-9-]+-[a-z0-9]+\.mp4$/.test(record.media.relativePath) &&
        record.media.relativePath.startsWith(`stories/${record.id}-`)))
  );
}

let hydration: Promise<void> | undefined;

async function readRecords() {
  const json = await localStore.readManifest();
  if (json === null) {
    manifestLoad = 'missing';
    return { records: [], unknown: [] };
  }
  let manifest;
  try {
    manifest = JSON.parse(json);
    if (manifest?.version !== 1 || !Array.isArray(manifest.stories)) throw new Error('Invalid manifest');
  } catch {
    manifestLoad = 'quarantined';
    loadError = true;
    await localStore.quarantineManifest(json);
    log('manifest quarantined');
    return { records: [], unknown: [] };
  }
  manifestLoad = 'ok';
  return {
    records: manifest.stories.filter(valid) as LocalStoryRecord[],
    unknown: manifest.stories.filter((record: unknown) => !valid(record)) as unknown[],
  };
}

/** Load durable records, preserving unknown data and publishing failures to screens. */
export function hydrateLocalStories(): Promise<void> {
  return hydration ??= (async () => {
    loadError = false;
    try {
      const loaded = await readRecords();
      stories = loaded.records;
      unknownRecords = loaded.unknown;
      if (manifestLoad === 'missing' && (localStore.listClipPaths().length > 0 || localStore.corruptBackupExists())) {
        loadError = true;
      }
      await cleanupExpiredDrafts();
    } catch {
      loadError = true;
      log('load failed');
    }
    notify(true);
  })();
}

export function retryLoad(): Promise<void> {
  hydration = undefined;
  return hydrateLocalStories();
}

localStore.subscribe(() => {
  queue = queue.then(retryLoad).catch(() => {});
});

/** Expire from creation, drop unusable drafts, dedupe, then sweep unreferenced takes. */
export async function cleanupExpiredDrafts(): Promise<void> {
  const clipPaths = localStore.listClipPaths();
  // Never sweep while any manifest.corrupt-* backup exists.
  const allowed = canCleanUp({ manifest: manifestLoad, clipPaths, corruptBackupExists: localStore.corruptBackupExists() });
  if (!allowed) {
    log('cleanup skipped', clipPaths.length);
    return;
  }
  const cutoff = Date.now() - DRAFT_RETENTION_DAYS * 86400000;
  const removed: LocalStoryRecord[] = [];
  const kept: LocalStoryRecord[] = [];
  for (const record of [...stories].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))) {
    let reason;
    if (record.state === 'draft' && Date.parse(record.createdAt) < cutoff) reason = 'expired';
    else if (record.state === 'draft' && record.media === null) reason = 'empty draft';
    else if (record.media?.kind === 'file' && !localStore.resolveClipUri(record.media.relativePath)) reason = 'missing file';
    else if (record.state === 'draft' && kept.some((s) => s.state === 'draft' &&
      s.readerId === record.readerId && s.bookshelfId === record.bookshelfId)) reason = 'duplicate draft';
    if (reason) {
      log(reason, record.id);
      removed.push(record);
    } else kept.push(record);
  }
  // Persist before deleting anything, so failed cleanup retains loaded records and files.
  if (removed.length) await persist(kept);
  const referenced = new Set(stories.flatMap((record) =>
    record.media?.kind === 'file' ? [record.media.relativePath] : []));
  // Unknown records may belong to a newer schema; retain their referenced files too.
  for (const record of unknownRecords) {
    const path = (record as { media?: { relativePath?: unknown } } | null)?.media?.relativePath;
    if (typeof path === 'string') referenced.add(path);
  }
  let count = 0;
  for (const path of orphanClips(clipPaths, referenced, allowed)) {
    localStore.deleteClip(path);
    count++;
  }
  log('orphan swept', count);
}

export class DraftExistsError extends Error {
  constructor() {
    super('A draft already exists');
    this.name = 'DraftExistsError';
  }
}

/** A-06: find the one active draft for a Reader on this Bookshelf. */
export const getActiveDraft = (readerId: string, bookshelfId: string) =>
  stories.filter(
    (s) => s.state === 'draft' && s.readerId === readerId && s.bookshelfId === bookshelfId,
  ).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];

/** A-06: replace the Reader's active draft on this Bookshelf; log ids only. */
export function createDraft(readerId: string, bookshelfId: string, options?: { replace?: boolean }): Promise<LocalStoryRecord> {
  return mutate(async () => {
    const previous = getActiveDraft(readerId, bookshelfId);
    if (previous?.media) {
      if (!options?.replace) throw new DraftExistsError();
      return previous;
    }
    const now = new Date().toISOString();
    const draft: LocalStoryRecord = {
      id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
      readerId,
      bookshelfId,
      state: 'draft',
      createdAt: now,
      updatedAt: now,
      media: null,
    };
    const replaced = stories.filter((s) => s.state === 'draft' &&
      s.readerId === readerId && s.bookshelfId === bookshelfId);
    await persist([...stories.filter((s) => !replaced.includes(s)), draft]);
    replaced.forEach(deleteMedia);
    log('created', draft.id);
    return draft;
  });
}

function draftById(id: string) {
  const draft = stories.find((s) => s.id === id && s.state === 'draft');
  if (!draft || getActiveDraft(draft.readerId, draft.bookshelfId) !== draft) throw new Error('Draft unavailable');
  return draft;
}

/** A-06: save relative media paths with an atomic manifest write; log ids only. */
export function saveDraftClip(
  id: string,
  clip: { sourceUri: string } | { sampleKey: string },
  durationMs: number,
) {
  return mutate(async () => {
    const draft = draftById(id);
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > 1800000) {
      throw new Error('Invalid duration');
    }
    if ('sampleKey' in clip && !sampleClipByKey[clip.sampleKey]) throw new Error('Unknown sample');
    const media: NonNullable<LocalStoryRecord['media']> =
      'sourceUri' in clip
        ? { kind: 'file', relativePath: await localStore.copyClipIn(clip.sourceUri, id) }
        : { kind: 'sample', sampleKey: clip.sampleKey };
    try {
      await persist(
        stories.map((s) =>
          s === draft ? { ...s, media, durationMs, updatedAt: new Date().toISOString() } : s,
        ),
      );
    } catch (error) {
      if (media.kind === 'file' && !await localStore.manifestReferences(media.relativePath)) {
        localStore.deleteClip(media.relativePath);
      }
      throw error;
    }
    if ('sourceUri' in clip) localStore.deleteSource(clip.sourceUri);
    if (draft.media?.kind === 'file') deleteMedia(draft);
    log('saved', id);
  });
}

/** A-06: finish via an atomic manifest write before publishing; log ids only. */
export function finishDraft(id: string): Promise<void> {
  return mutate(async () => {
    const draft = draftById(id);
    if (
      !draft.media ||
      (draft.media.kind === 'file' && !localStore.resolveClipUri(draft.media.relativePath))
    ) {
      throw new Error('Clip unavailable');
    }
    await persist(
      stories.map((s) =>
        s === draft ? { ...s, state: 'finished', updatedAt: new Date().toISOString() } : s,
      ),
    );
    log('finished', id);
  });
}

/** A-06: remove the draft atomically before deleting its media; log ids only. */
export function discardDraft(id: string): Promise<void> {
  return mutate(async () => {
    const draft = draftById(id);
    await persist(stories.filter((s) => s !== draft));
    deleteMedia(draft);
    log('discarded', id);
  });
}

function localSummary(record: LocalStoryRecord): StorySummary {
  const reader = people.find((p) => p.id === record.readerId);
  const name = reader?.displayName.trim();
  return {
    id: record.id,
    type: 'personal',
    title: PERSONAL_STORY_FALLBACK_TITLE,
    readerName: name || READER_FALLBACK_NAME,
    readerNameMissing: !name,
    readerImageUrl: reader?.profileImageUrl,
    createdAt: record.createdAt,
    playbackSource:
      record.media?.kind === 'sample'
        ? sampleClipByKey[record.media.sampleKey]
        : record.media?.kind === 'file'
          ? localStore.resolveClipUri(record.media.relativePath)
          : undefined,
  };
}

/** Capture records so each published snapshot remains consistent. */
function createSnapshot(records: LocalStoryRecord[], hydrated: boolean): LocalStoriesSnapshot {
  const repository: StoryRepository = {
    ...fixtureStoryRepository,
    listStories(bookshelfId) {
      return [
        ...fixtureStoryRepository.listStories(bookshelfId),
        ...records
          .filter((s) => s.state === 'finished' && s.bookshelfId === bookshelfId)
          .map(localSummary),
      ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    },

    getStory(id) {
      const local = records.find((s) => s.id === id && s.state === 'finished');
      return local ? localSummary(local) : fixtureStoryRepository.getStory(id);
    },

    getNextStory(bookshelfId, id) {
      const merged = repository.listStories(bookshelfId);
      const index = merged.findIndex((s) => s.id === id);
      return index < 0 ? undefined : merged[index + 1];
    },
  };

  return {
    repository,
    getActiveDraft: (readerId, bookshelfId) =>
      records.find(
        (s) => s.state === 'draft' && s.readerId === readerId && s.bookshelfId === bookshelfId,
      ),
    hydrated,
    loadError,
    retryLoad,
  };
}

/** Read the latest snapshot outside React (for example, static route generation). */
export const localStoryRepository: StoryRepository = {
  ...fixtureStoryRepository,
  listStories: (bookshelfId) => snapshot.repository.listStories(bookshelfId),
  getStory: (id) => snapshot.repository.getStory(id),
  getNextStory: (bookshelfId, id) => snapshot.repository.getNextStory(bookshelfId, id),
};
