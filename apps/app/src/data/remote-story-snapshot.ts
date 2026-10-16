import type { BookshelfSummary, LocalStoryRepository, StorySummary, StoryViewer } from './story-repository';

/** A synchronous view of one authenticated fetch; never mixes in local fixtures. */
export function remoteStorySnapshot(
  ownerId: string,
  shelves: BookshelfSummary[],
  stories: ReadonlyMap<string, StorySummary[]>,
  writes: Pick<LocalStoryRepository, 'updateStoryTitle' | 'deleteStory'>,
): LocalStoryRepository {
  const allowed = (viewer?: StoryViewer) => !!ownerId && viewer?.id === ownerId;
  const repository: LocalStoryRepository = {
    ...writes,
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
