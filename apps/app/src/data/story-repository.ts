/**
 * StoryRepository is the boundary screens use for Bookshelf and Story data.
 * Screens must not call a backend or cloud SDK directly (see
 * docs/architecture/platform-recommendation.md).
 *
 * Local implementations can answer synchronously, while remote implementations
 * return promises. Screens that use the selected app-wide repository must
 * await reads; the local recording workflow keeps its narrower local contract.
 */
import type { Story, StoryType } from '@/domain/types';
import type { FamilyAvatarKey } from '@/domain/family-setup';
import type { Role } from '@/auth/types';
import * as fixtures from '@/fixtures/family';
import { sampleMediaByStoryId } from '@/fixtures/sample-media';
import { bookshelfName, displayStoryTitle, PERSONAL_STORY_FALLBACK_TITLE, READER_FALLBACK_NAME } from './story-summary';
import { type StoryDetailsTarget, type StoryTitleTarget } from './story-title-permissions';

export { canDeleteStory, canEditStoryDetails, canEditStoryTitle, canUnlinkStoryFromBookshelf } from './story-title-permissions';
export type { StoryDetailsTarget, StoryTitleTarget } from './story-title-permissions';
export {
  resolveBookshelfCapabilities,
  type BookshelfCapabilities,
  type BookshelfCapabilityTarget,
  type BookshelfCapabilityViewer,
} from './bookshelf-capabilities';

export { bookshelfName, displayStoryTitle, PERSONAL_STORY_FALLBACK_TITLE, READER_FALLBACK_NAME, storiesForChild } from './story-summary';

/**
 * Where a Story plays from: a bundled sample asset (a require() module id) or
 * a URL. Kept SDK-neutral; both forms are accepted by expo-video as a source.
 */
export type StoryPlaybackSource = number | string | (number | string)[];

/** A Bookshelf resolved for display. */
export type BookshelfSummary = {
  id: string;
  ownerId?: string;
  childId?: string;
  childAvatarKey?: 'flower' | 'leaf' | 'bird' | 'book';
  /** Private bucket path for the current child profile photo. Never a public URL. */
  childPhotoPath?: string;
  /** Contextual role resolved from ownership or active membership. */
  viewerRole?: Role;
  /** False for non-owning Parent memberships, which cannot record. */
  recordable?: boolean;
  /** Undefined when the child's name is missing. */
  childName?: string;
  /** e.g. "Bitsy's Bookshelf", or "Your Bookshelf" without a child name. */
  name: string;
  /** Count visible to the current viewer. */
  storyCount?: number;
  /** Active Reader count; available to Parents. */
  readerCount?: number;
};

/** A Story resolved for display on a card or in the Player. */
export type StorySummary = {
  id: string;
  /** Original Reader identity, used only for owner-scoped controls. */
  readerId: string;
  /** Optional Reader-supplied title, distinct from the fallback display title. */
  customTitle?: string;
  /** True only when the current repository can persist Reader-owned edits. */
  titleEditable?: boolean;
  /** True only for a manifest-backed Story note that can be saved on this device. */
  noteEditable?: boolean;
  type: StoryType;
  /** Book title, Personal Story title, prompt, or a fallback. */
  title: string;
  /** Underlying Book title for Book Readings, shown as secondary text when customTitle differs. */
  bookTitle?: string;
  author?: string;
  coverUrl?: string;
  /** The Reader's display name, or READER_FALLBACK_NAME when it is missing or blank. */
  readerName: string;
  /** True when readerName is the fallback, so UI never has to match on its text. */
  readerNameMissing: boolean;
  readerImageUrl?: string;
  readerAvatarKey?: FamilyAvatarKey;
  /** ISO 8601 timestamp. */
  createdAt: string;
  /** Undefined when the Story has nothing playable; the Player shows its error state. */
  playbackSource?: StoryPlaybackSource;
  /** Ephemeral hosted playback state; never persisted in the local manifest. */
  playbackExpiresAt?: number;
  refreshPlayback?: () => Promise<{ source: StoryPlaybackSource; expiresAt: number }>;
  /** Some saved media could not be recovered, even after Repair completed. */
  recoveryIncomplete?: boolean;
  /** Optional private message from the Reader to the listener. */
  note?: string;
};

export type RepositoryResult<T> = T | Promise<T>;

/** The current person's role for Story visibility on this Bookshelf. */
export type StoryViewer = { id: string; role: Role };

export type DeletedStorySummary = {
  id: string;
  title: string;
  requestedAt: string;
  restoreUntil: string;
};

export interface StoryRepository {
  /** Legacy default kept for callers that have not adopted Your Library yet. */
  getDefaultBookshelf(): RepositoryResult<BookshelfSummary | undefined>;
  getBookshelf(bookshelfId: string, viewer?: StoryViewer): RepositoryResult<BookshelfSummary | undefined>;
  /** Bookshelves available to this contextual viewer, with role-scoped counts. */
  listBookshelves(viewer: StoryViewer): RepositoryResult<BookshelfSummary[]>;
  /** Stories visible to this viewer on the Bookshelf, newest first. */
  listStories(bookshelfId: string, viewer: StoryViewer): RepositoryResult<StorySummary[]>;
  /** A Story visible to this viewer on an accessible Bookshelf; undefined otherwise. */
  getStory(storyId: string, viewer: StoryViewer, bookshelfId?: string): RepositoryResult<StorySummary | undefined>;
  /** The Reader who recorded a Story may set or clear its optional title. */
  updateStoryTitle(story: StoryTitleTarget, title: string | undefined, viewer: StoryViewer): Promise<void>;
  /** The Reader who recorded a Story may set or clear its optional listener note. */
  updateStoryNote(story: StoryDetailsTarget, note: string | undefined, viewer: StoryViewer): Promise<void>;
  /** Readers delete the whole Story; Parents unlink it from the current Bookshelf. */
  deleteStory(storyId: string, viewer: StoryViewer, bookshelfId?: string, creator?: boolean): Promise<void>;
  /** Restore a deleted Story as its Reader or restore its Bookshelf link as its Parent. */
  restoreStory(storyId: string, viewer: StoryViewer, bookshelfId: string): Promise<void>;
  /** Deleted Stories owned by this person, with no media or Bookshelf metadata. */
  listDeletedStories(viewer: StoryViewer): RepositoryResult<DeletedStorySummary[]>;
  /** Restore a deleted Story before its 30-day window closes. */
  restoreDeletedStory(storyId: string, viewer: StoryViewer): Promise<void>;
  /** Ids of every visible Story, used to pre-render Player routes for static web output. */
  listStoryIds(): RepositoryResult<string[]>;
  /**
   * The Story after `storyId` in the Bookshelf's listStories order, for the
   * Player's "Up Next". Undefined at the final Story or if `storyId` is not on
   * that Bookshelf.
   */
  getNextStory(
    bookshelfId: string,
    storyId: string,
    viewer: StoryViewer,
  ): RepositoryResult<StorySummary | undefined>;
}

/** Synchronous extension used only by the local recording and fixture flow. */
export interface LocalStoryRepository extends StoryRepository {
  getDefaultBookshelf(): BookshelfSummary | undefined;
  getBookshelf(bookshelfId: string, viewer?: StoryViewer): BookshelfSummary | undefined;
  listStories(bookshelfId: string, viewer: StoryViewer): StorySummary[];
  listBookshelves(viewer: StoryViewer): BookshelfSummary[];
  getStory(storyId: string, viewer: StoryViewer, bookshelfId?: string): StorySummary | undefined;
  /** Save or clear an optional note on a locally stored Story. */
  updateStoryNote(story: StoryDetailsTarget, note: string | undefined, viewer: StoryViewer): Promise<void>;
  listStoryIds(): string[];
  getNextStory(bookshelfId: string, storyId: string, viewer: StoryViewer): StorySummary | undefined;
}

export type RecordingBookshelfChoice =
  | { kind: 'selected'; bookshelf: BookshelfSummary }
  | { kind: 'pick'; bookshelves: BookshelfSummary[] }
  | { kind: 'unavailable' };

/** Resolve an explicit Bookshelf or apply PRD §9.11's one-versus-many rule. */
export function resolveRecordingBookshelf(
  bookshelves: readonly BookshelfSummary[],
  requestedBookshelfId?: string,
): RecordingBookshelfChoice {
  if (requestedBookshelfId) {
    const bookshelf = bookshelves.find((item) => item.id === requestedBookshelfId);
    return bookshelf ? { kind: 'selected', bookshelf } : { kind: 'unavailable' };
  }
  if (bookshelves.length === 1) return { kind: 'selected', bookshelf: bookshelves[0] };
  if (bookshelves.length > 1) return { kind: 'pick', bookshelves: [...bookshelves] };
  return { kind: 'unavailable' };
}

/**
 * Shared fixture/local visibility rule: Stories must be finalized ('submitted')
 * and available on a listed Bookshelf; Readers can only see their own. Uploading
 * or failed Stories stay hidden, including by direct URL.
 */
export function isStoryVisible(
  story: Story,
  bookshelfIds: readonly string[],
  viewer: StoryViewer,
): boolean {
  return (
    story.submissionState === 'submitted' &&
    story.bookshelfIds.some((bookshelfId) => bookshelfIds.includes(bookshelfId)) &&
    isStoryVisibleToViewer(story.readerId, viewer)
  );
}

/** Parents can browse the Bookshelf; Readers can only open their own Stories. Unknown roles fail closed. */
export function isStoryVisibleToViewer(readerId: string, viewer: StoryViewer): boolean {
  if (viewer.role === 'parent') return true;
  if (viewer.role === 'reader') return readerId === viewer.id;
  return false;
}

/** Bookshelves the current (fixture) person can access. Server-enforced once a backend exists. */
function accessibleBookshelfIds(): string[] {
  return fixtures.bookshelves.map((bookshelf) => bookshelf.id);
}

export function fixtureBookshelfRole(bookshelfId: string, personId: string): Role | undefined {
  const bookshelf = fixtures.bookshelves.find((item) => item.id === bookshelfId);
  if (!bookshelf) return undefined;
  if (bookshelf.ownerId === personId) return 'parent';
  return fixtures.readerRelationships.some((relationship) =>
    relationship.bookshelfId === bookshelfId && relationship.personId === personId && relationship.status === 'active') ? 'reader' : undefined;
}

function viewerCanAccessBookshelf(bookshelfId: string, viewer: StoryViewer): boolean {
  if (viewer?.role !== 'parent' && viewer?.role !== 'reader') return false;
  return !!fixtureBookshelfRole(bookshelfId, viewer.id);
}

function toSummary(story: Story): StorySummary {
  const reader = fixtures.people.find((person) => person.id === story.readerId);
  const readerDisplayName = reader?.displayName.trim();
  const book =
    story.type === 'book-reading' ? fixtures.books.find((b) => b.id === story.bookId) : undefined;
  const fallbackTitle = story.type === 'book-reading'
    ? book?.title
    : story.personalTitle || story.prompt || PERSONAL_STORY_FALLBACK_TITLE;
  const title = displayStoryTitle(story.title, fallbackTitle);

  return {
    id: story.id,
    readerId: story.readerId,
    ...(story.title?.trim() ? { customTitle: story.title.trim() } : {}),
    type: story.type,
    title,
    ...(book?.title ? { bookTitle: book.title } : {}),
    author: book?.author,
    coverUrl: book?.coverUrl,
    readerName: readerDisplayName || READER_FALLBACK_NAME,
    readerNameMissing: !readerDisplayName,
    readerImageUrl: reader?.profileImageUrl,
    createdAt: story.createdAt,
    playbackSource: sampleMediaByStoryId[story.id] ?? story.videoUrl,
    note: story.note,
  };
}

export const fixtureStoryRepository: LocalStoryRepository = {
  getDefaultBookshelf() {
    return fixtureStoryRepository.getBookshelf(fixtures.DEFAULT_BOOKSHELF_ID);
  },

  getBookshelf(bookshelfId, viewer) {
    const bookshelf = fixtures.bookshelves.find((b) => b.id === bookshelfId);
    if (!bookshelf || (viewer && !viewerCanAccessBookshelf(bookshelfId, viewer))) return undefined;
    const child = fixtures.children.find((c) => c.id === bookshelf.childId);
    const childName = child?.name.trim() || undefined;
    return { id: bookshelf.id, childName, name: bookshelfName(childName), ...(viewer ? { viewerRole: fixtureBookshelfRole(bookshelfId, viewer.id) } : {}) };
  },

  listBookshelves(viewer) {
    return fixtures.bookshelves
      .filter((bookshelf) => viewerCanAccessBookshelf(bookshelf.id, viewer))
      .map((bookshelf) => {
        const summary = fixtureStoryRepository.getBookshelf(bookshelf.id, viewer)!;
        const result: BookshelfSummary = {
          ...summary,
          storyCount: fixtureStoryRepository.listStories(bookshelf.id, viewer).length,
        };
        if (summary.viewerRole === 'parent') {
          result.readerCount = fixtures.readerRelationships.filter((relationship) =>
            relationship.bookshelfId === bookshelf.id && relationship.status === 'active').length;
        }
        return result;
      });
  },

  listStories(bookshelfId, viewer) {
    if (viewer?.role !== 'parent' && viewer?.role !== 'reader') return [];
    const role = fixtureBookshelfRole(bookshelfId, viewer.id);
    if (!role) return [];
    return fixtures.stories
      .filter((story) => isStoryVisible(story, [bookshelfId], { id: viewer.id, role }))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(toSummary);
  },

  getStory(storyId, viewer, bookshelfId) {
    const story = fixtures.stories.find((s) => s.id === storyId);
    const visibleBookshelves = bookshelfId
      ? viewerCanAccessBookshelf(bookshelfId, viewer) ? [bookshelfId] : []
      : fixtureStoryRepository.listBookshelves(viewer).map((item) => item.id);
    return story && visibleBookshelves.some((id) => isStoryVisible(story, [id], { id: viewer.id, role: fixtureBookshelfRole(id, viewer.id)! })) ? toSummary(story) : undefined;
  },

  async updateStoryTitle() {
    throw new Error('Sample Stories cannot be edited');
  },

  async updateStoryNote() {
    throw new Error('Sample Stories cannot be edited');
  },

  async deleteStory(_storyId: string, _viewer: StoryViewer) {
    throw new Error('Sample Stories cannot be deleted');
  },

  async restoreStory() {
    throw new Error('Story unavailable');
  },
  listDeletedStories() { return []; },
  async restoreDeletedStory() { throw new Error('Story unavailable'); },

  listStoryIds() {
    const bookshelfIds = accessibleBookshelfIds();
    const staticViewer: StoryViewer = { id: 'static-export', role: 'parent' };
    return fixtures.stories
      .filter((story) => isStoryVisible(story, bookshelfIds, staticViewer))
      .map((story) => story.id);
  },

  getNextStory(bookshelfId, storyId, viewer) {
    const stories = fixtureStoryRepository.listStories(bookshelfId, viewer);
    const index = stories.findIndex((story) => story.id === storyId);
    return index === -1 ? undefined : stories[index + 1];
  },
};

// The app-wide repository is exported from src/data/index.ts.

const STORY_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
};

/**
 * e.g. "September 18, 2026" (PRD §9.16). Uses the device's local time zone
 * unless a time zone is given. In components, prefer useStoryDate, which keeps
 * web server rendering and hydration in agreement.
 */
export function formatStoryDate(isoDate: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', { ...STORY_DATE_OPTIONS, timeZone }).format(
    new Date(isoDate),
  );
}
