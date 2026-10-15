import type { LocalStoryRecord } from './local-story-repository';
import type { RestoreResult } from './local-manifest-core';

export interface RecordingRepository {
  retryPendingTake(): Promise<void>;
  discardPendingTake(): Promise<void>;
  restoreOlderStories(bookshelfId: string, readerId?: string): Promise<RestoreResult>;
  startFreshKeepingFiles(): Promise<void>;
  createDraft(readerId: string, bookshelfId: string, options?: { reuseExistingDraft?: boolean }): Promise<LocalStoryRecord>;
  saveDraftClip(id: string, clip: { sourceUri: string } | { sampleKey: string }, durationMs: number): Promise<void>;
  finishDraft(id: string, readerId?: string): Promise<void>;
  discardDraft(id: string): Promise<void>;
  getActiveDraft(readerId: string, bookshelfId: string): LocalStoryRecord | undefined;
  listRecoveredRecordings(): LocalStoryRecord[];
}
