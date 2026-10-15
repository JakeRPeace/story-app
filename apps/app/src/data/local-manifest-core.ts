import { canCleanUp, orphanClips } from './sweep-policy';

export type ManifestRecord = {
  id: string;
  readerId: string;
  bookshelfId: string;
  state: 'draft' | 'finished';
  recovered?: boolean;
  restoredAt?: string;
  createdAt: string;
  updatedAt: string;
  durationMs?: number;
  /** Private family content; never include in diagnostics. */
  note?: string;
  media: { kind: 'file'; relativePath: string } | { kind: 'sample'; sampleKey: string } | null;
};

export const MANIFEST_VERSION = 2;
export const STORY_NOTE_MAX_LENGTH = 280;

/** Optional family content must never make an otherwise readable Story fail to load. */
export function sanitizeStoryNote(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim().slice(0, STORY_NOTE_MAX_LENGTH).trimEnd() || undefined : undefined;
}

function sanitizeRecordNote(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.hasOwn(value, 'note')) return value;
  const { note, ...rest } = value as Record<string, unknown>;
  const sanitized = sanitizeStoryNote(note);
  if (sanitized !== undefined && sanitized === note) return value;
  return sanitized === undefined ? rest : { ...rest, note: sanitized };
}

/** v1 records need no new fields. Preserve unknown records and all unrelated data. */
export function migrateManifest(value: unknown): { version: number; stories: unknown[] } {
  const manifest = value as { version?: unknown; stories?: unknown } | null;
  if (!manifest || (manifest.version !== 1 && manifest.version !== MANIFEST_VERSION) || !Array.isArray(manifest.stories)) {
    throw new Error('Invalid manifest');
  }
  return { version: MANIFEST_VERSION, stories: manifest.stories.map(sanitizeRecordNote) };
}

/** Erase only the removed Stories' notes; retain recovery metadata and every other Story. */
export function removeStoryNotesFromBackup(json: string, ids: readonly string[]): string {
  let parsed;
  let records: unknown[];
  try {
    parsed = JSON.parse(json);
    records = Array.isArray(parsed) ? parsed : parsed?.stories;
    if (!Array.isArray(records)) throw new Error('Invalid backup');
  } catch {
    // Do not report successful erasure while a matching unreadable backup remains.
    if (ids.some((id) => json.includes(id))) throw new Error('Story backup needs a check');
    return json;
  }
  let changed = false;
  const next = records.map((record) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return record;
    const value = record as Record<string, unknown>;
    if (typeof value.id !== 'string' || !ids.includes(value.id) || !Object.hasOwn(value, 'note')) return record;
    const { note: _note, ...rest } = value;
    changed = true;
    return rest;
  });
  return changed ? JSON.stringify(Array.isArray(parsed) ? next : { ...parsed, stories: next }) : json;
}

export function validManifestRecord(value: unknown): value is ManifestRecord {
  const record = value as ManifestRecord;
  return (
    !!record &&
    typeof record.id === 'string' &&
    /^local-[a-z0-9-]+$/.test(record.id) &&
    typeof record.readerId === 'string' &&
    typeof record.bookshelfId === 'string' &&
    ['draft', 'finished'].includes(record.state) &&
    (record.recovered === undefined || typeof record.recovered === 'boolean') &&
    (record.restoredAt === undefined || (typeof record.restoredAt === 'string' && Number.isFinite(Date.parse(record.restoredAt)))) &&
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
export const PROTECTION_CHECK_MESSAGE = 'We need to check older recordings before deleting anything.';
export const PENDING_TAKE_CHECK_MESSAGE = 'A recording needs a check. Nothing was deleted.';
export const PENDING_TAKE_UNSAVED_MESSAGE = "This take isn't saved yet. If you leave, it may be lost.";
export type ProtectionList = 'protected-clips' | 'tombstones';

export class NeedsCheckError extends Error {
  constructor() {
    super(PROTECTION_CHECK_MESSAGE);
    this.name = 'NeedsCheckError';
  }
}

export type PendingTake = {
  draftId: string;
  readerId: string;
  bookshelfId: string;
  cacheFileName: string;
  importPath?: string;
  durationMs: number;
  createdAt: string;
};

export function validCameraCacheFileName(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(mp4|mov)$/i.test(value);
}

export function validPendingTake(value: unknown): value is PendingTake {
  const take = value as PendingTake;
  return !!take && typeof take.draftId === 'string' && /^local-[a-z0-9-]+$/.test(take.draftId) &&
    typeof take.readerId === 'string' && typeof take.bookshelfId === 'string' &&
    validCameraCacheFileName(take.cacheFileName) &&
    (take.importPath === undefined || (typeof take.importPath === 'string' &&
      /^stories\/[a-z0-9-]+-[a-z0-9]+\.mp4$/.test(take.importPath) && take.importPath.startsWith(`stories/${take.draftId}-`))) &&
    Number.isFinite(take.durationMs) && take.durationMs > 0 && take.durationMs <= 1800000 &&
    typeof take.createdAt === 'string' && Number.isFinite(Date.parse(take.createdAt));
}

export interface ManifestStore {
  readPendingTake(): PendingTake | null;
  listCorruptBackups(includeResolved?: boolean): Promise<{ name: string; json: string }[]>;
  clearRecoveryFlags(names: string[], enableSweep: boolean): Promise<void>;
  protectedClipPaths(): string[];
  writeProtectedClips(paths: string[]): Promise<void>;
  tombstones(): string[];
  appendTombstones(values: string[]): Promise<boolean>;
  needsCheck(): boolean;
  quarantineProtection(names: ProtectionList[]): Promise<void>;
  repairProtection(current: unknown[]): Promise<void>;
  readManifest(): Promise<string | null>;
  quarantineManifest(json: string): Promise<void>;
  writeManifest(json: string): Promise<void>;
  removeStoryNotes(ids: string[]): Promise<void>;
  corruptBackupExists(includeResolved?: boolean): boolean;
  sweepDisabled(): boolean;
  disableSweep(fingerprint: string): Promise<void>;
  recoveryIncident(): Promise<string | null>;
  noticeDismissed(): Promise<string | null>;
  dismissRecoveryNotice(incident: string): Promise<void>;
  listClipPaths(): string[];
  clipModificationTime?(path: string): number | null | undefined;
  resolveClipUri(path: string): string | undefined;
  deleteClip(path: string): void;
}

export type RestoreResult = { restored: number; carried: number; unresolvedClips: number; cleared: boolean };
const recordInfo = (record: unknown) => record as { id?: unknown; readerId?: unknown; media?: { relativePath?: unknown } } | null;
export function fileReferences(records: unknown[]) {
  return new Set(records.flatMap((record) => {
    const path = recordInfo(record)?.media?.relativePath;
    return typeof path === 'string' ? [path] : [];
  }));
}

/** Preserve every readable skip entry and keep absent backup records from returning. */
export function rebuildTombstones(current: unknown[], values: string[], quarantined: { json: string }[], backups: { json: string }[]) {
  const entries = new Set(values);
  for (const backup of quarantined) {
    try {
      const parsed: unknown = JSON.parse(backup.json);
      if (Array.isArray(parsed)) for (const value of parsed) if (typeof value === 'string') entries.add(value);
    } catch { /* Preserve the entries from the other readable lists. */ }
  }
  const currentIds = new Set(current.map((record) => recordInfo(record)?.id));
  for (const backup of backups) {
    try {
      const parsed = JSON.parse(backup.json);
      const records: unknown[] = Array.isArray(parsed) ? parsed : parsed?.stories;
      if (!Array.isArray(records)) continue;
      for (const record of records) {
        const id = recordInfo(record)?.id;
        if (typeof id === 'string' && !currentIds.has(id)) entries.add(id);
      }
    } catch { /* An unreadable backup cannot supply record ids. */ }
  }
  return [...entries];
}

function tombstoneKeepEntries(clipPaths: string[], current: unknown[], pending: PendingTake | null) {
  const keep = new Set([...clipPaths, ...fileReferences(current)]);
  for (const record of current) {
    const id = recordInfo(record)?.id;
    if (typeof id === 'string') keep.add(id);
  }
  if (pending) {
    keep.add(pending.draftId);
    if (pending.importPath) {
      keep.add(pending.importPath);
      keep.add(`${pending.importPath}.tmp`);
    }
  }
  for (const path of keep) {
    const id = /^stories\/(local-[a-z0-9-]+)-[a-z0-9]+\.mp4(?:\.tmp)?$/.exec(path)?.[1];
    if (id) keep.add(id);
  }
  return keep;
}

/** Retain recent deletion history plus every entry that still has an owner or file. */
export function capTombstones(values: string[], clipPaths: string[], current: unknown[], pending: PendingTake | null) {
  const entries = [...new Set(values)];
  const recent = new Set(entries.slice(-500));
  const keep = tombstoneKeepEntries(clipPaths, current, pending);
  return entries.filter((value) => recent.has(value) || keep.has(value));
}

/** Only forget deleted paths after every retained backup can be checked. */
export function pruneTombstones(values: string[], clipPaths: string[], backups: { json: string }[], current: unknown[] = [], pending: PendingTake | null = null) {
  const entries = new Set(values);
  const keep = tombstoneKeepEntries(clipPaths, current, pending);
  const backupPaths = new Set<string>();
  const backupIds = new Set<string>();
  for (const backup of backups) {
    try {
      const parsed = JSON.parse(backup.json);
      const records: unknown[] = Array.isArray(parsed) ? parsed : parsed?.stories;
      if (!Array.isArray(records)) return [...entries];
      for (const path of fileReferences(records)) backupPaths.add(path);
      for (const record of records) {
        const id = recordInfo(record)?.id;
        if (typeof id === 'string') backupIds.add(id);
      }
    } catch { return [...entries]; }
  }
  const removedPaths = new Set([...entries].filter((value) => value.startsWith('stories/') && !keep.has(value) && !backupPaths.has(value)));
  const pathsById = new Map<string, string[]>();
  for (const path of entries) {
    const id = /^stories\/(local-[a-z0-9-]+)-[a-z0-9]+\.mp4(?:\.tmp)?$/.exec(path)?.[1];
    if (id) pathsById.set(id, [...(pathsById.get(id) ?? []), path]);
  }
  return [...entries].filter((value) => {
    if (removedPaths.has(value)) return false;
    const paths = pathsById.get(value);
    return keep.has(value) || backupIds.has(value) || !paths?.length || paths.some((path) => !removedPaths.has(path));
  });
}

export async function persistManifest(store: ManifestStore, stories: unknown[], unknownRecords: unknown[] = []) {
  const next = [...stories, ...unknownRecords].map(sanitizeRecordNote);
  const previousJson = await store.readManifest();
  let previous: unknown[] = [];
  try {
    const parsed = previousJson === null ? null : JSON.parse(previousJson);
    if (Array.isArray(parsed?.stories)) previous = parsed.stories;
  } catch { /* The loader quarantines unreadable manifests before mutation. */ }
  const ids = new Set(next.map((record) => recordInfo(record)?.id));
  const removedIds = previous.flatMap((record) => {
    const id = recordInfo(record)?.id;
    return typeof id === 'string' && !ids.has(id) ? [id] : [];
  });
  // This also covers expiry, replacement, discard and any erase-all write.
  // Redact backups before committing removal, so failed erasure retains the live Story.
  if (removedIds.length) await store.removeStoryNotes(removedIds);
  await store.writeManifest(JSON.stringify({ version: MANIFEST_VERSION, stories: next }));
}

export async function checkProtection(store: ManifestStore) {
  let paths = new Set<string>(), tombstones = new Set<string>();
  const bad: ProtectionList[] = [];
  try { paths = new Set(store.protectedClipPaths()); } catch { bad.push('protected-clips'); }
  try { tombstones = new Set(store.tombstones()); } catch { bad.push('tombstones'); }
  if (bad.length) {
    // A failed quarantine still blocks this action; keep the original for a retry.
    try { await store.quarantineProtection(bad); } catch { /* Fail closed. */ }
  }
  const needsCheck = bad.length > 0 || store.needsCheck();
  return { paths, tombstones, needsCheck };
}

export async function loadManifest(store: ManifestStore) {
  const json = await store.readManifest();
  let records: unknown[] = [];
  if (json !== null) {
    try {
      // Migrate in memory; the next normal atomic write commits the new version.
      // Loading must not write around unreadable protection or recovery safeguards.
      records = migrateManifest(JSON.parse(json)).stories;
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
  const protection = await checkProtection(store);
  const incident = protection.needsCheck ? 'protection needs check' : await store.recoveryIncident();
  return { records, needsCheck: protection.needsCheck, protectionUnreadable: protection.needsCheck, recoveryPending: protection.needsCheck || store.corruptBackupExists(true) || store.sweepDisabled() || protection.paths.size > 0, recoveryNotice: incident !== null && incident !== await store.noticeDismissed() };
}

export async function cleanupManifest(store: ManifestStore, stories: ManifestRecord[], unknownRecords: unknown[], now: number, sweep = true) {
  const protection = await checkProtection(store);
  // Unreadable protection must preserve loaded Stories as well as every clip.
  if (protection.needsCheck) return stories;
  const clipPaths = store.listClipPaths();
  const protectedPaths = protection.paths;
  const pending = store.readPendingTake();
  if (pending?.importPath) {
    protectedPaths.add(pending.importPath);
    protectedPaths.add(`${pending.importPath}.tmp`);
  }
  const allowed = sweep && canCleanUp({ manifest: 'ok', clipPaths, corruptBackupExists: store.corruptBackupExists(), sweepDisabled: store.sweepDisabled() });
  const cutoff = now - DRAFT_RETENTION_DAYS * 86400000;
  const removed: ManifestRecord[] = [];
  const kept: ManifestRecord[] = [];
  for (const record of [...stories].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))) {
    if (record.id === pending?.draftId) { kept.push(record); continue; }
    let reason;
    if (record.state === 'draft' && !record.recovered && Date.parse(record.createdAt) < cutoff) reason = 'expired';
    else if (record.state === 'draft' && record.media === null) reason = 'empty draft';
    else if (record.media?.kind === 'file' && !store.resolveClipUri(record.media.relativePath)) reason = 'missing file';
    else if (record.state === 'draft' && !record.recovered && kept.some((s) => s.state === 'draft' && !s.recovered &&
      s.readerId === record.readerId && s.bookshelfId === record.bookshelfId)) reason = 'duplicate draft';
    if (reason) {
      removed.push(record);
    } else kept.push(record);
  }
  // Persist before deleting anything, so failed cleanup retains loaded records and files.
  if (removed.length) await persistManifest(store, kept, unknownRecords);
  // Unknown records may belong to a newer schema; retain their referenced files too.
  const referenced = fileReferences([...kept, ...unknownRecords]);
  const deleted = [...new Set([...fileReferences(removed), ...orphanClips(clipPaths, referenced, allowed, protectedPaths)])].filter((path) => !referenced.has(path));
  if (!await store.appendTombstones([...removed.map((record) => record.id), ...deleted])) return kept;
  // Deleting expired-draft clips while recovery flags are set is intentional:
  // they were referenced only by the removed expired record, never protected or unreferenced.
  for (const path of deleted) if (!protectedPaths.has(path)) store.deleteClip(path);
  return kept;
}

export async function restoreFromNewestBackup(store: ManifestStore, current: unknown[], now: number, bookshelfId: string): Promise<RestoreResult> {
  const previousProtection = await checkProtection(store);
  if (previousProtection.needsCheck) {
    const referenced = fileReferences(current);
    return { restored: 0, carried: 0, unresolvedClips: store.listClipPaths().filter((path) => !referenced.has(path)).length, cleared: false };
  }
  // A failed write or empty recovery must leave sweeping disabled across launches.
  await store.disableSweep('restore');
  const merged = [...current];
  const ids = new Set(current.map((record) => recordInfo(record)?.id));
  const tombstones = previousProtection.tombstones;
  const usedNames: string[] = [];
  const backupReaderIds = new Map<string, string>();
  const restoredAt = new Date(now).toISOString();
  let restored = 0, carried = 0, parseFailed = false;
  // Include handled but retained backups so Start fresh can be retried later.
  const backups = (await store.listCorruptBackups(true)).sort((a, b) => b.name.localeCompare(a.name));
  for (const backup of backups) {
    let records: unknown[];
    try {
      const parsed = JSON.parse(backup.json);
      records = (Array.isArray(parsed) ? parsed : parsed?.stories)?.map(sanitizeRecordNote);
      if (!Array.isArray(records)) throw new Error('Invalid backup');
    } catch { parseFailed = true; continue; }
    let used = 0;
    for (const record of records) {
      const info = recordInfo(record);
      // Retain the newest backup's Reader even if its referenced take is missing.
      if (typeof info?.id === 'string' && typeof info.readerId === 'string' && !backupReaderIds.has(info.id)) {
        backupReaderIds.set(info.id, info.readerId);
      }
      if (tombstones.has(info?.id as string) || tombstones.has(info?.media?.relativePath as string)) continue;
      if (typeof info?.id === 'string' && ids.has(info.id)) continue;
      if (typeof info?.id === 'string') ids.add(info.id);
      if (!validManifestRecord(record)) {
        merged.push(record); carried++; used++;
      } else if (record.media?.kind !== 'file' || store.resolveClipUri(record.media.relativePath)) {
        merged.push(record.state === 'draft' ? { ...record, recovered: true, restoredAt } : record); restored++; used++;
      }
    }
    if (used) usedNames.push(backup.name);
  }
  const referenced = fileReferences(merged);
  const mergedIds = new Set(merged.map((record) => recordInfo(record)?.id));
  const clips = store.listClipPaths().sort((a, b) => (store.clipModificationTime?.(b) ?? now) - (store.clipModificationTime?.(a) ?? now));
  for (const path of clips) {
    const id = /^stories\/(local-[a-z0-9-]+)-[a-z0-9]+\.mp4$/.exec(path)?.[1];
    if (!id || tombstones.has(id) || tombstones.has(path) || referenced.has(path) || mergedIds.has(id) || !store.resolveClipUri(path)) continue;
    const timestamp = new Date(store.clipModificationTime?.(path) ?? now).toISOString();
    merged.push({ id, readerId: backupReaderIds.get(id) ?? 'unknown-reader', bookshelfId, state: 'draft', recovered: true, restoredAt, createdAt: timestamp, updatedAt: timestamp, media: { kind: 'file', relativePath: path } });
    mergedIds.add(id); referenced.add(path); restored++;
  }
  if (restored || carried) await persistManifest(store, merged);
  await store.writeProtectedClips([...previousProtection.paths].filter((path) => !referenced.has(path)));
  const unresolved = store.listClipPaths().filter((path) => !referenced.has(path));
  const protection = await checkProtection(store);
  if (restored > 0 && !parseFailed && !protection.needsCheck && unresolved.every((path) => protection.paths.has(path))) {
    await store.clearRecoveryFlags(usedNames, true);
  }
  return { restored, carried, unresolvedClips: unresolved.length, cleared: !store.corruptBackupExists() && !store.sweepDisabled() };
}

export async function startFresh(store: ManifestStore, current: unknown[]) {
  const previousProtection = await checkProtection(store);
  if (previousProtection.needsCheck) return;
  const referenced = fileReferences(current);
  await store.writeProtectedClips([...new Set([...previousProtection.paths, ...store.listClipPaths().filter((path) => !referenced.has(path))])]);
  const names = (await store.listCorruptBackups(true)).map((backup) => backup.name);
  const protection = await checkProtection(store);
  const enableSweep = !protection.needsCheck && store.listClipPaths().every((path) => referenced.has(path) || protection.paths.has(path));
  await store.clearRecoveryFlags(names, enableSweep);
}
