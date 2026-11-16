import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useReducer, useRef, useState } from 'react';
import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { supabaseStoriesSelected } from './hosted-preview';
import {
  libraryRemoteAccessKey,
  libraryRemoteCacheKey,
  shouldRefetchLibraryRemote,
} from './library-remote-cache';
import { updateStoryNote, useLocalStories } from './local-story-repository';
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

const libraryRemoteByKey = new Map<string, CachedRemote>();
const libraryRemoteInflight = new Map<string, Promise<CachedRemote>>();

async function loadLibraryRemote(
  cacheKey: string,
  viewer: StoryViewer,
  storyId?: string,
): Promise<CachedRemote> {
  const existing = libraryRemoteInflight.get(cacheKey);
  if (existing) return existing;

  const pending = (async (): Promise<CachedRemote> => {
    const shelves = await supabaseStoryRepository.listBookshelves(viewer);
    const entries = await Promise.all(shelves.map(async (shelf) => [
      shelf.id, await supabaseStoryRepository.listStories(shelf.id, viewer),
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
    libraryRemoteByKey.set(cacheKey, snapshot);
    return snapshot;
  })();

  libraryRemoteInflight.set(cacheKey, pending);
  try {
    return await pending;
  } finally {
    if (libraryRemoteInflight.get(cacheKey) === pending) {
      libraryRemoteInflight.delete(cacheKey);
    }
  }
}

/** Local drafts keep their recovery contract; hosted reads await RLS responses. */
export function useAppStories(storyId?: string) {
  const local = useLocalStories();
  const { session } = useAuth();
  const viewer = resolveStoryViewer(session);
  const [revision, reload] = useReducer((value: number) => value + 1, 0);
  const [remote, setRemote] = useState<RemoteState>();
  const appliedRevision = useRef<number | undefined>(undefined);
  const viewerId = viewer?.id;
  const viewerRole = viewer?.role;
  const accessKey = libraryRemoteAccessKey(session?.identity.bookshelfRoles);
  const key = JSON.stringify([viewerId, viewerRole, accessKey, storyId, revision]);

  useFocusEffect(useCallback(() => {
    if (!supabaseStoriesSelected || !viewerId || !viewerRole) return;
    let active = true;
    const cacheKey = libraryRemoteCacheKey(viewerId, accessKey, storyId);
    const cached = libraryRemoteByKey.get(cacheKey);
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
      } catch {
        libraryRemoteByKey.delete(cacheKey);
        // Fail closed: cloud errors never fall back to fixtures.
        if (active) setRemote({ key, shelves: [], stories: new Map(), error: true });
      }
    })();
    return () => { active = false; };
  }, [viewerId, viewerRole, accessKey, key, storyId, revision, setRemote]));

  const current = remote?.key === key ? remote : undefined;
  const repository = useMemo(() => remoteStorySnapshot(viewerId ?? '', current?.shelves ?? [], current?.stories ?? new Map(), {
    updateStoryTitle: async (...args) => { await supabaseStoryRepository.updateStoryTitle(...args); reload(); },
    updateStoryNote,
    deleteStory: async (storyId, currentViewer, bookshelfId, creator) => {
      await supabaseStoryRepository.deleteStory(storyId, currentViewer, bookshelfId, creator);
      reload();
    },
    restoreStory: async (storyId, currentViewer, bookshelfId) => {
      await supabaseStoryRepository.restoreStory(storyId, currentViewer, bookshelfId);
      reload();
    },
    listDeletedStories: (currentViewer) => supabaseStoryRepository.listDeletedStories(currentViewer),
    restoreDeletedStory: async (storyId, currentViewer) => {
      await supabaseStoryRepository.restoreDeletedStory(storyId, currentViewer);
      reload();
    },
  }), [viewerId, current, reload]);

  return supabaseStoriesSelected ? {
    ...local,
    repository,
    hosted: true,
    hydrated: local.hydrated && (!viewerId || !!current),
    loadError: local.loadError || current?.error === true,
    retryLoad: async () => { await local.retryLoad(); reload(); },
  } : { ...local, hosted: false };
}
