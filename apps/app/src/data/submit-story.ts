import type { ManifestRecord } from './local-manifest-core';
import type { StoryMediaUpload } from './story-media';
import { hostedStoryMediaSource } from './hosted-preview';

/** Do not release any local bytes until the server confirms finalization. */
export async function submitStory(
  draft: ManifestRecord,
  options: { title?: string; note?: string; bookshelfIds?: readonly string[]; primaryBookshelfId?: string } | undefined,
  dependencies: {
    files(source: number): (() => Promise<ArrayBuffer>)[];
    publish(upload: StoryMediaUpload): Promise<string>;
    discard(id: string): Promise<void>;
  },
): Promise<string> {
  const bookshelfIds = [...new Set(options?.bookshelfIds ?? [draft.bookshelfId])];
  const bookshelfId = options?.primaryBookshelfId ?? draft.bookshelfId;
  if (!bookshelfIds.length || !bookshelfIds.includes(bookshelfId)) {
    throw new Error('At least one Bookshelf must be selected');
  }
  const mediaSource = hostedStoryMediaSource(draft.media);
  const files = dependencies.files(mediaSource);
  const storyId = await dependencies.publish({
    submissionId: draft.id,
    bookshelfId,
    bookshelfIds,
    readerId: draft.readerId,
    title: options ? options.title : draft.title,
    // Notes stay in local state; preview publication never sends family notes.
    note: null,
    mediaSource,
    fileCount: files.length,
    readFile: (index) => files[index](),
  });
  await dependencies.discard(draft.id);
  return storyId;
}
