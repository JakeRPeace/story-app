import type { StoryRepository, StorySummary, BookshelfSummary } from '@/data/story-repository';
import { getSupabaseClient } from '@/data/supabase-client';

/**
 * First-PR adapter scaffold. It intentionally has no fixture fallback: reads
 * remain unavailable until the schema queries and authorization behavior land.
 */
async function pendingCloudOperation<T>(): Promise<T> {
  await getSupabaseClient();
  throw new Error('Supabase story repository is not implemented yet');
}

export const supabaseStoryRepository: StoryRepository = {
  getDefaultBookshelf(): Promise<BookshelfSummary | undefined> {
    return pendingCloudOperation<BookshelfSummary | undefined>();
  },

  getBookshelf(_bookshelfId: string): Promise<BookshelfSummary | undefined> {
    return pendingCloudOperation<BookshelfSummary | undefined>();
  },

  listStories(_bookshelfId: string): Promise<StorySummary[]> {
    return pendingCloudOperation<StorySummary[]>();
  },

  getStory(_storyId: string): Promise<StorySummary | undefined> {
    return pendingCloudOperation<StorySummary | undefined>();
  },

  deleteStory(_storyId: string): Promise<void> {
    return pendingCloudOperation<void>();
  },

  listStoryIds(): Promise<string[]> {
    return pendingCloudOperation<string[]>();
  },

  getNextStory(_bookshelfId: string, _storyId: string): Promise<StorySummary | undefined> {
    return pendingCloudOperation<StorySummary | undefined>();
  },
};
