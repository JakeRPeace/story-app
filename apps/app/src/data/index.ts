import { localStoryRepository, createDraft, saveDraftClip, finishDraft, discardDraft, getActiveDraft, getDraftPlaybackSource, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles, repairProtection, retryPendingTake, discardPendingTake, recoverPendingTake, dismissPendingTakeCheck, assignRecoveredRecordingReader, keepRecoveredRecording } from './local-story-repository';
import { supabaseStoryRepository } from './supabase-story-repository';
import type { StoryRepository } from './story-repository';
import type { RecordingRepository } from './recording-repository';

/** Remote story reads are opt-in in development and remain off in app builds. */
const useSupabaseStoryRepository =
  __DEV__ && process.env.EXPO_PUBLIC_STORY_REPOSITORY === 'supabase';

/** The app-wide async-capable repository seam; local remains the release default. */
export const storyRepository: StoryRepository = useSupabaseStoryRepository
  ? supabaseStoryRepository
  : localStoryRepository;

export function useStoryRepository() {
  return storyRepository;
}

export {
  createDraft, saveDraftClip, finishDraft, discardDraft, discardDraftReplacement, deleteStory, getActiveDraft, getDraftPlaybackSource, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles,
  repairProtection, assignRecoveredRecordingReader, keepRecoveredRecording,
  useLocalStories, hydrateLocalStories, retryLoad, dismissRecoveryNotice, DraftExistsError,
  rememberPendingRecording, retryPendingTake, discardPendingTake, recoverPendingTake, dismissPendingTakeCheck,
} from './local-story-repository';
export type { RecordingRepository } from './recording-repository';
export type { PendingTake, RestoreResult } from './local-manifest-core';
export { NeedsCheckError, PENDING_TAKE_CHECK_MESSAGE, PENDING_TAKE_UNSAVED_MESSAGE, PROTECTION_CHECK_MESSAGE, STORY_NOTE_MAX_LENGTH, STORY_TITLE_MAX_LENGTH } from './local-manifest-core';

export const recordingRepository: RecordingRepository = { createDraft, saveDraftClip, finishDraft, discardDraft, getActiveDraft, getDraftPlaybackSource, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles, repairProtection, retryPendingTake, discardPendingTake, recoverPendingTake, dismissPendingTakeCheck, assignRecoveredRecordingReader, keepRecoveredRecording };
export const useRecordingRepository = () => recordingRepository;
