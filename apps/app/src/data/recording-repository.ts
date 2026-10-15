import type { LocalStoryRecord } from './local-story-repository';
import type { RestoreResult } from './local-manifest-core';

export interface RecordingRepository {
  recoverPendingTake(bookshelfId: string): Promise<void>;
  dismissPendingTakeCheck(): Promise<void>;
  retryPendingTake(bookshelfId?: string): Promise<void>;
  discardPendingTake(): Promise<void>;
  restoreOlderStories(bookshelfId: string): Promise<RestoreResult>;
  startFreshKeepingFiles(): Promise<void>;
  repairProtection(): Promise<void>;
  assignRecoveredRecordingReader(id: string, readerId: string): Promise<void>;
  keepRecoveredRecording(id: string, readerId: string): Promise<void>;
  createDraft(readerId: string, bookshelfId: string, options?: { reuseExistingDraft?: boolean }): Promise<LocalStoryRecord>;
  saveDraftClip(id: string, clip: { sourceUri: string } | { sampleKey: string }, durationMs: number): Promise<void>;
  finishDraft(id: string, readerId?: string): Promise<void>;
  discardDraft(id: string): Promise<void>;
  getActiveDraft(readerId: string, bookshelfId: string): LocalStoryRecord | undefined;
  listRecoveredRecordings(): LocalStoryRecord[];
}
