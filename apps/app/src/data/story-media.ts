export const STORY_MEDIA_BUCKET = 'story-media';
export const STORY_MEDIA_URL_TTL_SECONDS = 300;
export const STORY_MEDIA_MAX_BYTES = 50 * 1024 * 1024;

/** The only family content in an upload is written to the private Story row. */
export interface StoryMediaUpload {
  submissionId: string;
  bookshelfId: string;
  readerId: string;
  title?: string;
  note?: string;
  fileCount: number;
  readFile(index: number): Promise<ArrayBuffer>;
}

export function storyMediaPath(bookshelfId: string, storyId: string, index: number): string {
  return `${bookshelfId}/${storyId}/${String(index).padStart(4, '0')}.mp4`;
}
