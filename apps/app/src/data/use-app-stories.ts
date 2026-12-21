import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { reportClientFailure, withFailurePhase } from './client-failure-reporting';
import { supabaseStoriesSelected } from './hosted-preview';
import {
  libraryRemoteAccessKey,
  libraryLoadError,
  libraryRemoteCacheKey,
  shouldRefetchLibraryRemote,
  trimLibraryRemoteCache,
} from './library-remote-cache';
import { useLocalStories } from './local-story-repository';
import { remoteStorySnapshot } from './remote-story-snapshot';
import { supabaseStoryRepository } from './supabase-story-repository';
import type { BookshelfSummary, StorySummary, StoryViewer } from './story-repository';

type RemoteState = {
  key: string;
  shelves: BookshelfSummary[];
  stories: Map<string, StorySummary[]>;
  error: boolean;
};

type CachedRemote = {
  key: string;
  shelves: BookshelfSummary[];
  stories: Map<string, StorySummary[]>;
  fetchedAt: number;
};

type InflightRemote = {
  generation: number;
  promise: Promise<CachedRemote>;
};

const libraryRemoteByKey = new Map<string, CachedRemote>();
const libraryRemoteInflight = new Map<string, InflightRemote>();
let libraryRemoteGeneration = 0;
let libraryRemoteScope: string | undefined;

/** Drop every hosted Library snapshot and in-flight fetch after a write. */
export function invalidateLibraryRemoteCache(): void {
  libraryRemoteGeneration += 1;
  libraryRemoteByKey.clear();
  libraryRemoteInflight.clear();
}

async function loadLibraryRemote(
  cacheKey: string,
  viewer: StoryViewer,
  storyId?: string,
): Promise<CachedRemote> {
  const existing = libraryRemoteInflight.get(cacheKey);
  // Never reuse an in-flight fetch that started before the last write invalidation.
  if (existing && existing.generation === libraryRemoteGeneration) return existing.promise;

  const generation = libraryRemoteGeneration;
  const pending = (async (): Promise<CachedRemote> => {
    const shelves = await supabaseStoryRepository.listBookshelves(viewer);
    const entries = await Promise.all(shelves.map(async (shelf) => [
      shelf.id, await Promise.resolve().then(() => supabaseStoryRepository.listStories(shelf.id, viewer)).catch((error: unknown) => { throw withFailurePhase('listStoriesForShelf', error); }),
    ] as const));
    const playable = storyId ? await supabaseStoryRepository.getStory(storyId, viewer) : undefined;
    const stories = new Map(entries.map(([id, rows]) => [id,
      rows.map((row) => row.id === playable?.id ? playable : row),
    ]));
    const snapshot: CachedRemote = {
      key: cacheKey,
      shelves,
      stories,
      fetchedAt: Date.now(),
    };
    if (generation === libraryRemoteGeneration) {
      libraryRemoteByKey.set(cacheKey, snapshot);
      trimLibraryRemoteCache(libraryRemoteByKey);
    }
    return snapshot;
  })();

  libraryRemoteInflight.set(cacheKey, { generation, promise: pending });
  try {
    return await pending;
  } finally {
    const current = libraryRemoteInflight.get(cacheKey);
    if (current?.promise === pending) {
      libraryRemoteInflight.delete(cacheKey);
    }
  }
}

function afterLibraryWrite(reload: () => void): void {
  invalidateLibraryRemoteCache();
  reload();
}

/** Local drafts keep their recovery contract; hosted reads await RLS responses. */
export function useAppStories(storyId?: string) {
  const local = useLocalStories();
  const { session } = useAuth();
  const viewer = resolveStoryViewer(session);
  const [revision, reload] = useReducer((value: number) => value + 1, 0);
  const [remote, setRemote] = useState<RemoteState>();
  const [remoteScope, setRemoteScope] = useState<string | undefined>(undefined);
  const appliedRevision = useRef<number | undefined>(undefined);
  const viewerId = viewer?.id;
  const viewerRole = viewer?.role;
  const accessKey = libraryRemoteAccessKey(session?.identity.bookshelfRoles);
  const nextScope = viewerId && viewerRole ? JSON.stringify([viewerId, viewerRole, accessKey]) : undefined;
  const key = JSON.stringify([viewerId, viewerRole, accessKey, storyId, revision]);

  // Reset rendered data when the auth scope changes. React rerenders before
  // committing children, so the previous viewer's snapshot cannot be shown.
  if (remoteScope !== nextScope) {
    setRemoteScope(nextScope);
    setRemote(undefined);
  }

  // Clear process-wide snapshots when the committed viewer scope changes.
  useEffect(() => {
    if (nextScope !== libraryRemoteScope) {
      invalidateLibraryRemoteCache();
      libraryRemoteScope = nextScope;
    }
  }, [nextScope]);

  useFocusEffect(useCallback(() => {
    if (!supabaseStoriesSelected || !viewerId || !viewerRole) return;
    let active = true;
    const cacheKey = libraryRemoteCacheKey(viewerId, accessKey, storyId);
    const cached = libraryRemoteByKey.get(cacheKey);
    if (cached) {
      // Map insertion order is the LRU order; focused snapshots remain warm.
      libraryRemoteByKey.delete(cacheKey);
      libraryRemoteByKey.set(cacheKey, cached);
    }
    const force = appliedRevision.current !== revision;
    const refetch = shouldRefetchLibraryRemote({
      cacheKey,
      cachedKey: cached?.key,
      fetchedAt: cached?.fetchedAt,
      now: Date.now(),
      force,
    });

    // Stale-while-revalidate: paint the last good snapshot immediately when the key matches.
    if (cached && cached.key === cacheKey) {
      setRemote({ key, shelves: cached.shelves, stories: cached.stories, error: false });
    }

    if (!refetch) {
      appliedRevision.current = revision;
      return () => { active = false; };
    }

    void (async () => {
      try {
        const snapshot = await loadLibraryRemote(cacheKey, { id: viewerId, role: viewerRole }, storyId);
        if (active) {
          appliedRevision.current = revision;
          setRemote({ key, shelves: snapshot.shelves, stories: snapshot.stories, error: false });
        }
      } catch (error) {
        libraryRemoteByKey.delete(cacheKey);
        reportClientFailure({ source: 'library.remote', error });
        // Fail closed: cloud errors never fall back to fixtures.
        if (active) setRemote({ key, shelves: [], stories: new Map(), error: true });
      }
    })();
    return () => { active = false; };
  }, [viewerId, viewerRole, accessKey, key, storyId, revision, setRemote]));

  const current = remote?.key === key ? remote : undefined;
  const repository = useMemo(() => remoteStorySnapshot(viewerId ?? '', current?.shelves ?? [], current?.stories ?? new Map(), {
    updateStoryTitle: async (...args) => {
      await supabaseStoryRepository.updateStoryTitle(...args);
      afterLibraryWrite(reload);
    },
    updateStoryNote: async (...args) => {
      await supabaseStoryRepository.updateStoryNote(...args);
      afterLibraryWrite(reload);
    },
    deleteStory: async (storyId, currentViewer, bookshelfId, creator) => {
      await supabaseStoryRepository.deleteStory(storyId, currentViewer, bookshelfId, creator);
      afterLibraryWrite(reload);
    },
    restoreStory: async (storyId, currentViewer, bookshelfId) => {
      await supabaseStoryRepository.restoreStory(storyId, currentViewer, bookshelfId);
      afterLibraryWrite(reload);
    },
    listDeletedStories: (currentViewer) => supabaseStoryRepository.listDeletedStories(currentViewer),
    restoreDeletedStory: async (storyId, currentViewer) => {
      await supabaseStoryRepository.restoreDeletedStory(storyId, currentViewer);
      afterLibraryWrite(reload);
    },
  }), [viewerId, current, reload]);

  return supabaseStoriesSelected ? {
    ...local,
    repository,
    hosted: true,
    hydrated: local.hydrated && (!viewerId || !!current),
    loadError: libraryLoadError(local.loadError, current?.error, remoteScope === nextScope ? remote?.error : false),
    retryLoad: async () => { await local.retryLoad(); reload(); },
  } : { ...local, hosted: false };
}
