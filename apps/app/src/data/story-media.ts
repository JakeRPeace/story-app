export const STORY_MEDIA_BUCKET = 'story-media';
export const STORY_MEDIA_URL_TTL_SECONDS = 300;
export const STORY_MEDIA_MAX_BYTES = 50 * 1024 * 1024;
export const STORY_MEDIA_MAX_SEGMENTS = 20;

/** Hosted previews accept only the bundled synthetic sample; notes stay local. */
export interface StoryMediaUpload {
  submissionId: string;
  bookshelfId: string;
  bookshelfIds: string[];
  /** Existing reservations stay on their original primary Bookshelf across retries. */
  reservedBookshelfId?: string;
  readerId: string;
  title?: string;
  note: null;
  mediaSource: number;
  fileCount: number;
  readFile(index: number): Promise<ArrayBuffer>;
}

/** The Story id and only the Bookshelves that have an active link after publish. */
export type StoryPublishResult = {
  storyId: string;
  linkedBookshelfIds: string[];
};

export function storyMediaPath(bookshelfId: string, storyId: string, index: number): string {
  return `${bookshelfId}/${storyId}/${String(index).padStart(4, '0')}.mp4`;
}
