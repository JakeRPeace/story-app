import type { ManifestRecord } from './local-manifest-core';
import type { StoryMediaUpload } from './story-media';
import { hostedStoryMediaSource } from './hosted-preview';

/** Do not release any local bytes until the server confirms finalization. */
export async function submitStory(
  draft: ManifestRecord,
  options: { title?: string; note?: string } | undefined,
  dependencies: {
    files(source: number): (() => Promise<ArrayBuffer>)[];
    publish(upload: StoryMediaUpload): Promise<string>;
    discard(id: string): Promise<void>;
  },
): Promise<string> {
  const mediaSource = hostedStoryMediaSource(draft.media);
  const files = dependencies.files(mediaSource);
  const storyId = await dependencies.publish({
    submissionId: draft.id,
    bookshelfId: draft.bookshelfId,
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
