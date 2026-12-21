import { sanitizeStoryNote, type ManifestRecord } from './local-manifest-core';
import type { StoryMediaSource, StoryMediaUpload, StoryPublishResult, StoryUploadProgress } from './story-media';
import { hostedStoryMediaSource } from './hosted-preview';

type SubmitOptions = {
  title?: string;
  note?: string;
  bookshelfIds?: readonly string[];
  primaryBookshelfId?: string;
  onProgress?: (progress: StoryUploadProgress) => void;
};
type SubmitDependencies = {
  files(source: StoryMediaSource): (() => Promise<ArrayBuffer>)[];
  /** Native only: streams a camera segment from disk to an upload URL. Never used for the sample. */
  uploadFile?(source: StoryMediaSource, index: number, url: string, onProgress?: (fraction: number) => void): Promise<void>;
  publish(upload: StoryMediaUpload): Promise<StoryPublishResult>;
  discard(id: string): Promise<void>;
  reserveDraftBookshelf?(id: string, readerId: string, bookshelfId: string): Promise<void>;
};

const submittingDrafts = new Set<string>();

/** Do not release any local bytes until the server confirms finalization. */
export async function submitStory(
  draft: ManifestRecord,
  options: SubmitOptions | undefined,
  dependencies: SubmitDependencies,
): Promise<StoryPublishResult> {
  // The same draft can be open on a second route while the first is still uploading.
  if (submittingDrafts.has(draft.id)) throw new Error('This Story is already being added.');
  submittingDrafts.add(draft.id);
  try {
    return await publishDraft(draft, options, dependencies);
  } finally {
    submittingDrafts.delete(draft.id);
  }
}

async function publishDraft(
  draft: ManifestRecord,
  options: SubmitOptions | undefined,
  dependencies: SubmitDependencies,
): Promise<StoryPublishResult> {
  const bookshelfIds = [...new Set(options?.bookshelfIds ?? draft.selectedBookshelfIds ?? [draft.bookshelfId])];
  const bookshelfId = draft.reservedBookshelfId ?? options?.primaryBookshelfId
    ?? (bookshelfIds.includes(draft.bookshelfId) ? draft.bookshelfId : bookshelfIds[0]);
  if (!bookshelfIds.length || !bookshelfIds.includes(bookshelfId)) {
    throw new Error('At least one Bookshelf must be selected');
  }
  const mediaSource = hostedStoryMediaSource(draft.media);
  const files = dependencies.files(mediaSource);
  await dependencies.reserveDraftBookshelf?.(draft.id, draft.readerId, bookshelfId);
  const published = await dependencies.publish({
    submissionId: draft.submissionId ?? draft.id,
    bookshelfId,
    bookshelfIds,
    reservedBookshelfId: bookshelfId,
    readerId: draft.readerId,
    title: options ? options.title : draft.title,
    ...(draft.storySelection ? { storySelection: draft.storySelection } : {}),
    note: sanitizeStoryNote(options ? options.note : draft.note) ?? null,
    mediaSource,
    fileCount: files.length,
    readFile: (index) => files[index](),
    ...(dependencies.uploadFile && typeof mediaSource === 'object'
      ? {
        uploadFile: (index: number, url: string, onProgress?: (fraction: number) => void) =>
          onProgress
            ? dependencies.uploadFile!(mediaSource, index, url, onProgress)
            : dependencies.uploadFile!(mediaSource, index, url),
      }
      : {}),
    ...(options?.onProgress ? { onProgress: options.onProgress } : {}),
  });
  if (!published.storyId || !published.linkedBookshelfIds.length ||
    published.linkedBookshelfIds.some((id) => !bookshelfIds.includes(id))) {
    throw new Error('Your Story is still here. Please try again.');
  }
  await dependencies.discard(draft.id);
  return published;
}
