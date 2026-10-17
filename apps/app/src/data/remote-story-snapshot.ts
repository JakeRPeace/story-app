import type { BookshelfSummary, LocalStoryRepository, StorySummary, StoryViewer } from './story-repository';

/** A synchronous view of one authenticated fetch; never mixes in local fixtures. */
export function remoteStorySnapshot(
  ownerId: string,
  shelves: BookshelfSummary[],
  stories: ReadonlyMap<string, StorySummary[]>,
  writes: Pick<LocalStoryRepository, 'updateStoryTitle' | 'updateStoryNote' | 'deleteStory' | 'restoreStory'>,
): LocalStoryRepository {
  const allowed = (viewer?: StoryViewer) => !!ownerId && viewer?.id === ownerId;
  const bookshelfAllowed = (bookshelfId: string, viewer?: StoryViewer) => !!viewer && allowed(viewer) &&
    shelves.some((shelf) => shelf.id === bookshelfId && (
      viewer.role === 'parent' ? shelf.viewerRole === 'parent' :
        viewer.role === 'reader' && shelf.viewerRole === 'reader'
    ));
  const repository: LocalStoryRepository = {
    updateStoryTitle: writes.updateStoryTitle,
    updateStoryNote: writes.updateStoryNote,
    deleteStory: async (storyId, viewer, bookshelfId) => {
      if (viewer?.role !== 'reader' && viewer?.role !== 'parent') throw new Error('Story unavailable');
      if (!allowed(viewer)) throw new Error('Story unavailable');
      if (viewer.role === 'reader') {
        await writes.deleteStory(storyId, viewer, bookshelfId);
        return;
      }
      if (!bookshelfId || !bookshelfAllowed(bookshelfId, viewer)) {
        throw new Error('Story unavailable');
      }
      await writes.deleteStory(storyId, viewer, bookshelfId);
    },
    restoreStory: async (storyId, viewer, bookshelfId) => {
      if (!allowed(viewer) || !bookshelfAllowed(bookshelfId, viewer)) throw new Error('Story unavailable');
      await writes.restoreStory(storyId, viewer, bookshelfId);
    },
    getDefaultBookshelf: () => shelves[0],
    getBookshelf: (id, viewer) => allowed(viewer) ? shelves.find((shelf) => shelf.id === id) : undefined,
    listBookshelves: (viewer) => allowed(viewer) ? shelves : [],
    listStories: (id, viewer) => allowed(viewer) ? stories.get(id) ?? [] : [],
    getStory: (id, viewer, bookshelfId) => {
      if (!allowed(viewer)) return undefined;
      const visible = bookshelfId ? stories.get(bookshelfId) ?? [] : [...stories.values()].flat();
      return visible.find((story) => story.id === id);
    },
    listStoryIds: () => [...new Set([...stories.values()].flat().map((story) => story.id))],
    getNextStory: (shelfId, id, viewer) => {
      const visible = repository.listStories(shelfId, viewer);
      const index = visible.findIndex((story) => story.id === id);
      return index < 0 ? undefined : visible[index + 1];
    },
  };
  return repository;
}
