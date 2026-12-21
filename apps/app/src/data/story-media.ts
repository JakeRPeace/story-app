import type { DraftStorySelection } from './local-manifest-core';

export const STORY_MEDIA_BUCKET = 'story-media';
export const STORY_MEDIA_URL_TTL_SECONDS = 300;
export const STORY_MEDIA_MAX_BYTES = 50 * 1024 * 1024;
export const STORY_MEDIA_MAX_SEGMENTS = 20;
/**
 * Largest single camera file streamed to Mux: the recorder's own 30 minute budget,
 * maxRecordingFileSize(30 * 60) in components/record/recording-budget.ts (a test keeps them equal;
 * data/ does not import a component module). About 0.95 GiB at the 4 Mbps capture bitrate.
 */
export const STORY_MEDIA_CAMERA_MAX_BYTES = 1_021_680_000;
/** The bundled sample clip is a few seconds long; camera files can take much longer to process. */
export const MUX_PUBLICATION_TIMEOUT_SAMPLE_MS = 3 * 60 * 1000;
export const MUX_PUBLICATION_TIMEOUT_CAMERA_MS = 20 * 60 * 1000;

/** Shown when camera segments exceed the hosted per-file or segment limits. */
export const STORY_MEDIA_TOO_LONG_MESSAGE = 'This Story is too long to add right now.';

/**
 * Where the bytes of a hosted upload come from: a bundled sample module id, or
 * camera segments saved on this device (document-relative paths, in play order).
 * Camera sources are accepted only behind EXPO_PUBLIC_CAMERA_UPLOAD=on.
 */
export type StoryMediaSource = number | { kind: 'camera'; relativePaths: readonly string[] };

/** Honest upload progress stages emitted during hosted publication. */
export type StoryUploadProgress =
  | { stage: 'preparing' }
  | { stage: 'uploading'; segmentIndex: number; segmentCount: number; fraction: number }
  | { stage: 'processing'; segmentCount: number }
  | { stage: 'finalizing' };

/** Hosted uploads accept the bundled sample, or camera segments when the flag is on. */
export interface StoryMediaUpload {
  submissionId: string;
  bookshelfId: string;
  bookshelfIds: string[];
  /** Existing reservations stay on their original primary Bookshelf across retries. */
  reservedBookshelfId?: string;
  readerId: string;
  title?: string;
  /** Book Reading / Personal choice from the draft; cover URLs never leave the device. */
  storySelection?: DraftStorySelection;
  /** Optional sanitized listener note synced to Supabase (never sent to Mux metadata or logs). */
  note?: string | null;
  mediaSource: StoryMediaSource;
  fileCount: number;
  readFile(index: number): Promise<ArrayBuffer>;
  /**
   * Native camera files only: stream segment `index` from disk to an HTTPS PUT upload URL without
   * reading it into memory. Resolves only on a 2xx response; throws otherwise. Absent for the
   * bundled sample and on web, which upload the bytes from `readFile`.
   */
  uploadFile?(index: number, url: string, onProgress?: (fraction: number) => void): Promise<void>;
  /** Optional progress sink for Review UI feedback. */
  onProgress?: (progress: StoryUploadProgress) => void;
}

/** The Story id and only the Bookshelves that have an active link after publish. */
export type StoryPublishResult = {
  storyId: string;
  linkedBookshelfIds: string[];
};

export function storyMediaPath(bookshelfId: string, storyId: string, index: number): string {
  return `${bookshelfId}/${storyId}/${String(index).padStart(4, '0')}.mp4`;
}
