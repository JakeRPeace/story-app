import type { StoryRepository, StorySummary, BookshelfSummary, StoryViewer } from '@/data/story-repository';
import { getSupabaseClient } from '@/data/supabase-client';
import {
  mapBookshelfRecord,
  mapStoryLinkRecord,
  mapStoryRecord,
  type SupabaseStoryLinkRecord,
} from '@/data/supabase-story-mappers';

const STORY_COLUMNS = 'id, story_type, title, author, prompt, created_at';
const WRITE_UNAVAILABLE = 'Supabase writes unavailable: no write policies yet';

export const supabaseStoryRepository: StoryRepository = {
  async getDefaultBookshelf(): Promise<BookshelfSummary | undefined> {
    const client = await getSupabaseClient();
    const { data, error } = await client
      .from('bookshelves')
      .select('id, child_name')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error('Could not load your Bookshelf');
    return data ? mapBookshelfRecord(data) : undefined;
  },

  async getBookshelf(bookshelfId: string): Promise<BookshelfSummary | undefined> {
    const client = await getSupabaseClient();
    const { data, error } = await client
      .from('bookshelves')
      .select('id, child_name')
      .eq('id', bookshelfId)
      .maybeSingle();

    if (error) throw new Error('Could not load this Bookshelf');
    return data ? mapBookshelfRecord(data) : undefined;
  },

  // Visibility is enforced by hosted RLS; the viewer arg is reserved for parity with local/fixture.
  async listStories(bookshelfId: string, _viewer: StoryViewer): Promise<StorySummary[]> {
    const client = await getSupabaseClient();
    const { data, error } = await client
      .from('story_bookshelves')
      .select(`stories(${STORY_COLUMNS})`)
      .eq('bookshelf_id', bookshelfId);

    if (error) throw new Error('Could not load Stories for this Bookshelf');

    return (data ?? [])
      .map((row) => mapStoryLinkRecord(row as SupabaseStoryLinkRecord))
      .filter((story): story is StorySummary => story !== undefined)
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  },

  async getStory(storyId: string, _viewer: StoryViewer): Promise<StorySummary | undefined> {
    const client = await getSupabaseClient();
    const { data, error } = await client
      .from('stories')
      .select(STORY_COLUMNS)
      .eq('id', storyId)
      .maybeSingle();

    if (error) throw new Error('Could not load this Story');
    return data ? mapStoryRecord(data) : undefined;
  },

  async deleteStory(): Promise<void> {
    throw new Error(WRITE_UNAVAILABLE);
  },

  async listStoryIds(): Promise<string[]> {
    const client = await getSupabaseClient();
    const { data, error } = await client.from('stories').select('id');

    if (error) throw new Error('Could not load Stories');
    return (data ?? []).map((story) => story.id);
  },

  async getNextStory(
    bookshelfId: string,
    storyId: string,
    viewer: StoryViewer,
  ): Promise<StorySummary | undefined> {
    const stories = await supabaseStoryRepository.listStories(bookshelfId, viewer);
    const currentIndex = stories.findIndex((story) => story.id === storyId);
    return currentIndex < 0 ? undefined : stories[currentIndex + 1];
  },
};
