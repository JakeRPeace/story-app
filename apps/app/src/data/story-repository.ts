/**
 * StoryRepository is the boundary screens use for Bookshelf and Story data.
 * Screens must not call a backend or cloud SDK directly (see
 * docs/architecture/platform-recommendation.md).
 *
 * The fixture implementation is synchronous so the web target can render
 * Bookshelf content statically. When a real backend is chosen (A-04), this
 * interface is expected to become async.
 */
import type { Story, StoryType } from '@/domain/types';
import * as fixtures from '@/fixtures/family';

/** A Bookshelf resolved for display. */
export type BookshelfSummary = {
  id: string;
  childName: string;
  /** e.g. "Bitsy's Bookshelf" */
  name: string;
};

/** A Story resolved for display on a card or in the Player. */
export type StorySummary = {
  id: string;
  type: StoryType;
  /** Book title, Personal Story title, prompt, or a fallback. */
  title: string;
  author?: string;
  coverUrl?: string;
  readerName: string;
  readerImageUrl?: string;
  /** ISO 8601 timestamp. */
  createdAt: string;
};

export interface StoryRepository {
  getBookshelf(bookshelfId: string): BookshelfSummary | undefined;
  /** Submitted Stories available on the Bookshelf, newest first. */
  listStories(bookshelfId: string): StorySummary[];
  getStory(storyId: string): StorySummary | undefined;
  /** Every Story id, used to pre-render Player routes for static web output. */
  listStoryIds(): string[];
}

export const PERSONAL_STORY_FALLBACK_TITLE = 'A Personal Story';

function toSummary(story: Story): StorySummary {
  const reader = fixtures.people.find((person) => person.id === story.readerId);
  const book = story.bookId ? fixtures.books.find((b) => b.id === story.bookId) : undefined;
  const title =
    story.type === 'book-reading'
      ? (book?.title ?? 'Untitled Book')
      : (story.personalTitle ?? story.prompt ?? PERSONAL_STORY_FALLBACK_TITLE);

  return {
    id: story.id,
    type: story.type,
    title,
    author: book?.author,
    coverUrl: book?.coverUrl,
    readerName: reader?.displayName ?? 'A Reader',
    readerImageUrl: reader?.profileImageUrl,
    createdAt: story.createdAt,
  };
}

export const fixtureStoryRepository: StoryRepository = {
  getBookshelf(bookshelfId) {
    const bookshelf = fixtures.bookshelves.find((b) => b.id === bookshelfId);
    if (!bookshelf) return undefined;
    const child = fixtures.children.find((c) => c.id === bookshelf.childId);
    const childName = child?.name ?? 'Your';
    return { id: bookshelf.id, childName, name: `${childName}'s Bookshelf` };
  },

  listStories(bookshelfId) {
    return fixtures.stories
      .filter(
        (story) =>
          story.submissionState === 'submitted' && story.bookshelfIds.includes(bookshelfId),
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(toSummary);
  },

  getStory(storyId) {
    const story = fixtures.stories.find((s) => s.id === storyId);
    return story ? toSummary(story) : undefined;
  },

  listStoryIds() {
    return fixtures.stories.map((story) => story.id);
  },
};

/** The repository the app uses today. Swap here when a backend exists. */
export const storyRepository: StoryRepository = fixtureStoryRepository;

const storyDateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  // Fixed zone so server-rendered and hydrated web output match.
  timeZone: 'UTC',
});

/** e.g. "September 18, 2026" (PRD §9.16). */
export function formatStoryDate(isoDate: string): string {
  return storyDateFormat.format(new Date(isoDate));
}
