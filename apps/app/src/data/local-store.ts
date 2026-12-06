import { File, Directory, Paths, FileMode } from 'expo-file-system';
import { backupCovers, backupWithoutStoryContent, capTombstones, checkProtection, fileReferences, inspectPendingStoryRemovals, pruneTombstones, rebuildTombstones, validateBackupJson, validateManifestJson, validateStoryRemovalMarkersJson, validateStringListJson, validCameraCacheFileName, validManifestRecord, validPendingTake, type PendingTake, type ProtectionList, type StoryRemoval, type StoryRemovalMarker } from './local-manifest-core';

import { hashMediaAsync, validSha256 } from './media-sha256';
import { applyStoryBackupExclusion, applyStoryRemovalBackupExclusion, storyBackupExclusionStatus } from './story-backup-exclusion';

const directory = () => new Directory(Paths.document, 'stories');
const clip = (path: string) =>
  /^stories\/[a-z0-9-]+\.mp4(?:\.tmp)?$/.test(path) ? new File(Paths.document, path) : undefined;
/** Checksums are immutable per unique segment path. Verified stages survive
 * interruption; malformed committed checksums fail closed without rebaselining. */
const expectedChecksums = new Map<string, Set<string>>();
// Trust is scoped to a file's observed URL, size and modification time. Async
// load/import paths hash bytes; synchronous render-time lookup checks this fingerprint.
const verifiedMedia = new Map<string, { uri: string; size: number; modifiedAt: number | null; digest: string }>();
function expectChecksums(records: unknown[]): void {
  for (const item of records) {
    const checksums = (item as { mediaChecksums?: unknown } | null)?.mediaChecksums;
    if (checksums === undefined) continue;
    if (!checksums || typeof checksums !== 'object' || Array.isArray(checksums)) {
      for (const path of fileReferences([item])) expectedChecksums.set(path, new Set(['invalid']));
      continue;
    }
    for (const [path, digest] of Object.entries(checksums)) {
      const values = expectedChecksums.get(path) ?? new Set<string>();
      values.add(validSha256(digest) ? digest : 'invalid'); expectedChecksums.set(path, values);
    }
  }
}
const checksumFile = (file: File) => new File(`${file.uri}.sha256`);
const failureFile = (file: File) => new File(`${file.uri}.integrity-failed`);
function fingerprint(file: File) {
  return { uri: file.uri, size: file.size, modifiedAt: file.modificationTime ?? file.lastModified ?? null };
}
function verifyMedia(path: string): string | undefined {
  const file = clip(path);
  if (!file?.exists) return;
  try {
    const current = fingerprint(file), cached = verifiedMedia.get(path);
    const checksum = checksumFile(file), staged = new File(`${checksum.uri}.tmp`);
    if (cached && cached.uri === current.uri && cached.size === current.size && cached.modifiedAt === current.modifiedAt &&
      checksum.exists && checksum.textSync() === cached.digest && (!staged.exists || staged.textSync() === cached.digest) && !failureFile(file).exists) return cached.digest;
    integrityFailures.add(path);
    if (!failureFile(file).exists) failureFile(file).writeSync('integrity-check-required');
    return;
  } catch { integrityFailures.add(path); return; }
}
async function verifyMediaAsync(path: string, force = false): Promise<string | undefined> {
  const file = clip(path);
  if (!file?.exists) return;
  try {
    const before = fingerprint(file), cached = verifiedMedia.get(path);
    if (!force && cached && cached.uri === before.uri && cached.size === before.size && cached.modifiedAt === before.modifiedAt && !failureFile(file).exists) return cached.digest;
    if (before.size <= 0) throw new Error('Empty media');
    const actual = await hashMediaAsync(() => file.open(FileMode.ReadOnly), before.size);
    const after = fingerprint(file);
    if (after.uri !== before.uri || after.size !== before.size || after.modifiedAt !== before.modifiedAt) throw new Error('Media changed during verification');
    const expected = expectedChecksums.get(path.replace(/\.mp4\.tmp$/, '.mp4'));
    if (expected && [...expected].some(value => value !== actual)) throw new Error('Media checksum mismatch');
    const candidates = [checksumFile(file)];
    if (path.endsWith('.mp4.tmp')) candidates.push(new File(`${file.uri.slice(0, -4)}.sha256`));
    for (const candidate of candidates) {
      if (candidate.exists && candidate.textSync() !== actual) throw new Error('Media checksum mismatch');
      const staged = new File(`${candidate.uri}.tmp`);
      if (staged.exists) {
        const stagedDigest = staged.textSync();
        // A crash can leave a truncated checksum stage. Only a complete SHA-256
        // value is an established baseline. Remove an incomplete stage after
        // hashing the media; retain complete mismatches as integrity failures.
        if (validSha256(stagedDigest)) {
          if (stagedDigest !== actual) throw new Error('Staged media checksum mismatch');
        } else staged.delete();
      }
    }
    verifiedMedia.set(path, { ...after, digest: actual });
    if (failureFile(file).exists) failureFile(file).delete();
    integrityFailures.delete(path);
    return actual;
  } catch {
    try { if (!failureFile(file).exists) failureFile(file).writeSync('integrity-check-required'); } catch { /* Keep media even when full. */ }
    verifiedMedia.delete(path);
    integrityFailures.add(path);
    return;
  }
}
const integrityFailures = new Set<string>();
async function sealChecksum(path: string, force = false): Promise<string | undefined> {
  const file = clip(path);
  if (!file?.exists) return;
  const digest = await verifyMediaAsync(path, force);
  if (!digest) return;
  const checksum = checksumFile(file);
  if (!checksum.exists) {
    const staged = new File(`${checksum.uri}.tmp`);
    // A complete earlier baseline must agree before promotion/retry.
    if (staged.exists) {
      const value = staged.textSync();
      if (validSha256(value) && value !== digest) {
        integrityFailures.add(path);
        if (!failureFile(file).exists) failureFile(file).writeSync('integrity-check-required');
        return;
      }
    }
    await writeVerified(checksum, digest, (stored) => {
      if (!validSha256(stored)) throw new Error('Invalid media checksum');
    }, 'Checksum persistence failed');
  }
  const values = expectedChecksums.get(path.replace(/\.mp4\.tmp$/, '.mp4')) ?? new Set<string>();
  values.add(digest);
  expectedChecksums.set(path.replace(/\.mp4\.tmp$/, '.mp4'), values);
  const current = fingerprint(file);
  verifiedMedia.set(path, { ...current, digest });
  return digest;
}
async function checksummedManifest(json: string): Promise<string> {
  const manifest = JSON.parse(json);
  expectChecksums(manifest.stories ?? []);
  for (const record of manifest.stories ?? []) {
    if (!validManifestRecord(record)) continue;
    const checksums = { ...record.mediaChecksums };
    for (const path of fileReferences([record])) {
      const digest = await sealChecksum(path);
      if (digest) checksums[path] = digest;
    }
    if (Object.keys(checksums).length) record.mediaChecksums = checksums;
  }
  return JSON.stringify(manifest);
}
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const backupFile = () => new File(directory(), `manifest.corrupt-${unique()}.json`);
const backupMigrationCheckFile = () => new File(directory(), 'backup-migration-needs-check.json');
const parseFailedMarker = () => JSON.stringify({ quarantined: true, reason: 'parse-failed', at: new Date().toISOString() });
const parseFailedBackupFile = (source: File, requested: File) => {
  if (/^manifest\.corrupt-.*\.json\.bad-[^.]+$/.test(requested.name)) return requested;
  const sourceBase = source.name.replace(/\.tmp$/, '');
  const base = /^manifest\.corrupt-.*\.json$/.test(sourceBase) ? sourceBase : backupFile().name;
  return new File(directory(), `${base}.bad-${unique()}`);
};
let manifestNeedsCheck = false;
let backupMigrationNeedsCheck = false;
const unreadableLists = new Set<string>();
const validatePendingJson = (json: string) => {
  if (!validPendingTake(JSON.parse(json))) throw new Error('Invalid pending take');
};

function verifyFile(file: File, json: string, validate: (json: string) => void, message: string): void {
  const stored = file.textSync();
  if (stored !== json) throw new Error(message);
  validate(stored);
}

/** SDK 58 File.write is async; writeSync keeps the verified stage readable across
 * iOS unlink-before-rename. Promotion is a same-directory rename, never an overwrite copy.
 */
async function writeVerified(file: File, json: string, validate: (json: string) => void, message: string, temporary = new File(`${file.uri}.tmp`)) {
  validate(json);
  directory().create({ intermediates: true, idempotent: true });
  let retained: File | undefined;
  if (temporary.exists) {
    // An interrupted stage can be the sole copy of a Story. Retain it,
    // including malformed bytes, instead of truncating it on retry.
    let readable = false, covered = false;
    try {
      const staged = temporary.textSync();
      validateBackupJson(staged);
      readable = true;
      if (file.name.startsWith('manifest.') && file.exists) {
        const current = file.textSync();
        validateBackupJson(current);
        covered = backupCovers(current, staged, file.name === 'manifest.json');
      }
    } catch { /* Quarantine incomplete stages outside backup discovery. */ }
    const aside = file.name.startsWith('manifest.') && readable ? backupFile() : new File(`${temporary.uri}.bad-${unique()}`);
    const uri = temporary.uri;
    if (covered) temporary.delete(); // The surviving main was just read and validated.
    else if (file.name.startsWith('manifest.')) await archiveManifest(temporary, aside);
    else await temporary.move(aside);
    temporary = new File(uri);
    if (!file.name.startsWith('manifest.') && file.name !== 'pending-take.json') retained = aside;
  }
  temporary.writeSync(json);
  if (file.name === 'story-removals.json') applyStoryRemovalBackupExclusion();
  await replaceWithVerified(temporary, file, json, validate, message);
  if (retained?.exists) retained.delete();
}

async function replaceWithVerified(temporary: File, file: File, json: string, validate: (json: string) => void, message: string) {
  const destination = new File(file.uri);
  verifyFile(temporary, json, validate, message);
  const temporaryUri = temporary.uri;
  await temporary.move(destination, { overwrite: true });
  verifyFile(destination, json, validate, message);
  const leftover = new File(temporaryUri);
  if (leftover.exists) leftover.delete();
}

/** Recovery backups are verified before retiring the source and strip Story titles and notes. */
async function archiveManifest(file: File, backup = backupFile()): Promise<void> {
  let json: string;
  try { json = await file.text(); }
  catch {
    // A failed read must never be replaced with a marker. Rename the original
    // bytes to a recovery name so startup can keep moving without losing them.
    await file.move(parseFailedBackupFile(file, backup));
    return;
  }
  try { JSON.parse(json); }
  catch {
    const marker = parseFailedMarker();
    await writeVerified(parseFailedBackupFile(file, backup), marker, (stored) => { JSON.parse(stored); }, 'Backup marker verification failed');
    file.delete();
    return;
  }
  try { json = backupWithoutStoryContent(json); }
  catch {
    const marker = parseFailedMarker();
    await writeVerified(parseFailedBackupFile(file, backup), marker, (stored) => { JSON.parse(stored); }, 'Backup marker verification failed');
    file.delete();
    return;
  }
  await writeVerified(backup, json, (stored) => {
    try { JSON.parse(json); } catch { return; }
    JSON.parse(stored);
  }, 'Backup verification failed');
  file.delete();
}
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
  if (!listExists('protection-needs-check')) return [];
  try {
    const names = readList('protection-needs-check');
    if (Array.isArray(names) && names.length && names.every((name) => name === 'protected-clips' || name === 'tombstones' || name === 'story-removals')) return names;
  } catch { /* An unreadable marker requires both lists to be repaired. */ }
  return ['protected-clips', 'tombstones', 'story-removals'];
}

function readList(name: string): string[] | null {
  const main = new File(directory(), `${name}.json`), temporary = new File(directory(), `${name}.json.tmp`);
  const values = new Set<string>();
  let readable = false;
  unreadableLists.delete(name);
  const quarantined = name === 'tombstones' || name === 'protected-clips' ? quarantinedFiles(name) : [];
  for (const file of [main, temporary, ...quarantined]) {
    if (!file.exists) continue;
    let stored: unknown;
    try { stored = JSON.parse(file.textSync()); } catch { unreadableLists.add(name); continue; }
    if (!Array.isArray(stored) || stored.some((value) => typeof value !== 'string')) { unreadableLists.add(name); continue; }
    readable = true;
    for (const value of stored) values.add(value);
  }
  return readable ? [...values] : null;
}

function removalMarkerCandidates() {
  const candidates = [new File(directory(), 'story-removals.json'), new File(directory(), 'story-removals.json.tmp'),
    ...quarantinedFiles('story-removals')];
  const markers: StoryRemovalMarker[] = [];
  let invalid = false, invalidMain = false, invalidTemporary = false;
  for (const file of candidates) {
    if (!file.exists) continue;
    try {
      const values: unknown = JSON.parse(file.textSync());
      validateStoryRemovalMarkersJson(JSON.stringify(values));
      markers.push(...values as StoryRemovalMarker[]);
    } catch {
      if (file.name.includes('.tmp')) invalidTemporary = true;
      else { invalid = true; invalidMain = true; }
    }
  }
  return { markers, invalid, invalidMain, invalidTemporary };
}

async function writeList(name: string, values: string[]) {
  const dir = directory();
  dir.create({ intermediates: true, idempotent: true });
  const json = JSON.stringify([...new Set(values)]);
  const temporary = new File(dir, `${name}.json.tmp`), file = new File(dir, `${name}.json`);
  const message = name === 'protected-clips' ? 'Clip protection verification failed' : name === 'tombstones' ? 'Tombstone verification failed' : 'Camera cache check verification failed';
  await writeVerified(file, json, validateStringListJson, message, temporary);
}

async function manifestRecordsForTombstones(): Promise<unknown[]> {
  const records: unknown[] = [];
  for (const name of ['manifest.json', 'manifest.json.tmp']) {
    const file = new File(directory(), name);
    if (!file.exists) continue;
    try {
      const json = await file.text();
      validateManifestJson(json);
      records.push(...JSON.parse(json).stories);
    } catch { throw new Error('Manifest unreadable'); }
  }
  // Batch recovery markers still own deletion history after a recovered draft
  // is discarded, until the batch is retried or explicitly dismissed.
  for (const file of quarantinedFiles('pending-take')) try {
    const take: unknown = JSON.parse(file.textSync());
    if (validPendingTake(take)) records.push({ id: take.draftId, media: take.importPath ? { relativePath: take.importPath } : null });
  } catch { /* Unreadable markers already keep cache recovery blocked. */ }
  return records;
}

export const localStore = {
  expectChecksums,
  backupExclusionStatus: storyBackupExclusionStatus,
  integrityFailedPaths(): string[] {
    const dir = directory();
    if (dir.exists) for (const entry of dir.list()) {
      if (entry instanceof File && /\.mp4(?:\.tmp)?\.integrity-failed$/.test(entry.name)) integrityFailures.add(`stories/${entry.name.replace(/\.integrity-failed$/, '')}`);
    }
    return [...integrityFailures].filter((path) => {
      try { return clip(path)?.exists; } catch { return true; }
    });
  },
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
    if (!marker.exists) await writeVerified(marker, json, validatePendingJson, 'Recovery marker verification failed');
    verifyFile(marker, json, validatePendingJson, 'Recovery marker verification failed');
    const destination = clip(take.importPath)!, temporary = clip(`${take.importPath}.tmp`)!;
    const source = new File(this.pendingTakeUri(take));
    const size = source.exists ? source.size : destination.exists ? destination.size : temporary.size;
    if (size <= 0) throw new Error('No recording available');
    if (!destination.exists) {
      // Retain the camera original until the manifest has committed this recovered draft.
      if (temporary.exists && temporary.size !== size) await temporary.move(new File(`${temporary.uri}.bad-${unique()}`));
      const stage = clip(`${take.importPath}.tmp`)!;
      if (!stage.exists) await source.copy(stage);
      if (!stage.exists || stage.size !== size) throw new Error('Clip verification failed');
      await stage.move(destination);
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
    if (!flag.exists) {
      const json = failedPendingTake ? JSON.stringify(failedPendingTake) : '1';
      flag.writeSync(json);
      verifyFile(flag, json, failedPendingTake ? validatePendingJson : JSON.parse, 'Pending write protection failed');
    }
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
        return take;
      } catch { /* Try the other atomic-write candidate. */ }
    }
    if (main.exists || temporary.exists) throw new Error('Pending take unreadable');
    return null;
  },
  pendingTakeMarkerExists(): boolean {
    for (const file of [new File(directory(), 'pending-take.json'), new File(directory(), 'pending-take.json.tmp')]) {
      try {
        if (validPendingTake(JSON.parse(file.textSync()))) return true;
      } catch { /* Only a verified marker makes automatic recovery safe. */ }
    }
    return false;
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
    await writeVerified(new File(directory(), 'pending-take.json'), JSON.stringify(take), validatePendingJson, 'Pending take verification failed');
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
  deletePendingTakeTemporary(take: PendingTake): void {
    if (!validPendingTake(take) || !take.importPath || this.needsCheck()) return;
    const temporary = clip(`${take.importPath}.tmp`);
    if (temporary?.exists) temporary.delete();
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
    applyStoryBackupExclusion();
    const file = new File(directory(), 'manifest.json');
    const temporary = new File(directory(), 'manifest.json.tmp');
    let invalid: string | undefined;
    let unreadable = false;
    for (const candidate of [file, temporary]) {
      if (!candidate.exists) continue;
      let json: string;
      try { json = await candidate.text(); } catch { unreadable = true; continue; }
      try { validateManifestJson(json); } catch { invalid ??= json; continue; }
      if (candidate === file && temporary.exists) {
        let staged: string | undefined;
        let unreadableStage = false;
        try { staged = await temporary.text(); } catch { unreadableStage = true; }
        if (staged !== undefined) try { validateManifestJson(staged); } catch { staged = undefined; }
        try {
          if (staged !== undefined && backupCovers(json, staged, true)) {
            verifyFile(file, json, validateManifestJson, 'Manifest verification failed');
            temporary.delete();
          } else await archiveManifest(temporary, staged === undefined && !unreadableStage ? new File(`${temporary.uri}.bad-${unique()}`) : backupFile());
        } catch {
          manifestNeedsCheck = true;
          return json; // A blocked quarantine must not hide readable Stories.
        }
      }
      if (candidate === temporary) {
        // Preserve an unreadable main under a recovery name, without needing
        // to read it, and never remove the valid stage on a failed promotion.
        if (file.exists) await archiveManifest(file);
        const destination = new File(directory(), 'manifest.json');
        verifyFile(temporary, json, validateManifestJson, 'Manifest verification failed');
        await temporary.move(destination);
        verifyFile(destination, json, validateManifestJson, 'Manifest verification failed');
      }
      manifestNeedsCheck = inspectPendingStoryRemovals(json).unreadableCount > 0;
      const records = JSON.parse(json).stories;
      expectChecksums(records);
      for (const path of fileReferences(records)) {
        const media = clip(path);
        if (media?.exists) {
          try { if (!await sealChecksum(path, true)) manifestNeedsCheck = true; }
          catch { manifestNeedsCheck = true; } // Verification yields; readable old Stories stay available.
        }
      }
      return json;
    }
    manifestNeedsCheck = unreadable;
    if (invalid !== undefined) return invalid;
    if (unreadable) throw new Error('Manifest unreadable');
    return null;
  },

  async quarantineManifest(json: string): Promise<void> {
    manifestNeedsCheck = true;
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    // Each candidate can contain different Stories. Quarantine them separately.
    for (const name of ['manifest.json', 'manifest.json.tmp']) {
      const file = new File(dir, name);
      if (!file.exists) continue;
      await archiveManifest(file);
    }
    void json;
  },

  unresolvedBackups(includeResolved = false): File[] {
    const dir = directory();
    const marker = new File(dir, 'backups-resolved.json');
    let resolved: string[] = [];
    try { const values: unknown = JSON.parse(marker.textSync()); if (Array.isArray(values)) resolved = values.filter((value): value is string => typeof value === 'string'); } catch { /* Keep recovery enabled. */ }
    return dir.exists ? dir.list().filter((entry): entry is File =>
      entry instanceof File && /^manifest\.corrupt-.*\.json(?:\.bad-[^.]+)?(?:\.tmp)*$/.test(entry.name) && (includeResolved || !resolved.includes(entry.name)))
      .sort((a, b) => b.name.localeCompare(a.name)) : [];
  },

  async migrateBackups(repair = false): Promise<void> {
    const checkFile = backupMigrationCheckFile();
    const alreadyPending = backupMigrationNeedsCheck || checkFile.exists;
    let migrationFailed = false;
    for (const backup of this.unresolvedBackups(true)) {
      const main = backup.name.endsWith('.tmp') ? new File(backup.uri.slice(0, -4)) : backup;
      // The main writer reconciles its stage, preserving divergent Stories.
      if (main !== backup && main.exists) continue;
      if (backup.name.includes('.bad-')) continue;
      let json: string;
      try { json = await backup.text(); }
      catch {
        try {
          await this.disableSweep('unreadable-backup');
          await archiveManifest(backup, new File(`${backup.uri}.bad-${unique()}`));
        } catch { migrationFailed = true; }
        continue;
      }
      let next: string;
      try { next = backupWithoutStoryContent(json); }
      catch {
        try {
          await this.disableSweep('unreadable-backup');
          await archiveManifest(backup, new File(`${backup.uri}.bad-${unique()}`));
        } catch { migrationFailed = true; }
        continue;
      }
      try {
        if (next !== json || new File(`${backup.uri}.tmp`).exists) {
          await writeVerified(backup, next, validateBackupJson, 'Backup verification failed');
        }
        if (main !== backup) await replaceWithVerified(backup, main, next, validateBackupJson, 'Backup verification failed');
      } catch { migrationFailed = true; /* Keep the original or verified stage for Repair. */ }
    }
    backupMigrationNeedsCheck = migrationFailed || (alreadyPending && !repair);
    if (migrationFailed) {
      try { await writeVerified(checkFile, '1', (stored) => { if (stored !== '1') throw new Error('Invalid backup migration marker'); }, 'Backup migration marker verification failed'); }
      catch { /* The in-memory check remains active for this launch. */ }
    } else if (repair) backupMigrationNeedsCheck = false;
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
    await writeList('backups-resolved', [...resolved, ...names]);
    if (enableSweep && !this.needsCheck() && !this.corruptBackupExists()) for (const name of ['sweep-disabled.json.tmp', 'sweep-disabled.json']) {
      const marker = new File(directory(), name);
      if (marker.exists) marker.delete();
    }
  },

  needsCheck(): boolean {
    return manifestNeedsCheck || backupMigrationNeedsCheck || backupMigrationCheckFile().exists || listExists('protection-needs-check') ||
      unreadableLists.has('protected-clips') || unreadableLists.has('tombstones') || unreadableLists.has('story-removals');
  },

  unreadableProtectionLists(): ProtectionList[] {
    return [...unreadableLists].filter((name): name is ProtectionList => name === 'protected-clips' || name === 'tombstones' || name === 'story-removals');
  },

  async quarantineProtection(names: ProtectionList[]): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    // Persist the block before moving anything, so a relaunch cannot enable deletion.
    const marker = checkMarker();
    const json = JSON.stringify([...new Set([...pendingProtectionLists(), ...names])]);
    await writeVerified(marker, json, validateStringListJson, 'Protection check verification failed');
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
    await this.migrateBackups(true);
    const referenced = fileReferences(current);
    const markerHealth = removalMarkerCandidates();
    const pending = [...pendingProtectionLists(), ...[...unreadableLists].filter((name): name is ProtectionList => name === 'tombstones' || name === 'protected-clips' || name === 'story-removals')];
    // Retain the current skip list too, so a failed repair can be retried.
    await this.quarantineProtection([...new Set<ProtectionList>([...pending, 'tombstones', 'story-removals'])]);
    await this.writeProtectedClips(this.listClipPaths().filter((path) => !referenced.has(path)));
    const quarantined = quarantinedFiles('tombstones').map((file) => {
      try { return { json: file.textSync() }; } catch { return { json: '' }; }
    });
    const backups = await this.listCorruptBackups(true);
    const rebuiltTombstones = rebuildTombstones(current, this.tombstones(), quarantined, backups);
    await this.writeTombstones(rebuiltTombstones, false, current);
    const rebuiltMarkers = new Map<string, StoryRemovalMarker>();
    const currentMarkers = current.flatMap(record => {
      const item = record as { id?: unknown; removedAt?: unknown } | null;
      if (typeof item?.id !== 'string') return [];
      if (typeof item.removedAt === 'string') return [{ id: item.id, removedAt: item.removedAt }];
      return markerHealth.invalidMain ? [{ id: item.id, removedAt: new Date().toISOString() }] : [];
    });
    for (const marker of [...markerHealth.markers, ...currentMarkers]) {
      const prior = rebuiltMarkers.get(marker.id);
      if (!prior || Date.parse(marker.removedAt) > Date.parse(prior.removedAt)) rebuiltMarkers.set(marker.id, marker);
    }
    await this.writeRemovalMarkers([...rebuiltMarkers.values()]);
    this.tombstones();
    const protectedPaths = new Set(this.protectedClipPaths());
    if (this.listClipPaths().some((path) => !referenced.has(path) && !protectedPaths.has(path))) throw new Error('Clip protection verification failed');
    for (const name of ['tombstones', 'protected-clips', 'story-removals'] as const) for (const file of quarantinedFiles(name)) file.delete();
    unreadableLists.delete('tombstones');
    unreadableLists.delete('protected-clips');
    unreadableLists.delete('story-removals');
    this.removalMarkers();
    for (const name of ['protection-needs-check.json.tmp', 'protection-needs-check.json']) {
      const marker = new File(directory(), name);
      if (marker.exists) marker.delete();
    }
    if (!backupMigrationNeedsCheck) {
      const marker = backupMigrationCheckFile();
      if (marker.exists) marker.delete();
    }
  },

  async applyPendingStoryRemovals(entries: StoryRemoval[], current: unknown[], originalManifest: string): Promise<void> {
    const json = await this.readManifest();
    if (json !== originalManifest) throw new Error('Manifest changed during Repair');
    const manifest = JSON.parse(json);
    if (!Array.isArray(manifest?.stories)) throw new Error('Manifest unreadable');
    const records = [...manifest.stories, ...current];
    const liveIds = new Set(manifest.stories.map((record: { id?: unknown } | null) => record?.id));
    const deleted = entries.filter((entry) => !entry.mediaOnly && !liveIds.has(entry.id));
    // Repair trusts only the Story ids for tombstones. The log may be corrupt,
    // so its paths must never unprotect or delete media; the normal sweep is
    // gated by protection and Start-fresh retention.
    await this.writeTombstones([...this.tombstones(), ...deleted.map((entry) => entry.id)], false, records);
  },

  async completePendingStoryRemovalRepair(originalManifest: string, rawValue: string, nextManifest: string): Promise<void> {
    const file = new File(directory(), 'manifest.json');
    const current = file.exists ? await file.text() : null;
    if (current === null || current !== originalManifest || inspectPendingStoryRemovals(current).rawValue !== rawValue) throw new Error('Manifest changed during Repair');
    if (inspectPendingStoryRemovals(nextManifest).unreadableCount > 0) throw new Error('Invalid repaired manifest');
    const quarantine = new File(directory(), `pending-story-removals.bad-${unique()}.json`);
    await writeVerified(quarantine, rawValue, (stored) => { JSON.parse(stored); }, 'Removal quarantine verification failed');
    const verifyCurrent = file.exists ? await file.text() : null;
    if (verifyCurrent !== originalManifest) throw new Error('Manifest changed during Repair');
    await writeVerified(file, nextManifest, validateManifestJson, 'Manifest verification failed');
    manifestNeedsCheck = false;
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
    const expected = new File(directory(), 'protected-clips-expected.json');
    if (!expected.exists) await writeVerified(expected, '1', JSON.parse, 'Protection marker verification failed');
    await writeList('protected-clips', paths.filter((path) => clip(path)?.exists));
  },

  tombstones(): string[] {
    const values = readList('tombstones');
    if (!values && ['tombstones.json', 'tombstones.json.tmp'].some((name) => new File(directory(), name).exists)) throw new Error('Invalid tombstones');
    return values ?? [];
  },

  removalMarkers(): StoryRemovalMarker[] {
    unreadableLists.delete('story-removals');
    const result = removalMarkerCandidates();
    if (result.invalid) unreadableLists.add('story-removals');
    if (result.invalid) throw new Error('Invalid Story removal markers');
    const newest = new Map<string, StoryRemovalMarker>();
    for (const marker of result.markers) {
      const previous = newest.get(marker.id);
      if (!previous || Date.parse(marker.removedAt) > Date.parse(previous.removedAt)) newest.set(marker.id, marker);
    }
    return [...newest.values()];
  },

  async writeRemovalMarkers(markers: StoryRemovalMarker[]): Promise<void> {
    const newest = new Map<string, StoryRemovalMarker>();
    for (const marker of markers) {
      validateStoryRemovalMarkersJson(JSON.stringify([marker]));
      const previous = newest.get(marker.id);
      if (!previous || Date.parse(marker.removedAt) > Date.parse(previous.removedAt)) {
        newest.set(marker.id, { id: marker.id, removedAt: new Date(marker.removedAt).toISOString() });
      }
    }
    const file = new File(directory(), 'story-removals.json');
    applyStoryRemovalBackupExclusion();
    await writeVerified(file, JSON.stringify([...newest.values()]), validateStoryRemovalMarkersJson, 'Story removal marker verification failed');
    for (const quarantined of quarantinedFiles('story-removals')) if (quarantined.exists) quarantined.delete();
    applyStoryRemovalBackupExclusion();
  },

  async addRemovalMarker(marker: StoryRemovalMarker): Promise<void> {
    const current = this.removalMarkers();
    const previous = current.find((entry) => entry.id === marker.id);
    try {
      await this.writeRemovalMarkers([...current.filter((entry) => entry.id !== marker.id),
        previous && Date.parse(previous.removedAt) > Date.parse(marker.removedAt) ? previous : marker]);
    } catch (error) {
      try { if (this.removalMarkers().some((entry) => entry.id === marker.id)) return; } catch { /* Fail closed. */ }
      throw error;
    }
  },

  async clearRemovalMarker(id: string): Promise<void> {
    await this.writeRemovalMarkers(this.removalMarkers().filter((marker) => marker.id !== id));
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
    return this.needsCheck() || this.integrityFailedPaths().length > 0 || this.pendingTakeNeedsCheck() || this.protectionMissing() || listExists('sweep-disabled');
  },

  async disableSweep(fingerprint: string): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    if (listExists('sweep-disabled')) return;
    await writeVerified(new File(directory(), 'sweep-disabled.json'), fingerprint, (stored) => {
      if (!stored) throw new Error('Invalid sweep marker');
    }, 'Sweep marker verification failed');
  },

  async recoveryIncident(): Promise<string | null> {
    const dir = directory();
    const backup = this.unresolvedBackups()[0];
    if (backup) return backup.name;
    const marker = new File(dir, 'sweep-disabled.json');
    try { return marker.exists ? await marker.text() : this.protectionMissing() ? 'protection missing' : null; }
    catch { return 'sweep marker needs check'; }
  },

  async noticeDismissed(): Promise<string | null> {
    const marker = new File(directory(), 'notice-dismissed.json');
    try { return marker.exists ? await marker.text() : null; } catch { return null; }
  },

  async dismissRecoveryNotice(incident: string): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    await writeVerified(new File(directory(), 'notice-dismissed.json'), incident, (stored) => {
      if (!stored) throw new Error('Invalid notice marker');
    }, 'Notice verification failed');
  },

  async manifestReferences(path: string): Promise<boolean> {
    for (const name of ['manifest.json', 'manifest.json.tmp']) {
      const file = new File(directory(), name);
      if (file.exists) {
        const manifest = JSON.parse(await file.text());
        if (Array.isArray(manifest?.stories) && fileReferences(manifest.stories).has(path)) return true;
      }
    }
    return false;
  },

  async writeManifest(json: string): Promise<void> {
    const file = new File(directory(), 'manifest.json');
    if (file.exists && inspectPendingStoryRemovals(await file.text()).unreadableCount > 0) throw new Error('Pending Story removals need Repair');
    if (inspectPendingStoryRemovals(json).unreadableCount > 0) throw new Error('Invalid pending Story removals');
    json = await checksummedManifest(json);
    await writeVerified(file, json, validateManifestJson, 'Manifest verification failed');
    manifestNeedsCheck = false;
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
    if (destination.exists && destination.size > 0) {
      if (!await verifyMediaAsync(relativePath)) throw new Error('Clip integrity verification failed');
      applyStoryBackupExclusion();
      return relativePath;
    }
    await this.writePendingTake({ ...pending, importPath: relativePath });
    // SDK 57 File.move supports same-volume cache -> document renames: budget 1x.
    const source = new File(sourceUri);
    const size = temporary.exists ? temporary.size : source.size;
    if (!temporary.exists) {
      // Exclude the trusted Camera source before it enters Documents. If the
      // platform cannot do this, preserve recording/review and leave device
      // readiness gated on the native read-back evidence.
      applyStoryBackupExclusion(sourceUri);
      await source.move(temporary);
    }
    applyStoryBackupExclusion();
    if (!temporary.exists || size <= 0 || temporary.size !== size) throw new Error('Clip verification failed');
    const digest = await hashMediaAsync(() => temporary.open(FileMode.ReadOnly), size);
    const savedChecksum = checksumFile(destination);
    if (savedChecksum.exists && savedChecksum.textSync() !== digest) throw new Error('Clip checksum mismatch');
    const stagedChecksum = new File(`${savedChecksum.uri}.tmp`);
    if (stagedChecksum.exists) {
      const saved = stagedChecksum.textSync();
      if (validSha256(saved) && saved !== digest) throw new Error('Staged clip checksum mismatch');
    }
    if (!savedChecksum.exists) await writeVerified(savedChecksum, digest, (stored) => {
      if (!validSha256(stored)) throw new Error('Invalid media checksum');
    }, 'Checksum persistence failed');
    if (savedChecksum.textSync() !== digest) throw new Error('Checksum persistence failed');
    await temporary.move(destination);
    applyStoryBackupExclusion();
    if (!destination.exists || destination.size !== size) throw new Error('Clip verification failed');
    if (!await verifyMediaAsync(relativePath, true)) throw new Error('Clip integrity verification failed');
    applyStoryBackupExclusion();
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
    return file && verifyMedia(relativePath) ? file.uri : undefined;
  },
  async verifyClip(relativePath: string): Promise<string | undefined> {
    const file = clip(relativePath);
    if (relativePath.endsWith('.mp4.tmp')) return file && await verifyMediaAsync(relativePath) ? file.uri : undefined;
    return file && await sealChecksum(relativePath) ? file.uri : undefined;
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
    // Digest/incident metadata belongs to this exact media path. Retire it only
    // after a durable tombstone and successful media removal, never by sweeping.
    if (file && !file.exists && this.tombstones().includes(relativePath)) {
      for (const metadata of [checksumFile(file), new File(`${file.uri}.sha256.tmp`), failureFile(file)]) {
        if (metadata.exists) metadata.delete();
      }
      integrityFailures.delete(relativePath);
    }
  },
};
