import type { DraftStorySelection } from './local-manifest-core';

export const STORY_MEDIA_BUCKET = 'story-media';
export const STORY_MEDIA_URL_TTL_SECONDS = 300;
export const STORY_MEDIA_MAX_BYTES = 50 * 1024 * 1024;
export const STORY_MEDIA_MAX_SEGMENTS = 20;

/** Shown when camera segments exceed the hosted per-file or segment limits. */
export const STORY_MEDIA_TOO_LONG_MESSAGE = 'This Story is too long to add right now.';

/**
 * Where the bytes of a hosted upload come from: a bundled sample module id, or
 * camera segments saved on this device (document-relative paths, in play order).
 * Camera sources are accepted only behind EXPO_PUBLIC_CAMERA_UPLOAD=on.
 */
export type StoryMediaSource = number | { kind: 'camera'; relativePaths: readonly string[] };

/** Hosted previews upload the bundled sample, or camera segments when the flag is on; notes stay local. */
export interface StoryMediaUpload {
  submissionId: string;
  bookshelfId: string;
  bookshelfIds: string[];
  /** Existing reservations stay on their original primary Bookshelf across retries. */
  reservedBookshelfId?: string;
  readerId: string;
  title?: string;
  /** Book Reading / Personal choice from the draft; cover URLs and notes never leave the device. */
  storySelection?: DraftStorySelection;
  note: null;
  mediaSource: StoryMediaSource;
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
