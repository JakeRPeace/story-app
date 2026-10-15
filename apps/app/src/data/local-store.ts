/**
 * Media stays in durable Paths.document/stories, not cache. In Expo Go on iOS,
 * stories/ is included in iCloud device backup: SDK 57 exposes neither Application
 * Support nor NSURLIsExcludedFromBackupKey, and Expo Go cannot add native modules.
 * TODO(A-06): a dev build should add a small native module or config plugin to set
 * NSURLIsExcludedFromBackupKey on stories/.
 */
import { File, Directory, Paths } from 'expo-file-system';
import { capTombstones, checkProtection, fileReferences, pruneTombstones, rebuildTombstones, removeStoryNotesFromBackup, validCameraCacheFileName, validPendingTake, type PendingTake, type ProtectionList } from './local-manifest-core';

const directory = () => new Directory(Paths.document, 'stories');
const clip = (path: string) =>
  /^stories\/[a-z0-9-]+\.mp4(?:\.tmp)?$/.test(path) ? new File(Paths.document, path) : undefined;
const cacheFilename = (uri: string) => {
  const prefix = `${Paths.cache.uri.replace(/\/$/, '')}/Camera/`;
  const normalized = new File(uri).uri;
  const name = normalized.startsWith(prefix) ? normalized.slice(prefix.length) : '';
  return validCameraCacheFileName(name) ? name : undefined;
};
let cameraCacheSwept = false;
let pendingWriteFailed = false;
let failedPendingTake: PendingTake | null = null;
let pendingWriteFailurePersisted = false;
const CAMERA_CACHE_GRACE_MS = 10 * 60 * 1000;
const cameraCheckList = 'camera-cache-needs-check';
const cameraDismissalList = 'camera-cache-dismissed';

function cameraCacheFiles(): File[] {
  const visit = (dir: Directory): File[] => dir.exists ? dir.list().flatMap((entry) => entry instanceof Directory
    ? visit(entry) : cacheFilename(entry.uri) && entry.size > 0 ? [entry] : []) : [];
  return visit(new Directory(Paths.cache, 'Camera'));
}

function cameraModificationTime(file: File): number | null {
  const time = file.lastModified ?? file.modificationTime;
  return time != null && Number.isFinite(time) ? time : null;
}

function listExists(name: string): boolean {
  return ['.json', '.json.tmp'].some((suffix) => new File(directory(), `${name}${suffix}`).exists);
}

function readCameraList(name: string): string[] {
  const names = new Set<string>();
  let readable = false;
  // An interrupted update may contain a newly discovered take only in the temporary list.
  for (const suffix of ['.json', '.json.tmp']) {
    const file = new File(directory(), `${name}${suffix}`);
    if (!file.exists) continue;
    try {
      const values: unknown = JSON.parse(file.textSync());
      if (!Array.isArray(values) || !values.every(validCameraCacheFileName)) continue;
      for (const value of values) names.add(value);
      readable = true;
    } catch { /* Retain the other readable candidate. */ }
  }
  if (!readable && listExists(name)) throw new Error('Camera cache check unreadable');
  return [...names];
}

function quarantinedFiles(name: 'pending-take' | ProtectionList): File[] {
  const dir = directory();
  return dir.exists ? dir.list().filter((entry): entry is File => entry instanceof File &&
    (entry.name.startsWith(`${name}.json.bad-`) || entry.name.startsWith(`${name}.json.tmp.bad-`))) : [];
}

const pendingWriteFailureFlag = () => new File(directory(), 'pending-write-failed');

function pendingWriteHasFailed(): boolean {
  const exists = pendingWriteFailureFlag().exists;
  // Another live store may have completed the save or discard.
  if (pendingWriteFailurePersisted && !exists) {
    pendingWriteFailed = false;
    failedPendingTake = null;
    pendingWriteFailurePersisted = false;
  }
  return pendingWriteFailed || exists;
}

function readFailedPendingTake(): PendingTake | null {
  if (!pendingWriteHasFailed()) return null;
  if (failedPendingTake) return failedPendingTake;
  try {
    const value: unknown = JSON.parse(pendingWriteFailureFlag().textSync());
    return validPendingTake(value) ? value : null;
  } catch { return null; }
}

/** A separate marker keeps each recovery resumable without replacing the active take. */
const recoveryMarker = (take: PendingTake) => new File(directory(), `pending-take.json.bad-recovery-${take.draftId}`);

const protectionExpected = () => ['protected-clips.json', 'protected-clips.json.tmp', 'protected-clips-expected.json']
  .some((name) => new File(directory(), name).exists);
const checkMarker = () => new File(directory(), 'protection-needs-check.json');

function pendingProtectionLists(): ProtectionList[] {
  const marker = checkMarker();
  if (!marker.exists) return [];
  try {
    const names: unknown = JSON.parse(marker.textSync());
    if (Array.isArray(names) && names.length && names.every((name) => name === 'protected-clips' || name === 'tombstones')) return names;
  } catch { /* An unreadable marker requires both lists to be repaired. */ }
  return ['protected-clips', 'tombstones'];
}

function readList(name: string): string[] | null {
  const main = new File(directory(), `${name}.json`), temporary = new File(directory(), `${name}.json.tmp`);
  for (const file of [main, temporary]) {
    let stored: unknown;
    try { stored = JSON.parse(file.textSync()); } catch { continue; }
    if (!Array.isArray(stored) || stored.some((value) => typeof value !== 'string')) continue;
    if (file === main && temporary.exists) temporary.delete();
    return stored;
  }
  return null;
}

async function writeList(name: string, values: string[]) {
  const dir = directory();
  dir.create({ intermediates: true, idempotent: true });
  const json = JSON.stringify([...new Set(values)]);
  const temporary = new File(dir, `${name}.json.tmp`), file = new File(dir, `${name}.json`);
  const message = name === 'protected-clips' ? 'Clip protection verification failed' : name === 'tombstones' ? 'Tombstone verification failed' : 'Camera cache check verification failed';
  temporary.write(json);
  if (temporary.textSync() !== json) throw new Error(message);
  await temporary.move(file, { overwrite: true });
  if (!file.exists || file.textSync() !== json) throw new Error(message);
  const leftover = new File(dir, `${name}.json.tmp`);
  if (leftover.exists) leftover.delete();
}

async function manifestRecordsForTombstones(): Promise<unknown[]> {
  const records: unknown[] = [];
  for (const name of ['manifest.json', 'manifest.json.tmp']) {
    const file = new File(directory(), name);
    if (!file.exists) continue;
    const manifest = JSON.parse(await file.text());
    if (!Array.isArray(manifest?.stories)) throw new Error('Manifest unreadable');
    records.push(...manifest.stories);
  }
  return records;
}

export const localStore = {
  mergeBeforeWrite: false,
  subscribe(_listener: () => void) {},
  cacheFileName: cacheFilename,
  pendingTakeRecoveries(bookshelfId: string): PendingTake[] {
    const checked = new Set(readCameraList(cameraCheckList));
    const quarantined = quarantinedFiles('pending-take');
    const metadata: Partial<PendingTake>[] = [];
    const resumable = new Map<string, PendingTake>();
    const pending = this.readPendingTake();
    if (pending) metadata.push(pending);
    for (const file of quarantined) {
      try {
        const value = JSON.parse(file.textSync());
        if (!value || typeof value !== 'object') continue;
        metadata.push(value);
        if (file.name.startsWith('pending-take.json.bad-recovery-') && validPendingTake(value) && value.importPath) {
          resumable.set(value.cacheFileName, value);
        }
      } catch { /* An unreadable marker protects every camera video, without claiming a Reader. */ }
    }
    const names = new Set([...cameraCacheFiles().map((file) => cacheFilename(file.uri)!)
      .filter((name) => checked.has(name) || quarantined.length > 0 || (this.pendingWriteFailed() && !pending)), ...resumable.keys()]);
    return [...names].map((cacheFileName) => {
      const resumed = resumable.get(cacheFileName);
      if (resumed) return resumed;
      const original = metadata.find((take) => take.cacheFileName === cacheFileName && typeof take.readerId === 'string' && take.readerId.trim());
      const draftId = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      return {
        draftId, cacheFileName, readerId: original?.readerId ?? 'unknown-reader',
        bookshelfId: typeof original?.bookshelfId === 'string' ? original.bookshelfId : bookshelfId,
        durationMs: typeof original?.durationMs === 'number' && Number.isFinite(original.durationMs) && original.durationMs > 0 && original.durationMs <= 1800000 ? original.durationMs : 1,
        createdAt: typeof original?.createdAt === 'string' && Number.isFinite(Date.parse(original.createdAt)) ? original.createdAt : new Date().toISOString(),
        importPath: `stories/${draftId}-recovered.mp4`,
      };
    });
  },
  async recoverCameraTake(take: PendingTake): Promise<string> {
    if (!validPendingTake(take) || !take.importPath) throw new Error('Invalid recovery take');
    directory().create({ intermediates: true, idempotent: true });
    const marker = recoveryMarker(take), json = JSON.stringify(take);
    if (!marker.exists) marker.write(json);
    if (marker.textSync() !== json) throw new Error('Recovery marker verification failed');
    const destination = clip(take.importPath)!, temporary = clip(`${take.importPath}.tmp`)!;
    const source = new File(this.pendingTakeUri(take));
    const size = source.exists ? source.size : destination.exists ? destination.size : temporary.size;
    if (size <= 0) throw new Error('No recording available');
    if (!destination.exists) {
      // Retain the camera original until the manifest has committed this recovered draft.
      if (!temporary.exists || temporary.size !== size) await source.copy(temporary, { overwrite: true });
      if (!temporary.exists || temporary.size !== size) throw new Error('Clip verification failed');
      await temporary.move(destination);
    }
    if (!destination.exists || destination.size !== size) throw new Error('Clip verification failed');
    return take.importPath;
  },
  pendingTakeNeedsCheck(): boolean { return quarantinedFiles('pending-take').length > 0 || listExists(cameraCheckList); },
  async checkCameraCache(): Promise<void> {
    const checked = readCameraList(cameraCheckList);
    const dismissed = new Set(readCameraList(cameraDismissalList));
    const pending = this.readPendingTake();
    const cutoff = Date.now() - CAMERA_CACHE_GRACE_MS;
    const unmarked = cameraCacheFiles().filter((file) => cacheFilename(file.uri) !== pending?.cacheFileName && !dismissed.has(cacheFilename(file.uri)!) &&
      (cameraModificationTime(file) ?? -Infinity) >= cutoff).map((file) => cacheFilename(file.uri)!);
    const names = [...new Set([...checked, ...unmarked])];
    // Keep this incident after its files age past the grace period or the app stops.
    if (names.length > checked.length) await writeList(cameraCheckList, names);
  },
  async clearPendingTakeCheck(recoveredFileNames?: string[]): Promise<void> {
    const checked = readCameraList(cameraCheckList);
    const remaining = recoveredFileNames ? checked.filter((name) => !recoveredFileNames.includes(name) && new File(Paths.cache, 'Camera', name).exists) : [];
    if (!recoveredFileNames) {
      const pending = this.readPendingTake();
      const dismissed = readCameraList(cameraDismissalList).filter((name) => new File(Paths.cache, 'Camera', name).exists);
      const released = cameraCacheFiles().map((file) => cacheFilename(file.uri)!).filter((name) => name !== pending?.cacheFileName);
      // Persist consent before removing any incident marker; a failed write keeps protection.
      await writeList(cameraDismissalList, [...dismissed, ...checked, ...released]);
    }
    if (remaining.length) await writeList(cameraCheckList, remaining);
    else for (const suffix of ['.json.tmp', '.json']) {
      const file = new File(directory(), `${cameraCheckList}${suffix}`);
      if (file.exists) file.delete();
    }
    for (const file of quarantinedFiles('pending-take')) file.delete();
    if (this.pendingTakeNeedsCheck() !== (remaining.length > 0)) throw new Error('Pending check removal failed');
  },
  pendingWriteFailed: pendingWriteHasFailed,
  markPendingWriteFailed(take?: PendingTake): void {
    pendingWriteFailed = true;
    if (take && validPendingTake(take)) failedPendingTake = take;
    directory().create({ intermediates: true, idempotent: true });
    const flag = pendingWriteFailureFlag();
    if (failedPendingTake) flag.write(JSON.stringify(failedPendingTake));
    else if (!flag.exists) flag.write('1');
    if (!flag.exists) throw new Error('Pending write protection failed');
    pendingWriteFailurePersisted = true;
  },
  clearPendingWriteFailed(): void {
    const flag = pendingWriteFailureFlag();
    if (flag.exists) flag.delete();
    if (flag.exists) throw new Error('Pending write protection removal failed');
    pendingWriteFailed = false;
    failedPendingTake = null;
    pendingWriteFailurePersisted = false;
  },
  pendingTakeUri(take: PendingTake): string { return new File(Paths.cache, 'Camera', take.cacheFileName).uri; },
  readPendingTake(): PendingTake | null {
    const failed = readFailedPendingTake();
    if (failed) return failed;
    const main = new File(directory(), 'pending-take.json'), temporary = new File(directory(), 'pending-take.json.tmp');
    for (const file of [main, temporary]) {
      try {
        const take: unknown = JSON.parse(file.textSync());
        if (!validPendingTake(take)) continue;
        if (file === main && temporary.exists) temporary.delete();
        return take;
      } catch { /* Try the other atomic-write candidate. */ }
    }
    if (main.exists || temporary.exists) throw new Error('Pending take unreadable');
    return null;
  },
  async quarantinePendingTake(): Promise<void> {
    // The unreadable marker may be the only reference to an unfinished recording.
    const dir = directory();
    for (const name of ['pending-take.json', 'pending-take.json.tmp']) {
      const file = new File(dir, name);
      if (!file.exists) continue;
      let timestamp = Date.now();
      while (new File(dir, `${name}.bad-${timestamp}`).exists) timestamp++;
      await file.move(new File(dir, `${name}.bad-${timestamp}`));
    }
  },
  pendingTakeFilesExist(take: PendingTake): boolean {
    return this.sourceExists(this.pendingTakeUri(take)) || !!(take.importPath &&
      [take.importPath, `${take.importPath}.tmp`].some((path) => clip(path)?.exists));
  },
  async writePendingTake(take: PendingTake): Promise<void> {
    // Protect the cache even if the app stops halfway through writing its marker.
    if (!validPendingTake(take)) throw new Error('Invalid pending take');
    this.markPendingWriteFailed(take);
    directory().create({ intermediates: true, idempotent: true });
    const json = JSON.stringify(take);
    const temporary = new File(directory(), 'pending-take.json.tmp'), file = new File(directory(), 'pending-take.json');
    temporary.write(json);
    if (temporary.textSync() !== json) throw new Error('Pending take verification failed');
    await temporary.move(file, { overwrite: true });
    if (!file.exists || file.textSync() !== json) throw new Error('Pending take verification failed');
    const leftover = new File(directory(), 'pending-take.json.tmp');
    if (leftover.exists) leftover.delete();
    this.clearPendingWriteFailed();
  },
  clearPendingTake(): void {
    for (const name of ['pending-take.json.tmp', 'pending-take.json']) {
      const file = new File(directory(), name);
      if (file.exists) file.delete();
    }
    this.clearPendingWriteFailed();
  },
  deletePendingTakeFiles(take: PendingTake): void {
    if (this.needsCheck()) return;
    this.deleteSource(this.pendingTakeUri(take));
    if (take.importPath) for (const path of [take.importPath, `${take.importPath}.tmp`]) {
      const file = clip(path);
      if (file?.exists) file.delete();
    }
  },
  sweepCameraCache(): number | undefined {
    if (cameraCacheSwept || this.needsCheck() || this.pendingTakeNeedsCheck() || this.pendingWriteFailed()) return;
    const pending = this.readPendingTake(); // Fail closed if the marker cannot be read.
    cameraCacheSwept = true;
    const cutoff = Date.now() - CAMERA_CACHE_GRACE_MS;
    let count = 0;
    const visit = (dir: Directory) => {
      if (!dir.exists) return;
      for (const entry of dir.list()) {
        try {
          if (entry instanceof Directory) visit(entry);
          else if (/\.(mp4|mov)$/i.test(entry.name) && cacheFilename(entry.uri) !== pending?.cacheFileName) {
            const modifiedAt = entry.lastModified ?? entry.modificationTime;
            if (modifiedAt == null || !Number.isFinite(modifiedAt) || modifiedAt >= cutoff) continue;
            entry.delete();
            count++;
          }
        } catch { /* Try the remaining cache entries. */ }
      }
    };
    // SDK 57 expo-camera writes .mp4 (Android) / .mov (iOS) under cache/Camera.
    try { visit(new Directory(Paths.cache, 'Camera')); } catch { /* Cache may be inaccessible. */ }
    return count;
  },

  async readManifest(): Promise<string | null> {
    const file = new File(directory(), 'manifest.json');
    const temporary = new File(directory(), 'manifest.json.tmp');
    const selected = file.exists ? file : temporary;
    if (!selected.exists) return null;
    const json = await selected.text();
    if (!file.exists) {
      try { JSON.parse(json); } catch { return json; }
      await temporary.move(file);
    }
    return json;
  },

  async quarantineManifest(json: string): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    const original = new File(dir, 'manifest.json');
    const selected = original.exists ? original : new File(dir, 'manifest.json.tmp');
    const size = selected.size;
    const backup = new File(dir, `manifest.corrupt-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
    backup.write(json);
    if (!backup.exists || backup.size !== size) throw new Error('Backup verification failed');
    for (const name of ['manifest.json', 'manifest.json.tmp']) {
      const file = new File(dir, name);
      if (file.exists) file.delete();
    }
  },

  unresolvedBackups(includeResolved = false): File[] {
    const dir = directory();
    const marker = new File(dir, 'backups-resolved.json');
    let resolved: string[] = [];
    try { if (marker.exists) resolved = JSON.parse(marker.textSync()); } catch { /* Keep recovery enabled. */ }
    return dir.exists ? dir.list().filter((entry): entry is File =>
      entry instanceof File && /^manifest\.corrupt-.*\.json$/.test(entry.name) && !entry.name.endsWith('.note-erasure.json') && (includeResolved || !resolved.includes(entry.name)))
      .sort((a, b) => b.name.localeCompare(a.name)) : [];
  },

  async listCorruptBackups(includeResolved = false): Promise<{ name: string; json: string }[]> {
    return Promise.all(this.unresolvedBackups(includeResolved).map(async (file) => {
      try { return { name: file.name, json: await file.text() }; }
      catch { return { name: file.name, json: '' }; }
    }));
  },

  async clearRecoveryFlags(names: string[], enableSweep: boolean): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    const unresolved = new Set(this.unresolvedBackups().map((file) => file.name));
    const resolved = this.unresolvedBackups(true).filter((file) => !unresolved.has(file.name)).map((file) => file.name);
    new File(directory(), 'backups-resolved.json').write(JSON.stringify([...new Set([...resolved, ...names])]));
    const marker = new File(directory(), 'sweep-disabled.json');
    if (enableSweep && !this.needsCheck() && !this.corruptBackupExists() && marker.exists) marker.delete();
  },

  needsCheck(): boolean {
    return checkMarker().exists;
  },

  async quarantineProtection(names: ProtectionList[]): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    // Persist the block before moving anything, so a relaunch cannot enable deletion.
    const marker = checkMarker();
    const json = JSON.stringify([...new Set([...pendingProtectionLists(), ...names])]);
    marker.write(json);
    if (marker.textSync() !== json) throw new Error('Protection check verification failed');
    for (const name of names) for (const suffix of ['.json', '.json.tmp']) {
      const file = new File(dir, `${name}${suffix}`);
      if (!file.exists) continue;
      let timestamp = Date.now();
      while (new File(dir, `${file.name}.bad-${timestamp}`).exists) timestamp++;
      const backup = new File(dir, `${file.name}.bad-${timestamp}`);
      const original = new File(file.uri);
      await file.move(backup);
      if (!backup.exists || original.exists) throw new Error('Protection quarantine failed');
    }
  },

  async repairProtection(current: unknown[]): Promise<void> {
    const referenced = fileReferences(current);
    const pending = pendingProtectionLists();
    // Retain the current skip list too, so a failed repair can be retried.
    await this.quarantineProtection([...new Set<ProtectionList>([...pending, 'tombstones'])]);
    await this.writeProtectedClips(this.listClipPaths().filter((path) => !referenced.has(path)));
    const quarantined = quarantinedFiles('tombstones').map((file) => {
      try { return { json: file.textSync() }; } catch { return { json: '' }; }
    });
    await this.writeTombstones(rebuildTombstones(current, this.tombstones(), quarantined, await this.listCorruptBackups(true)), false, current);
    this.tombstones();
    const protectedPaths = new Set(this.protectedClipPaths());
    if (this.listClipPaths().some((path) => !referenced.has(path) && !protectedPaths.has(path))) throw new Error('Clip protection verification failed');
    for (const name of ['tombstones', 'protected-clips'] as const) for (const file of quarantinedFiles(name)) file.delete();
    const marker = checkMarker();
    if (marker.exists) marker.delete();
  },

  protectedClipPaths(): string[] {
    const paths = readList('protected-clips');
    if (paths === null && protectionExpected()) throw new Error('Clip protection unreadable');
    return paths ?? [];
  },

  protectionMissing(): boolean {
    const missing = readList('protected-clips') === null &&
      (protectionExpected() || this.corruptBackupExists(true));
    if (__DEV__ && missing) console.info('[local-stories] protection missing');
    return missing;
  },

  async writeProtectedClips(paths: string[]): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    new File(directory(), 'protected-clips-expected.json').write('1');
    await writeList('protected-clips', paths.filter((path) => clip(path)?.exists));
  },

  tombstones(): string[] {
    const values = readList('tombstones');
    if (!values && ['tombstones.json', 'tombstones.json.tmp'].some((name) => new File(directory(), name).exists)) throw new Error('Invalid tombstones');
    return values ?? [];
  },

  async writeTombstones(values: string[], prune = false, current: unknown[] = []): Promise<void> {
    const records = [...current, ...await manifestRecordsForTombstones()];
    const pending = this.readPendingTake();
    const paths = this.listClipPaths();
    const entries = prune ? pruneTombstones(values, paths, await this.listCorruptBackups(true), records, pending) : values;
    await writeList('tombstones', capTombstones(entries, paths, records, pending));
  },

  async appendTombstones(values: string[]): Promise<boolean> {
    const protection = await checkProtection(this);
    if (protection.needsCheck) return false;
    if (values.length) {
      await this.writeTombstones([...protection.tombstones, ...values], true);
    }
    return true;
  },

  olderRecordingsBytes(referenced: Set<string>): number {
    const paths = new Set([...this.protectedClipPaths(), ...this.listClipPaths().filter((path) => !referenced.has(path))]);
    return [...paths].reduce((total, path) => total + (clip(path)?.size ?? 0), 0);
  },

  corruptBackupExists(includeResolved = false): boolean {
    return this.unresolvedBackups(includeResolved).length > 0;
  },

  sweepDisabled(): boolean {
    return this.needsCheck() || this.pendingTakeNeedsCheck() || this.protectionMissing() || new File(directory(), 'sweep-disabled.json').exists;
  },

  async disableSweep(fingerprint: string): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    new File(directory(), 'sweep-disabled.json').write(fingerprint);
  },

  async recoveryIncident(): Promise<string | null> {
    const dir = directory();
    const backup = this.unresolvedBackups()[0];
    if (backup) return backup.name;
    const marker = new File(dir, 'sweep-disabled.json');
    return marker.exists ? marker.text() : this.protectionMissing() ? 'protection missing' : null;
  },

  async noticeDismissed(): Promise<string | null> {
    const marker = new File(directory(), 'notice-dismissed.json');
    return marker.exists ? marker.text() : null;
  },

  async dismissRecoveryNotice(incident: string): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    new File(directory(), 'notice-dismissed.json').write(incident);
  },

  async manifestReferences(path: string): Promise<boolean> {
    for (const name of ['manifest.json', 'manifest.json.tmp']) {
      const file = new File(directory(), name);
      if (file.exists) {
        const manifest = JSON.parse(await file.text());
        if (Array.isArray(manifest?.stories) && manifest.stories.some((record: { media?: { relativePath?: string } } | null) => record?.media?.relativePath === path)) return true;
      }
    }
    return false;
  },

  async writeManifest(json: string): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    const temporary = new File(dir, 'manifest.json.tmp');
    temporary.write(json);
    // Leave the temporary manifest available for recovery if promotion fails.
    await temporary.move(new File(dir, 'manifest.json'), { overwrite: true });
    const leftover = new File(dir, 'manifest.json.tmp');
    if (leftover.exists) leftover.delete();
  },

  cleanupNoteErasureFiles(): void {
    const dir = directory();
    if (!dir.exists) return;
    for (const entry of dir.list()) {
      if (entry instanceof File && entry.name.endsWith('.note-erasure.json')) {
        try { entry.delete(); } catch { /* Retry cleanup on the next load. */ }
      }
    }
  },

  async removeStoryNotes(ids: string[]): Promise<string[]> {
    const pending = new Set<string>();
    for (const backup of this.unresolvedBackups(true)) {
      let affected = ids;
      try {
        if (!backup.exists) continue;
        const json = await backup.text();
        const result = removeStoryNotesFromBackup(json, ids);
        for (const id of result.pendingIds) pending.add(id);
        if (result.json === json) continue;
        // Only matching ids need a retry if this backup's write fails.
        affected = result.scrubbedIds;
        const temporary = new File(directory(), backup.name.replace(/\.json$/, '.note-erasure.json'));
        temporary.write(result.json);
        if (await temporary.text() !== result.json) throw new Error('Story note erasure failed');
        await temporary.copy(backup, { overwrite: true });
        if (await backup.text() !== result.json) throw new Error('Story note erasure failed');
        temporary.delete();
      } catch {
        for (const id of affected) pending.add(id);
      }
    }
    return [...pending];
  },

  async moveClipIn(sourceUri: string, storyId: string): Promise<string> {
    const key = cacheFilename(sourceUri);
    const pending = this.readPendingTake();
    if (!key || !pending || pending.draftId !== storyId || pending.cacheFileName !== key) throw new Error('Pending take unavailable');
    const takeId = Date.now().toString(36) + Math.random().toString(36).slice(2);
    const relativePath = pending.importPath ?? `stories/${storyId}-${takeId}.mp4`;
    if (!relativePath.startsWith(`stories/${storyId}-`)) throw new Error('Pending take belongs to another draft');
    const destination = clip(relativePath);
    const temporary = clip(`${relativePath}.tmp`);
    if (!destination || !temporary) throw new Error('Invalid Story id');
    directory().create({ intermediates: true, idempotent: true });
    if (destination.exists && destination.size > 0) return relativePath;
    await this.writePendingTake({ ...pending, importPath: relativePath });
    // SDK 57 File.move supports same-volume cache -> document renames: budget 1x.
    const source = new File(sourceUri);
    const size = temporary.exists ? temporary.size : source.size;
    if (!temporary.exists) await source.move(temporary);
    if (!temporary.exists || size <= 0 || temporary.size !== size) throw new Error('Clip verification failed');
    await temporary.move(destination);
    if (!destination.exists || destination.size !== size) throw new Error('Clip verification failed');
    return relativePath;
  },

  sourceExists(sourceUri: string): boolean { return new File(sourceUri).exists; },

  deleteSource(sourceUri: string): void {
    if (this.needsCheck()) return;
    const source = new File(sourceUri);
    if (source.exists) source.delete();
  },

  listClipPaths(): string[] {
    const dir = directory();
    return dir.exists ? dir.list().filter((entry) => entry instanceof File && /\.mp4(?:\.tmp)?$/.test(entry.name))
      .map((entry) => `stories/${entry.name}`) : [];
  },

  resolveClipUri(relativePath: string): string | undefined {
    const file = clip(relativePath);
    return file?.exists && file.size > 0 ? file.uri : undefined;
  },

  clipModificationTime(relativePath: string): number | null | undefined {
    return clip(relativePath)?.modificationTime;
  },

  deleteClip(relativePath: string): void {
    if (this.needsCheck()) return;
    try {
      this.tombstones();
      if (this.protectedClipPaths().includes(relativePath)) return;
    } catch { return; }
    const file = clip(relativePath);
    if (file?.exists) file.delete();
  },
};
