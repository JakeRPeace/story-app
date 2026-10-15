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

export type LocalStoriesSnapshot = {
  repository: StoryRepository;
  getActiveDraft(readerId: string, bookshelfId: string): LocalStoryRecord | undefined;
  hydrated: boolean;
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
const log = (action: string, id: string) => console.info(`[local-stories] ${action}`, id);

function deleteMedia(record: LocalStoryRecord) {
  if (record.media?.kind === 'file') localStore.deleteClip(record.media.relativePath);
}

/** A-06: publish changes only after the atomic manifest write succeeds. */
async function persist(next: LocalStoryRecord[]) {
  await localStore.writeManifest(JSON.stringify({ version: 1, stories: next }));
  stories = next;
  notify();
}

let queue: Promise<unknown> = Promise.resolve();

function mutate<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(hydrateLocalStories).then(operation);
  queue = result.catch(() => {});
  return result;
}

function valid(record: LocalStoryRecord): boolean {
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
      (record.media?.kind === 'file' && record.media.relativePath === `stories/${record.id}.mp4`))
  );
}

let hydration: Promise<void> | undefined;

/** Load records with relative paths and apply A-06 14-day draft expiry. */
export function hydrateLocalStories(): Promise<void> {
  return hydration ??= (async () => {
    const json = await localStore.readManifest();
    try {
      const manifest = JSON.parse(json ?? 'null');
      stories =
        manifest?.version === 1 && Array.isArray(manifest.stories)
          ? manifest.stories.filter(valid)
          : [];
    } catch {
      stories = [];
    }
    await cleanupExpiredDrafts();
    notify(true);
  })().catch(() => {
    hydration = undefined;
    throw new Error('Story storage unavailable');
  });
}

/** A-06: expire drafts after 14 days and remove finished records with missing files. */
export async function cleanupExpiredDrafts(): Promise<void> {
  const cutoff = Date.now() - DRAFT_RETENTION_DAYS * 86400000;
  const removed = stories.filter((s) =>
    s.state === 'draft'
      ? Date.parse(s.updatedAt) < cutoff
      : s.media?.kind === 'file' && !localStore.resolveClipUri(s.media.relativePath),
  );
  if (removed.length) {
    await persist(stories.filter((s) => !removed.includes(s)));
    removed.forEach(deleteMedia);
  }
}

/** A-06: find the one active draft for a Reader on this Bookshelf. */
export const getActiveDraft = (readerId: string, bookshelfId: string) =>
  stories.find(
    (s) => s.state === 'draft' && s.readerId === readerId && s.bookshelfId === bookshelfId,
  );

/** A-06: replace the Reader's active draft on this Bookshelf; log ids only. */
export function createDraft(readerId: string, bookshelfId: string): Promise<LocalStoryRecord> {
  return mutate(async () => {
    const previous = getActiveDraft(readerId, bookshelfId);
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
    await persist([...stories.filter((s) => s !== previous), draft]);
    if (previous) deleteMedia(previous);
    log('created', draft.id);
    return draft;
  });
}

function draftById(id: string) {
  const draft = stories.find((s) => s.id === id && s.state === 'draft');
  if (!draft) throw new Error('Draft unavailable');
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
        ? { kind: 'file', relativePath: await localStore.importClip(clip.sourceUri, id) }
        : { kind: 'sample', sampleKey: clip.sampleKey };
    await persist(
      stories.map((s) =>
        s === draft ? { ...s, media, durationMs, updatedAt: new Date().toISOString() } : s,
      ),
    );
    if (draft.media?.kind === 'file' && media.kind !== 'file') deleteMedia(draft);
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
  };
}

/** Read the latest snapshot outside React (for example, static route generation). */
export const localStoryRepository: StoryRepository = {
  ...fixtureStoryRepository,
  listStories: (bookshelfId) => snapshot.repository.listStories(bookshelfId),
  getStory: (id) => snapshot.repository.getStory(id),
  getNextStory: (bookshelfId, id) => snapshot.repository.getNextStory(bookshelfId, id),
};
