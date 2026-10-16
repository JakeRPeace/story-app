import type { StoryRepository, StorySummary, BookshelfSummary, StoryViewer } from '@/data/story-repository';
import { getSupabaseClient } from '@/data/supabase-client';
import {
  mapBookshelfRecord,
  mapStoryLinkRecord,
  mapStoryRecord,
  type SupabaseStoryLinkRecord,
} from '@/data/supabase-story-mappers';
import { sanitizeStoryTitle } from './local-manifest-core';

const STORY_COLUMNS = 'id, created_by, story_type, title, book_title, author, prompt, created_at';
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

  async listBookshelves(viewer: StoryViewer): Promise<BookshelfSummary[]> {
    const client = await getSupabaseClient();
    const [shelvesResult, linksResult, membersResult] = await Promise.all([
      client.from('bookshelves').select('id, child_name').order('created_at', { ascending: true }).order('id', { ascending: true }),
      client.from('story_bookshelves').select('bookshelf_id, stories(id, created_by)'),
      client.from('bookshelf_members').select('bookshelf_id, role, status'),
    ]);
    if (shelvesResult.error || linksResult.error || membersResult.error) throw new Error('Could not load Your Library');

    const storyCounts = new Map<string, number>();
    for (const link of linksResult.data ?? []) {
      const storyValue = link.stories;
      const story = Array.isArray(storyValue) ? storyValue[0] : storyValue;
      if (!story || (viewer.role === 'reader' && story.created_by !== viewer.id)) continue;
      storyCounts.set(link.bookshelf_id, (storyCounts.get(link.bookshelf_id) ?? 0) + 1);
    }
    const readerCounts = new Map<string, number>();
    if (viewer.role === 'parent') {
      for (const member of membersResult.data ?? []) {
        if (member.role === 'reader' && member.status === 'active') {
          readerCounts.set(member.bookshelf_id, (readerCounts.get(member.bookshelf_id) ?? 0) + 1);
        }
      }
    }

    return (shelvesResult.data ?? []).map((row) => ({
      ...mapBookshelfRecord(row),
      storyCount: storyCounts.get(row.id) ?? 0,
      ...(viewer.role === 'parent' ? { readerCount: readerCounts.get(row.id) ?? 0 } : {}),
    }));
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

  async getStory(storyId: string, _viewer: StoryViewer, bookshelfId?: string): Promise<StorySummary | undefined> {
    const client = await getSupabaseClient();
    if (bookshelfId) {
      const { data, error } = await client
        .from('story_bookshelves')
        .select(`stories(${STORY_COLUMNS})`)
        .eq('bookshelf_id', bookshelfId)
        .eq('story_id', storyId)
        .maybeSingle();
      if (error) throw new Error('Could not load this Story');
      return data ? mapStoryLinkRecord(data as SupabaseStoryLinkRecord) : undefined;
    }
    const { data, error } = await client
      .from('stories')
      .select(STORY_COLUMNS)
      .eq('id', storyId)
      .maybeSingle();

    if (error) throw new Error('Could not load this Story');
    return data ? mapStoryRecord(data) : undefined;
  },

  async updateStoryTitle(storyId: string, title: string | undefined, viewer: StoryViewer): Promise<void> {
    if (viewer.role !== 'reader') throw new Error('Only a Reader can edit a Story title');
    const client = await getSupabaseClient();
    const { data, error } = await client.from('stories').update({ title: sanitizeStoryTitle(title) ?? null })
      .eq('id', storyId)
      .eq('created_by', viewer.id)
      .select('id')
      .maybeSingle();
    if (error || !data) throw new Error('Could not save this Story title');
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
