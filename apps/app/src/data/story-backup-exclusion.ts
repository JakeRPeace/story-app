import { requireOptionalNativeModule } from 'expo';

type BackupReadback = { file: string; excluded: boolean };
type StoryBackupModule = { apply(): BackupReadback[]; applySource(uri: string): BackupReadback; status(): BackupReadback[] };
const native = requireOptionalNativeModule<StoryBackupModule>('StoryMediaBackup');
let lastApplySucceeded = false;

/** Unsupported (including Expo Go) never counts as physical-device evidence. */
export function applyStoryBackupExclusion(sourceUri?: string): void {
  try {
    if (sourceUri) {
      const source = native?.applySource(sourceUri);
      if (!source?.excluded) { lastApplySucceeded = false; return; }
    }
    const result = native?.apply();
    lastApplySucceeded = !!result && result.every(file => file.excluded);
  } catch { lastApplySucceeded = false; }
}

/** The marker is recovery authority and must never be copied into device backups. */
export function applyStoryRemovalBackupExclusion(): void {
  try {
    const result = native?.apply();
    lastApplySucceeded = !!result && result.every(file => file.excluded);
  } catch { lastApplySucceeded = false; }
}

/** Development-build read-back seam. IDs/paths must not be sent to telemetry. */
export function storyBackupExclusionStatus() {
  try {
    const files = native?.status();
    return { supported: !!native, applied: lastApplySucceeded, verified: !!files && files.length > 0 && files.every(file => file.excluded), files: files ?? [] };
  } catch {
    return { supported: !!native, applied: false, verified: false, files: [] as BackupReadback[] };
  }
}
