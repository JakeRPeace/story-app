import type { BookshelfSummary, LocalStoryRepository, StorySummary, StoryViewer } from './story-repository';

/**
 * A synchronous view of one authenticated fetch; never mixes in local fixtures.
 * Fail closed: wrong/missing viewer, shelf, or role returns empty reads or “Story unavailable”
 * — never silent fixture fallback.
 */
export function remoteStorySnapshot(
  ownerId: string,
  shelves: BookshelfSummary[],
  stories: ReadonlyMap<string, StorySummary[]>,
  writes: Pick<LocalStoryRepository, 'updateStoryTitle' | 'updateStoryNote' | 'deleteStory' | 'restoreStory' | 'listDeletedStories' | 'restoreDeletedStory'>,
): LocalStoryRepository {
  const allowed = (viewer?: StoryViewer) => !!ownerId && viewer?.id === ownerId;
  // Membership is shelf-contextual so mixed Parent+Reader accounts are not blocked by a collapsed global role.
  const shelfRole = (bookshelfId: string) => shelves.find((shelf) => shelf.id === bookshelfId)?.viewerRole;
  const bookshelfAllowed = (bookshelfId: string, viewer?: StoryViewer) => {
    if (!viewer || !allowed(viewer)) return false;
    const role = shelfRole(bookshelfId);
    return role === 'parent' || role === 'reader';
  };
  const repository: LocalStoryRepository = {
    updateStoryTitle: writes.updateStoryTitle,
    updateStoryNote: writes.updateStoryNote,
    deleteStory: async (storyId, viewer, bookshelfId) => {
      if (viewer?.role !== 'reader' && viewer?.role !== 'parent') throw new Error('Story unavailable');
      if (!allowed(viewer)) throw new Error('Story unavailable');
      const creator = [...stories.values()].flat().some((story) => story.id === storyId && story.readerId === viewer.id);
      if (creator) {
        await writes.deleteStory(storyId, viewer, bookshelfId, true);
        return;
      }
      // Parent unlink requires Parent membership on that Bookshelf, not the collapsed global role.
      if (!bookshelfId || shelfRole(bookshelfId) !== 'parent') {
        throw new Error('Story unavailable');
      }
      await writes.deleteStory(storyId, viewer, bookshelfId);
    },
    restoreStory: async (storyId, viewer, bookshelfId) => {
      if (!allowed(viewer) || !bookshelfAllowed(bookshelfId, viewer)) throw new Error('Story unavailable');
      await writes.restoreStory(storyId, viewer, bookshelfId);
    },
    listDeletedStories: (viewer) => allowed(viewer) ? writes.listDeletedStories(viewer) : [],
    restoreDeletedStory: async (storyId, viewer) => {
      if (!allowed(viewer)) throw new Error('This Story was already restored, or is no longer available.');
      await writes.restoreDeletedStory(storyId, viewer);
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
