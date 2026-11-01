import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useReducer, useState } from 'react';
import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { supabaseStoriesSelected } from './hosted-preview';
import { updateStoryNote, useLocalStories } from './local-story-repository';
import { remoteStorySnapshot } from './remote-story-snapshot';
import { supabaseStoryRepository } from './supabase-story-repository';
import type { BookshelfSummary, StorySummary } from './story-repository';

type RemoteState = {
  key: string;
  shelves: BookshelfSummary[];
  stories: Map<string, StorySummary[]>;
  error: boolean;
};

/** Local drafts keep their recovery contract; hosted reads await RLS responses. */
export function useAppStories(storyId?: string) {
  const local = useLocalStories();
  const { session } = useAuth();
  const viewer = resolveStoryViewer(session);
  const [revision, reload] = useReducer((value: number) => value + 1, 0);
  const [remote, setRemote] = useState<RemoteState>();
  const viewerId = viewer?.id;
  const viewerRole = viewer?.role;
  const accessKey = JSON.stringify(session?.identity.bookshelfRoles ?? {});
  const key = JSON.stringify([viewerId, viewerRole, accessKey, storyId, revision]);

  useFocusEffect(useCallback(() => {
    if (!supabaseStoriesSelected || !viewerId || !viewerRole) return;
    let active = true;
    void (async () => {
      try {
        const currentViewer = { id: viewerId, role: viewerRole };
        const shelves = await supabaseStoryRepository.listBookshelves(currentViewer);
        const entries = await Promise.all(shelves.map(async (shelf) => [
          shelf.id, await supabaseStoryRepository.listStories(shelf.id, currentViewer),
        ] as const));
        const playable = storyId ? await supabaseStoryRepository.getStory(storyId, currentViewer) : undefined;
        const stories = new Map(entries.map(([id, rows]) => [id,
          rows.map((row) => row.id === playable?.id ? playable : row),
        ]));
        if (active) setRemote({ key, shelves, stories, error: false });
      } catch {
        if (active) setRemote({ key, shelves: [], stories: new Map(), error: true });
      }
    })();
    return () => { active = false; };
  }, [viewerId, viewerRole, key, storyId, setRemote]));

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
