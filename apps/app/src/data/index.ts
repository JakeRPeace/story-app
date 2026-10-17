import { localStoryRepository, createDraft, saveDraftClip, finishDraft, discardDraft, getActiveDraft, getDraftPlaybackSource, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles, repairProtection, retryPendingTake, discardPendingTake, recoverPendingTake, dismissPendingTakeCheck, assignRecoveredRecordingReader, keepRecoveredRecording, getDraftForUpload } from './local-story-repository';
import { supabaseStoryRepository } from './supabase-story-repository';
import type { StoryRepository } from './story-repository';
import type { RecordingRepository } from './recording-repository';
import { supabaseStoriesSelected } from './hosted-preview';
import { storyMediaFiles } from './read-story-media';
import { submitStory } from './submit-story';

/** The app-wide async-capable repository seam; local remains the release default. */
export const storyRepository: StoryRepository = supabaseStoriesSelected
  ? supabaseStoryRepository
  : localStoryRepository;

export function useStoryRepository() {
  return storyRepository;
}

export { useAppStories } from './use-app-stories';

/** Return the hosted id for navigation; local mode preserves existing behavior. */
export async function submitDraft(id: string, readerId?: string, options?: { title?: string; note?: string; bookshelfIds?: readonly string[]; primaryBookshelfId?: string }): Promise<string> {
  if (!supabaseStoriesSelected) {
    await finishDraft(id, readerId, options);
    return id;
  }
  const draft = getDraftForUpload(id);
  if (readerId && readerId !== draft.readerId) throw new Error('Only the owning Reader can add this Story');
  return submitStory(draft, options, {
    files: storyMediaFiles,
    publish: (upload) => supabaseStoryRepository.publishStory(upload),
    discard: discardDraft,
  });
}

export async function submitRecoveredRecording(id: string, readerId: string): Promise<string> {
  if (!supabaseStoriesSelected) { await keepRecoveredRecording(id, readerId); return id; }
  const draft = getDraftForUpload(id);
  if (!draft.recovered || draft.readerId !== readerId) throw new Error('Only the assigned Reader can add this recording');
  return submitDraft(id, readerId);
}

export {
  createDraft, saveDraftClip, finishDraft, discardDraft, discardDraftReplacement, deleteStory, restoreStory, getActiveDraft, getDraftPlaybackSource, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles,
  repairProtection, assignRecoveredRecordingReader, keepRecoveredRecording,
  useLocalStories, hydrateLocalStories, retryLoad, dismissRecoveryNotice, DraftExistsError,
  rememberPendingRecording, retryPendingTake, discardPendingTake, recoverPendingTake, dismissPendingTakeCheck,
} from './local-story-repository';
export type { RecordingRepository } from './recording-repository';
export type { PendingTake, RestoreResult } from './local-manifest-core';
export { NeedsCheckError, normalizeStoryTitleInput, PENDING_TAKE_CHECK_MESSAGE, PENDING_TAKE_UNSAVED_MESSAGE, PROTECTION_CHECK_MESSAGE, STORY_NOTE_MAX_LENGTH, STORY_TITLE_MAX_LENGTH } from './local-manifest-core';

export const recordingRepository: RecordingRepository = { createDraft, saveDraftClip, finishDraft: async (...args) => { await submitDraft(...args); }, discardDraft, getActiveDraft, getDraftPlaybackSource, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles, repairProtection, retryPendingTake, discardPendingTake, recoverPendingTake, dismissPendingTakeCheck, assignRecoveredRecordingReader, keepRecoveredRecording: async (...args) => { await submitRecoveredRecording(...args); } };
export const useRecordingRepository = () => recordingRepository;
