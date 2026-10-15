import { useLocalStories, createDraft, saveDraftClip, finishDraft, discardDraft, getActiveDraft, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles, retryPendingTake, discardPendingTake } from './local-story-repository';
import type { RecordingRepository } from './recording-repository';

/** The seam to swap for a backend repository later. */
export { localStoryRepository as storyRepository } from './local-story-repository';

export function useStoryRepository() {
  return useLocalStories().repository;
}

export {
  createDraft, saveDraftClip, finishDraft, discardDraft, getActiveDraft, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles,
  useLocalStories, hydrateLocalStories, retryLoad, dismissRecoveryNotice, DraftExistsError,
  rememberPendingRecording, retryPendingTake, discardPendingTake,
} from './local-story-repository';
export type { RecordingRepository } from './recording-repository';
export type { PendingTake, RestoreResult } from './local-manifest-core';

export const recordingRepository: RecordingRepository = { createDraft, saveDraftClip, finishDraft, discardDraft, getActiveDraft, listRecoveredRecordings, restoreOlderStories, startFreshKeepingFiles, retryPendingTake, discardPendingTake };
export const useRecordingRepository = () => recordingRepository;
