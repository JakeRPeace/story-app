import { canCleanUp, orphanClips } from './sweep-policy';

export type ManifestRecord = {
  id: string;
  readerId: string;
  bookshelfId: string;
  state: 'draft' | 'finished';
  createdAt: string;
  updatedAt: string;
  durationMs?: number;
  media: { kind: 'file'; relativePath: string } | { kind: 'sample'; sampleKey: string } | null;
};

export const DRAFT_RETENTION_DAYS = 14;

export interface ManifestStore {
  readManifest(): Promise<string | null>;
  quarantineManifest(json: string): Promise<void>;
  writeManifest(json: string): Promise<void>;
  corruptBackupExists(): boolean;
  sweepDisabled(): boolean;
  disableSweep(fingerprint: string): Promise<void>;
  recoveryIncident(): Promise<string | null>;
  noticeDismissed(): Promise<string | null>;
  dismissRecoveryNotice(incident: string): Promise<void>;
  listClipPaths(): string[];
  resolveClipUri(path: string): string | undefined;
  deleteClip(path: string): void;
}

export async function persistManifest(store: ManifestStore, stories: unknown[], unknownRecords: unknown[] = []) {
  await store.writeManifest(JSON.stringify({ version: 1, stories: [...stories, ...unknownRecords] }));
}

export async function loadManifest(store: ManifestStore) {
  const json = await store.readManifest();
  let records: unknown[] = [];
  if (json !== null) {
    try {
      const manifest = JSON.parse(json);
      if (manifest?.version !== 1 || !Array.isArray(manifest.stories)) throw new Error('Invalid manifest');
      records = manifest.stories;
    } catch {
      // Quarantine must verify the copy before removing the original or allowing writes.
      await store.quarantineManifest(json);
      await persistManifest(store, []);
    }
  } else {
    const clips = store.listClipPaths();
    if (clips.length) await store.disableSweep(`missing-${clips.length}`);
    await persistManifest(store, []);
  }
  const incident = await store.recoveryIncident();
  return { records, recoveryNotice: incident !== null && incident !== await store.noticeDismissed() };
}

export async function cleanupManifest(store: ManifestStore, stories: ManifestRecord[], unknownRecords: unknown[], now: number) {
  const clipPaths = store.listClipPaths();
  const allowed = canCleanUp({ manifest: 'ok', clipPaths, corruptBackupExists: store.corruptBackupExists(), sweepDisabled: store.sweepDisabled() });
  if (!allowed) return stories;
  const cutoff = now - DRAFT_RETENTION_DAYS * 86400000;
  const removed: ManifestRecord[] = [];
  const kept: ManifestRecord[] = [];
  for (const record of [...stories].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))) {
    let reason;
    if (record.state === 'draft' && Date.parse(record.createdAt) < cutoff) reason = 'expired';
    else if (record.state === 'draft' && record.media === null) reason = 'empty draft';
    else if (record.media?.kind === 'file' && !store.resolveClipUri(record.media.relativePath)) reason = 'missing file';
    else if (record.state === 'draft' && kept.some((s) => s.state === 'draft' &&
      s.readerId === record.readerId && s.bookshelfId === record.bookshelfId)) reason = 'duplicate draft';
    if (reason) {
      removed.push(record);
    } else kept.push(record);
  }
  // Persist before deleting anything, so failed cleanup retains loaded records and files.
  if (removed.length) await persistManifest(store, kept, unknownRecords);
  const referenced = new Set(kept.flatMap((record) =>
    record.media?.kind === 'file' ? [record.media.relativePath] : []));
  // Unknown records may belong to a newer schema; retain their referenced files too.
  for (const record of unknownRecords) {
    const path = (record as { media?: { relativePath?: unknown } } | null)?.media?.relativePath;
    if (typeof path === 'string') referenced.add(path);
  }
  for (const path of orphanClips(clipPaths, referenced, allowed)) {
    store.deleteClip(path);
  }
  return kept;
}
