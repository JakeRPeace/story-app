import type { ManifestRecord } from './local-manifest-core';
import type { StoryMediaUpload } from './story-media';

/** Do not release any local bytes until the server confirms finalization. */
export async function submitStory(
  draft: ManifestRecord,
  options: { title?: string; note?: string } | undefined,
  dependencies: {
    files: (() => Promise<ArrayBuffer>)[];
    publish(upload: StoryMediaUpload): Promise<string>;
    discard(id: string): Promise<void>;
  },
): Promise<string> {
  const storyId = await dependencies.publish({
    submissionId: draft.id,
    bookshelfId: draft.bookshelfId,
    readerId: draft.readerId,
    title: options ? options.title : draft.title,
    note: options ? options.note : draft.note,
    fileCount: dependencies.files.length,
    readFile: (index) => dependencies.files[index](),
  });
  await dependencies.discard(draft.id);
  return storyId;
}
