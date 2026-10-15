import type { LocalStoryRecord } from './local-story-repository';

export interface RecordingRepository {
  restoreOlderStories(): Promise<{ restored: number; skipped: number }>;
  startFreshKeepingFiles(): Promise<void>;
  createDraft(readerId: string, bookshelfId: string, options?: { reuseExistingDraft?: boolean }): Promise<LocalStoryRecord>;
  saveDraftClip(id: string, clip: { sourceUri: string } | { sampleKey: string }, durationMs: number): Promise<void>;
  finishDraft(id: string): Promise<void>;
  discardDraft(id: string): Promise<void>;
  getActiveDraft(readerId: string, bookshelfId: string): LocalStoryRecord | undefined;
}
