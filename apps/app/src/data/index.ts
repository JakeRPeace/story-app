import { useLocalStories, createDraft, saveDraftClip, finishDraft, discardDraft, getActiveDraft, getDraftPlaybackSource, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles, repairProtection, retryPendingTake, discardPendingTake, recoverPendingTake, dismissPendingTakeCheck, assignRecoveredRecordingReader, keepRecoveredRecording } from './local-story-repository';
import type { RecordingRepository } from './recording-repository';

/** The seam to swap for a backend repository later. */
export { localStoryRepository as storyRepository } from './local-story-repository';

export function useStoryRepository() {
  return useLocalStories().repository;
}

export {
  createDraft, saveDraftClip, finishDraft, discardDraft, deleteStory, getActiveDraft, getDraftPlaybackSource, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles,
  repairProtection, repairStoryNotes, assignRecoveredRecordingReader, keepRecoveredRecording,
  useLocalStories, hydrateLocalStories, retryLoad, dismissRecoveryNotice, DraftExistsError,
  rememberPendingRecording, retryPendingTake, discardPendingTake, recoverPendingTake, dismissPendingTakeCheck,
} from './local-story-repository';
export type { RecordingRepository } from './recording-repository';
export type { PendingTake, RestoreResult } from './local-manifest-core';
export { NeedsCheckError, PENDING_TAKE_CHECK_MESSAGE, PENDING_TAKE_UNSAVED_MESSAGE, PROTECTION_CHECK_MESSAGE, STORY_NOTE_MAX_LENGTH } from './local-manifest-core';

export const recordingRepository: RecordingRepository = { createDraft, saveDraftClip, finishDraft, discardDraft, getActiveDraft, getDraftPlaybackSource, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles, repairProtection, retryPendingTake, discardPendingTake, recoverPendingTake, dismissPendingTakeCheck, assignRecoveredRecordingReader, keepRecoveredRecording };
export const useRecordingRepository = () => recordingRepository;
