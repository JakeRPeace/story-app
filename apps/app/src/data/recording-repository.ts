import type { LocalStoryRecord } from './local-story-repository';
import type { DraftStorySelection, RestoreResult } from './local-manifest-core';
import type { StorySummary } from './story-repository';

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
  createDraft(readerId: string, bookshelfId: string, options?: {
    reuseExistingDraft?: boolean;
    selectedBookshelfIds?: readonly string[];
    storySelection?: DraftStorySelection;
  }): Promise<LocalStoryRecord>;
  saveDraftClip(id: string, clip: { sourceUri: string } | { sampleKey: string }, durationMs: number): Promise<void>;
  saveDraftTitle(id: string, readerId: string, title: string): Promise<void>;
  finishDraft(id: string, readerId?: string, options?: { note?: string; title?: string; bookshelfIds?: readonly string[]; primaryBookshelfId?: string }): Promise<void>;
  getDraftPlaybackSource(id: string): StorySummary['playbackSource'];
  discardDraft(id: string): Promise<void>;
  getActiveDraft(readerId: string, bookshelfId?: string): LocalStoryRecord | undefined;
  listRecoveredRecordings(): LocalStoryRecord[];
}
