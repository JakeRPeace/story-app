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

export function validManifestRecord(value: unknown): value is ManifestRecord {
  const record = value as ManifestRecord;
  return (
    !!record &&
    typeof record.id === 'string' &&
    /^local-[a-z0-9-]+$/.test(record.id) &&
    typeof record.readerId === 'string' &&
    typeof record.bookshelfId === 'string' &&
    ['draft', 'finished'].includes(record.state) &&
    Number.isFinite(Date.parse(record.createdAt)) &&
    Number.isFinite(Date.parse(record.updatedAt)) &&
    (record.media === null ||
      (record.media?.kind === 'sample' &&
        record.media.sampleKey === 'sample-recording') ||
      (record.media?.kind === 'file' && typeof record.media.relativePath === 'string' &&
        /^stories\/[a-z0-9-]+-[a-z0-9]+\.mp4$/.test(record.media.relativePath) &&
        record.media.relativePath.startsWith(`stories/${record.id}-`)))
  );
}

export const DRAFT_RETENTION_DAYS = 14;

export interface ManifestStore {
  listCorruptBackups(): Promise<{ name: string; json: string }[]>;
  clearRecoveryFlags(): Promise<void>;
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
  return { records, recoveryPending: store.corruptBackupExists() || store.sweepDisabled(), recoveryNotice: incident !== null && incident !== await store.noticeDismissed() };
}

export async function cleanupManifest(store: ManifestStore, stories: ManifestRecord[], unknownRecords: unknown[], now: number) {
  const clipPaths = store.listClipPaths();
  const allowed = canCleanUp({ manifest: 'ok', clipPaths, corruptBackupExists: store.corruptBackupExists(), sweepDisabled: store.sweepDisabled() });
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
  await persistManifest(store, kept, unknownRecords);
  const referenced = new Set(kept.flatMap((record) =>
    record.media?.kind === 'file' ? [record.media.relativePath] : []));
  // Unknown records may belong to a newer schema; retain their referenced files too.
  for (const record of unknownRecords) {
    const path = (record as { media?: { relativePath?: unknown } } | null)?.media?.relativePath;
    if (typeof path === 'string') referenced.add(path);
  }
  for (const record of removed) {
    if (record.media?.kind === 'file' && !referenced.has(record.media.relativePath)) {
      store.deleteClip(record.media.relativePath);
    }
  }
  for (const path of orphanClips(clipPaths, referenced, allowed)) {
    store.deleteClip(path);
  }
  return kept;
}

export async function restoreFromNewestBackup(store: ManifestStore, current: unknown[], _now: number) {
  const backup = (await store.listCorruptBackups())[0];
  let records: unknown[] = [];
  try {
    const parsed = JSON.parse(backup?.json ?? 'null');
    records = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.stories) ? parsed.stories : [];
  } catch { /* Unreadable backups stay safely stored. */ }
  const merged = [...current];
  const ids = new Set(current.map((record) => (record as { id?: unknown } | null)?.id));
  let restored = 0;
  for (const record of records) {
    if (!validManifestRecord(record) || ids.has(record.id) ||
      (record.media?.kind === 'file' && !store.resolveClipUri(record.media.relativePath))) continue;
    merged.push(record);
    ids.add(record.id);
    restored++;
  }
  await persistManifest(store, merged);
  await store.clearRecoveryFlags();
  return { restored, skipped: records.length - restored };
}

export async function startFresh(store: ManifestStore) {
  await store.clearRecoveryFlags();
}
